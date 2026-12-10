import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Order, Settings } from '../src/models.js';

test('Order suporta subdocumento payment único, expiração, cancelamento, ocultação e campos de escrow/disputa', () => {
  const sellerId = new mongoose.Types.ObjectId();
  const productId = new mongoose.Types.ObjectId();
  const buyerId = new mongoose.Types.ObjectId();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  const order = new Order({
    buyer: buyerId,
    items: [{ product: productId, name: 'Pikachu', price: 25, qty: 1, seller: sellerId, sellerName: 'Loja A', category: 'single' }],
    deliveryId: 'retirada',
    deliveryRegion: 'Retirada',
    deliveryFee: 0,
    subtotal: 25,
    total: 25,
    expiresAt,
    payment: { gateway: 'mercadopago', status: 'pendente', externalReference: 'ord-ref' },
    paymentGroups: [{ seller: sellerId, sellerName: 'Loja A', method: 'mercadopago', subtotal: 25, deliveryShare: 0, amount: 25 }],
  });

  const err = order.validateSync();
  assert.equal(err, undefined);
  assert.equal(order.payment?.gateway, 'mercadopago');
  assert.equal(order.payment?.status, 'pendente');
  assert.equal(order.cancelledBy, '');
  assert.equal(order.hiddenByBuyer, false);
  assert.deepEqual(order.hiddenBySellers, []);
  assert.equal(order.paymentGroups[0]?.disputeReason, '');
});

test('Settings tem minWithdrawalAmount padrão 20', () => {
  const s = new Settings({});
  assert.equal(s.minWithdrawalAmount, 20);
});
