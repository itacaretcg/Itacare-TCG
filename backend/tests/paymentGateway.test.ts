import test from 'node:test';
import assert from 'node:assert/strict';
import { getActiveGateway, setActiveGatewayForTests, type PaymentGateway } from '../src/paymentGateway.js';

test('getActiveGateway retorna mercadoPagoGateway por padrão e permite override em testes', async () => {
  const defaultGw = getActiveGateway();
  assert.equal(defaultGw.name, 'mercadopago');
  assert.equal(typeof defaultGw.createPixCharge, 'function');
  assert.equal(typeof defaultGw.createCheckoutPreference, 'function');
  assert.equal(typeof defaultGw.cancelPendingPayment, 'function');
  assert.equal(typeof defaultGw.fetchPayment, 'function');
  assert.equal(typeof defaultGw.hasOpenOrApprovedPayment, 'function');

  const fake: PaymentGateway = {
    name: 'mercadopago',
    enabled: true,
    createPixCharge: async () => ({ paymentId: 'p1', qrCode: 'qr', expiresAt: new Date().toISOString() }),
    createCheckoutPreference: async () => ({ preferenceId: 'pref1', initPoint: 'https://mp.test/init' }),
    cancelPendingPayment: async () => true,
    fetchPayment: async () => ({ id: 'p1', status: 'approved', externalReference: 'ord1' }),
    hasOpenOrApprovedPayment: async () => false,
  };
  setActiveGatewayForTests(fake);
  try {
    assert.equal(getActiveGateway(), fake);
    assert.equal(await getActiveGateway().cancelPendingPayment('p1'), true);
  } finally {
    setActiveGatewayForTests(null);
  }
  assert.equal(getActiveGateway(), defaultGw);
});
