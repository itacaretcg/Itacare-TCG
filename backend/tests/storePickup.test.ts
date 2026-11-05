import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryOptions } from '../src/data.js';
import { Settings } from '../src/models.js';

test('deliveryOptions includes store pickup option with zero fee', () => {
  const pickup = deliveryOptions.find((d) => d.id === 'retirada');
  assert.ok(pickup, 'retirada option should exist');
  assert.equal(pickup.fee, 0);
  assert.equal(pickup.quotedByCep, false);
  assert.ok(pickup.region.toLowerCase().includes('retirada'));
});

test('Settings schema has default pickup address and instructions', () => {
  const defaults = new Settings();
  assert.ok(defaults.pickupAddress.includes('Athaide Setúbal'));
  assert.ok(defaults.pickupInstructions.includes('balcão'));
});
