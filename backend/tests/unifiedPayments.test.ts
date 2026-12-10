import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  createUnifiedPixForOrder,
  processUnifiedApprovedPayment,
  type UnifiedWebhookDeps,
} from '../src/payments.js';
import type { PaymentGateway } from '../src/paymentGateway.js';

function makeGateway(overrides: Partial<PaymentGateway> = {}): PaymentGateway {
  return {
    name: 'mercadopago',
    enabled: true,
    createPixCharge: async (input) => ({
      paymentId: 'mp-pix-999',
      qrCode: `000201-QR-${input.externalReference}`,
      expiresAt: input.expiresAt.toISOString(),
    }),
    createCheckoutPreference: async () => ({ preferenceId: 'pref-1', initPoint: 'https://mp.test/checkout' }),
    cancelPendingPayment: async () => true,
    fetchPayment: async () => ({ id: 'mp-pix-999', status: 'approved', externalReference: 'ord1' }),
    hasOpenOrApprovedPayment: async () => false,
    ...overrides,
  };
}

test('createUnifiedPixForOrder gera 1 Pix dinâmico e reutiliza se já estiver ativo', async () => {
  const orderId = new mongoose.Types.ObjectId();
  let chargeCalls = 0;
  const gw = makeGateway({
    createPixCharge: async (input) => {
      chargeCalls += 1;
      assert.equal(input.externalReference, String(orderId));
      assert.equal(input.amount, 145.5);
      return { paymentId: 'pix-1', qrCode: 'qr-unico', expiresAt: input.expiresAt.toISOString() };
    },
  });

  const order: any = {
    _id: orderId,
    status: 'pendente',
    total: 145.5,
    expiresAt: new Date(Date.now() + 25 * 60 * 1000),
    payment: { gateway: 'mercadopago', status: 'pendente', externalReference: String(orderId) },
    save: async () => undefined,
  };
  const buyer = { name: 'Wallax Figueiredo', email: 'w@test.com', cpf: '12345678901' };

  const r1 = await createUnifiedPixForOrder(order, buyer, gw);
  assert.equal(r1.ok, true);
  if (r1.ok) assert.equal(r1.reused, false);
  assert.equal(chargeCalls, 1);
  assert.equal(order.payment.pixPaymentId, 'pix-1');

  const r2 = await createUnifiedPixForOrder(order, buyer, gw);
  assert.equal(r2.ok, true);
  if (r2.ok) assert.equal(r2.reused, true);
  assert.equal(chargeCalls, 1);
});

test('createUnifiedPixForOrder recusa com 409 quando faltam menos de 2 min para expirar', async () => {
  const orderId = new mongoose.Types.ObjectId();
  let chargeCalls = 0;
  const gw = makeGateway({
    createPixCharge: async () => {
      chargeCalls += 1;
      return { paymentId: 'p', qrCode: 'q', expiresAt: new Date().toISOString() };
    },
  });
  const order: any = {
    _id: orderId,
    status: 'pendente',
    total: 50,
    expiresAt: new Date(Date.now() + 60 * 1000), // 1 min left (< 2 min)
    payment: { gateway: 'mercadopago', status: 'pendente', externalReference: String(orderId) },
    save: async () => undefined,
  };
  const buyer = { name: 'Wallax', email: 'w@test.com', cpf: '12345678901' };

  const res = await createUnifiedPixForOrder(order, buyer, gw);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 409);
  assert.equal(chargeCalls, 0);
});

test('processUnifiedApprovedPayment credita balancePending multi-loja e é idempotente em webhooks concorrentes', async () => {
  const orderId = new mongoose.Types.ObjectId();
  const sellerA = new mongoose.Types.ObjectId();
  const sellerB = new mongoose.Types.ObjectId();
  const officialSeller = new mongoose.Types.ObjectId();

  let claimed = false;
  const order: any = {
    _id: orderId,
    status: 'pendente',
    stockDeducted: true,
    items: [],
    payment: { gateway: 'mercadopago', status: 'pendente', externalReference: String(orderId) },
    paymentGroups: [
      { seller: sellerA, sellerName: 'Loja A', method: 'mercadopago', amount: 40, status: 'pendente', released: false },
      { seller: sellerB, sellerName: 'Loja B', method: 'mercadopago', amount: 60, status: 'pendente', released: false },
      { seller: officialSeller, sellerName: 'Oficial', method: 'mercadopago', amount: 100, status: 'pendente', released: false },
    ],
    save: async () => undefined,
  };

  const pendingCredits = new Map<string, number>();
  const deps: UnifiedWebhookDeps = {
    claimOrderPayment: async (_id, paymentId, paidAt) => {
      if (claimed) return null;
      claimed = true;
      order.payment.status = 'pago';
      order.payment.paymentId = paymentId;
      order.payment.paidAt = paidAt;
      return order;
    },
    deductStock: async () => ({ ok: true, deductedNow: false }),
    findSellerById: async (id) => ({
      _id: id,
      isOfficial: String(id) === String(officialSeller),
    }),
    creditSellerPending: async (sellerId, amount) => {
      const k = String(sellerId);
      pendingCredits.set(k, (pendingCredits.get(k) ?? 0) + amount);
    },
    releaseCommission: async () => undefined,
    markAuctionsPaid: async () => undefined,
    notifySuccess: async () => undefined,
    notifyAlert: () => undefined,
  };

  const [r1, r2] = await Promise.all([
    processUnifiedApprovedPayment(String(orderId), 'mp-pay-777', deps),
    processUnifiedApprovedPayment(String(orderId), 'mp-pay-777', deps),
  ]);

  assert.equal(r1.processed, true);
  assert.equal(r2.processed, false);
  assert.equal(order.status, 'confirmado');
  assert.equal(order.paymentGroups.every((g: any) => g.status === 'pago'), true);
  assert.equal(pendingCredits.get(String(sellerA)), 40);
  assert.equal(pendingCredits.get(String(sellerB)), 60);
  assert.equal(pendingCredits.has(String(officialSeller)), false);
});
