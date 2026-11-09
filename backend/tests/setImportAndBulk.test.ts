import test from 'node:test';
import assert from 'node:assert/strict';
import { getSetsForGame } from '../src/setCatalog.js';
import { searchCardsBySet } from '../src/cardSearch.js';

test('getSetsForGame returns sets for different TCGs', async () => {
  const pkmSets = await getSetsForGame('pokemon');
  assert.ok(Array.isArray(pkmSets));
  assert.ok(pkmSets.length > 0);
  assert.equal(pkmSets[0]?.game, 'pokemon');

  const opSets = await getSetsForGame('onepiece');
  assert.ok(Array.isArray(opSets));
  assert.ok(opSets.length > 0);
  assert.equal(opSets[0]?.game, 'onepiece');
  assert.ok(opSets.some((s) => s.name.includes('The Dominance of God') || s.name.includes('Warriors')));
});

test('searchCardsBySet handles onepiece sets from local catalog', async () => {
  const res = await searchCardsBySet('onepiece:The Dominance of God', 1, 10);
  assert.ok(res);
  assert.equal(res.setName, 'The Dominance of God');
  assert.ok(res.total > 0);
  assert.ok(res.items.length > 0);
  assert.equal(res.items[0]?.game, 'onepiece');
  assert.ok(res.items[0]?.imageUrl);
});

test('round2 price adjustment by percent calculates correctly', () => {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const adjust = (price: number, pct: number) => Math.max(0.01, round2(price * (1 + pct / 100)));

  // +10% em R$ 10,00 -> R$ 11,00
  assert.equal(adjust(10, 10), 11);
  // -15% em R$ 20,00 -> R$ 17,00
  assert.equal(adjust(20, -15), 17);
  // +5.5% em R$ 9,99 -> R$ 10,54
  assert.equal(adjust(9.99, 5.5), 10.54);
  // Preço mínimo R$ 0.01
  assert.equal(adjust(0.05, -95), 0.01);
});
