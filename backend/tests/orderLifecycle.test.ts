import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  MAX_CONCURRENT_PENDING_ORDERS,
  cancelOrderSafely,
  checkBuyerPendingLimit,
  deleteOrHideOrder,
  type LifecycleDeps,
} from '../src/orderLifecycle.js';
import type { PaymentGateway } from '../src/paymentGateway.js';

function makeFakeGateway(overrides: Partial<PaymentGateway> = {}): PaymentGateway {
  return {
    name: 'mercadopago',
    enabled: true,
    createPixCharge: async () => ({ paymentId: 'p1', qrCode: 'qr', expiresAt: new Date().toISOString() }),
    createCheckoutPreference: async () => ({ preferenceId: 'pref1', initPoint: 'https://mp.test/init' }),
    cancelPendingPayment: async () => true,
    fetchPayment: async () => ({ id: 'p1', status: 'pending', externalReference: 'ord1' }),
    hasOpenOrApprovedPayment: async () => false,
    ...overrides,
  };
}

function makeFakeOrder(overrides: Record<string, unknown> = {}) {
  const id = new mongoose.Types.ObjectId();
  const sellerA = new mongoose.Types.ObjectId();
  return {
    _id: id,
    status: 'pendente',
    stockDeducted: true,
    payment: {
      gateway: 'mercadopago',
      status: 'pendente',
      externalReference: String(id),
      pixPaymentId: 'pix-123',
      pixQrCode: '000201...',
    },
    paymentGroups: [
      { seller: sellerA, sellerName: 'Loja A', method: 'mercadopago', amount: 50, status: 'pendente', released: false },
    ],
    hiddenByBuyer: false,
    hiddenBySellers: [] as mongoose.Types.ObjectId[],
    cancelledBy: '',
    cancelledAt: undefined as Date | undefined,
    save: async () => undefined,
    deleteOne: async () => undefined,
    ...overrides,
  };
}

test('checkBuyerPendingLimit permite até 1 pendente e bloqueia ao atingir 2 com HTTP 429', async () => {
  assert.equal(MAX_CONCURRENT_PENDING_ORDERS, 2);
  const ok0 = await checkBuyerPendingLimit(async () => 0);
  const ok1 = await checkBuyerPendingLimit(async () => 1);
  const blocked = await checkBuyerPendingLimit(async () => 2);
  assert.equal(ok0.ok, true);
  assert.equal(ok1.ok, true);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 429);
    assert.match(blocked.message, /2 pedidos/i);
  }
});

test('cancelOrderSafely aborta com 409 e não devolve estoque se gateway indicar pagamento aprovado/em análise', async () => {
  const order = makeFakeOrder();
  let stockRestored = false;
  let pixCancelled = false;
  const deps: LifecycleDeps = {
    gateway: makeFakeGateway({
      hasOpenOrApprovedPayment: async () => true,
      cancelPendingPayment: async () => {
        pixCancelled = true;
        return true;
      },
    }),
    restoreStock: async () => {
      stockRestored = true;
      return true;
    },
    hasLedgerEntry: async () => false,
    saveOrder: async () => undefined,
    deleteOrder: async () => undefined,
  };

  const res = await cancelOrderSafely(order as any, 'buyer', deps);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 409);
  assert.equal(stockRestored, false);
  assert.equal(pixCancelled, false);
  assert.equal(order.status, 'pendente');
});

test('cancelOrderSafely invalida Pix no gateway, devolve estoque e marca cancelado', async () => {
  const order = makeFakeOrder();
  let stockRestored = false;
  let cancelledPixId = '';
  let saved = false;
  const deps: LifecycleDeps = {
    gateway: makeFakeGateway({
      hasOpenOrApprovedPayment: async () => false,
      cancelPendingPayment: async (id) => {
        cancelledPixId = id;
        return true;
      },
    }),
    restoreStock: async () => {
      stockRestored = true;
      return true;
    },
    hasLedgerEntry: async () => false,
    saveOrder: async () => {
      saved = true;
    },
    deleteOrder: async () => undefined,
  };

  const res = await cancelOrderSafely(order as any, 'buyer', deps);
  assert.equal(res.ok, true);
  assert.equal(cancelledPixId, 'pix-123');
  assert.equal(stockRestored, true);
  assert.equal(saved, true);
  assert.equal(order.status, 'cancelado');
  assert.equal(order.cancelledBy, 'buyer');
  assert.equal(order.payment.status, 'cancelado');
  assert.equal(order.paymentGroups[0]?.status, 'falhou');
});

test('deleteOrHideOrder bloqueia com 409 se pedido já foi pago ou possui lançamento financeiro', async () => {
  const paidOrder = makeFakeOrder({
    status: 'confirmado',
    payment: { gateway: 'mercadopago', status: 'pago', externalReference: 'x' },
  });
  const resPaid = await deleteOrHideOrder(paidOrder as any, { role: 'admin' }, {
    gateway: makeFakeGateway(),
    restoreStock: async () => false,
    hasLedgerEntry: async () => false,
    saveOrder: async () => undefined,
    deleteOrder: async () => undefined,
  });
  assert.equal(resPaid.ok, false);
  if (!resPaid.ok) assert.equal(resPaid.status, 409);

  const ledgerOrder = makeFakeOrder({ status: 'cancelado' });
  const resLedger = await deleteOrHideOrder(ledgerOrder as any, { role: 'admin' }, {
    gateway: makeFakeGateway(),
    restoreStock: async () => false,
    hasLedgerEntry: async () => true,
    saveOrder: async () => undefined,
    deleteOrder: async () => undefined,
  });
  assert.equal(resLedger.ok, false);
  if (!resLedger.ok) assert.equal(resLedger.status, 409);
});

test('deleteOrHideOrder oculta para comprador/vendedor e exclui definitivamente para admin (cancelando antes se pendente)', async () => {
  const sellerId = new mongoose.Types.ObjectId();
  const order = makeFakeOrder({
    status: 'pendente',
    paymentGroups: [{ seller: sellerId, sellerName: 'Loja A', method: 'mercadopago', amount: 50, status: 'pendente', released: false }],
  });
  let deleted = false;
  let restored = false;
  const deps: LifecycleDeps = {
    gateway: makeFakeGateway(),
    restoreStock: async () => {
      restored = true;
      return true;
    },
    hasLedgerEntry: async () => false,
    saveOrder: async () => undefined,
    deleteOrder: async () => {
      deleted = true;
    },
  };

  const rBuyer = await deleteOrHideOrder(order as any, { role: 'buyer' }, deps);
  assert.equal(rBuyer.ok, true);
  if (rBuyer.ok) assert.equal(rBuyer.mode, 'hidden');
  assert.equal(restored, true);
  assert.equal(order.status, 'cancelado');
  assert.equal(order.hiddenByBuyer, true);
  assert.equal(deleted, false);

  const rSeller = await deleteOrHideOrder(order as any, { role: 'seller', sellerId: String(sellerId) }, deps);
  assert.equal(rSeller.ok, true);
  if (rSeller.ok) assert.equal(rSeller.mode, 'hidden');
  assert.equal(order.hiddenBySellers.some((id) => String(id) === String(sellerId)), true);
  assert.equal(deleted, false);

  const rAdmin = await deleteOrHideOrder(order as any, { role: 'admin' }, deps);
  assert.equal(rAdmin.ok, true);
  if (rAdmin.ok) assert.equal(rAdmin.mode, 'deleted');
  assert.equal(deleted, true);
});
