import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  SELLER_DELIVERY_RELEASE_DAYS,
  autoReleaseDeliveredGroups,
  isGroupDisputed,
  releasePaymentGroupCommission,
  type ReleaseGroupDeps,
} from '../src/commission.js';

test('releasePaymentGroupCommission libera 100% em cartas avulsas (0% taxa) e é atômico sob concorrência', async () => {
  assert.equal(SELLER_DELIVERY_RELEASE_DAYS, 5);
  const sellerId = new mongoose.Types.ObjectId();
  const orderId = new mongoose.Types.ObjectId();
  const group: any = {
    seller: sellerId,
    sellerName: 'Loja Avulsas',
    method: 'mercadopago',
    amount: 80,
    status: 'pago',
    released: false,
  };
  const order: any = {
    _id: orderId,
    items: [{ product: new mongoose.Types.ObjectId(), name: 'Charizard', price: 80, qty: 1, seller: sellerId, category: 'single' }],
    paymentGroups: [group],
  };

  let claimed = false;
  let creditedAvailable = 0;
  let ledgerCount = 0;

  const deps: ReleaseGroupDeps = {
    claimGroupRelease: async () => {
      if (claimed) return false;
      claimed = true;
      return true;
    },
    findSeller: async () => ({ _id: sellerId, isOfficial: false, feeUnitsSold: 0, customCommissionRate: null }),
    createLedgerEntry: async () => {
      ledgerCount += 1;
    },
    creditSellerBalance: async (_sellerId, _gross, net) => {
      creditedAvailable += net;
    },
  };

  await Promise.all([
    releasePaymentGroupCommission(order, group, deps),
    releasePaymentGroupCommission(order, group, deps),
  ]);

  assert.equal(group.released, true);
  assert.equal(creditedAvailable, 80);
  assert.equal(ledgerCount, 0);
});

test('releasePaymentGroupCommission desconta comissão em produto lacrado e grava ledger', async () => {
  const sellerId = new mongoose.Types.ObjectId();
  const group: any = {
    seller: sellerId,
    sellerName: 'Loja Lacrados',
    method: 'mercadopago',
    amount: 100,
    status: 'pago',
    released: false,
  };
  const order: any = {
    _id: new mongoose.Types.ObjectId(),
    items: [{ product: new mongoose.Types.ObjectId(), name: 'Booster Box', price: 100, qty: 1, seller: sellerId, category: 'box' }],
    paymentGroups: [group],
  };

  let creditedAvailable = 0;
  let ledgerCommission = 0;
  const deps: ReleaseGroupDeps = {
    claimGroupRelease: async () => true,
    findSeller: async () => ({ _id: sellerId, isOfficial: false, feeUnitsSold: 0, customCommissionRate: null }),
    createLedgerEntry: async (entry) => {
      ledgerCommission += entry.commissionAmount;
    },
    creditSellerBalance: async (_sellerId, _gross, net) => {
      creditedAvailable += net;
    },
  };

  await releasePaymentGroupCommission(order, group, deps);
  assert.equal(ledgerCommission, 10); // 10% tier inicial
  assert.equal(creditedAvailable, 90);
});

test('autoReleaseDeliveredGroups libera após 5 dias sem disputa e bloqueia quando há disputa aberta', async () => {
  const sellerOk = new mongoose.Types.ObjectId();
  const sellerTooSoon = new mongoose.Types.ObjectId();
  const sellerDisputed = new mongoose.Types.ObjectId();
  const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

  const gOk: any = { seller: sellerOk, method: 'mercadopago', status: 'pago', released: false, amount: 50, sellerDeliveredAt: sixDaysAgo };
  const gSoon: any = { seller: sellerTooSoon, method: 'mercadopago', status: 'pago', released: false, amount: 30, sellerDeliveredAt: twoDaysAgo };
  const gDisputed: any = {
    seller: sellerDisputed,
    method: 'mercadopago',
    status: 'pago',
    released: false,
    amount: 70,
    sellerDeliveredAt: sixDaysAgo,
    disputedAt: new Date(),
    disputeReason: 'Carta chegou danificada',
  };

  assert.equal(isGroupDisputed(gDisputed), true);
  assert.equal(isGroupDisputed(gOk), false);

  const order1: any = { _id: new mongoose.Types.ObjectId(), status: 'a_caminho', paymentGroups: [gOk], save: async () => undefined };
  const order2: any = { _id: new mongoose.Types.ObjectId(), status: 'a_caminho', paymentGroups: [gSoon, gDisputed], save: async () => undefined };

  const releasedSellers: string[] = [];
  const res = await autoReleaseDeliveredGroups({
    findCandidateOrders: async () => [order1, order2],
    releaseGroup: async (_order, group) => {
      group.released = true;
      releasedSellers.push(String(group.seller));
    },
    notifyAutoReleased: async () => undefined,
  });

  assert.equal(res.groupsReleased, 1);
  assert.deepEqual(releasedSellers, [String(sellerOk)]);
  assert.equal(order1.status, 'entregue');
  assert.equal(order2.status, 'a_caminho');
  assert.equal(gDisputed.released, false);
  assert.equal(gSoon.released, false);
});
