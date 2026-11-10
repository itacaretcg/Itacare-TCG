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
  assert.ok(opSets.some((s) => s.name.includes('Romance Dawn') || s.name.includes('Warriors')));
});

test('searchCardsBySet handles onepiece sets from local catalog', async () => {
  const res = await searchCardsBySet('onepiece:Romance Dawn', 1, 10);
  assert.ok(res);
  assert.equal(res.setName, 'Romance Dawn');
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

test('30th Anniversary celebration set is unified into a single set of 191 cards', async () => {
  const res = await searchCardsBySet('local:ME: 30th Celebration', 1, 200);
  assert.ok(res, 'Set ME: 30th Celebration deve existir');
  assert.equal(res.total, 191, `Deveria ter 191 cartas, obteve ${res.total}`);
  assert.equal(res.items.length, 191);

  // Verifica que redireciona via código da edição MYP antiga 2560 ou 2980
  const resMyp2560 = await searchCardsBySet('myp:2560', 1, 10);
  assert.ok(resMyp2560);
  assert.equal(resMyp2560.total, 191);

  const resMyp2980 = await searchCardsBySet('myp:2980', 1, 10);
  assert.ok(resMyp2980);
  assert.equal(resMyp2980.total, 191);

  // Verifica presença de cartas da coleção principal e do Classic Collection
  const charizardClassic = res.items.find((c) => c.name.toLowerCase().includes('charizard'));
  assert.ok(charizardClassic, 'Charizard deve estar presente no set unificado');
  assert.ok(charizardClassic.imageUrl, 'Carta deve ter imageUrl');
});

test('excess quantity extraction correctly leaves 1 unit in set and generates excess singles', () => {
  const cards = [
    { id: 'c1', name: 'Charizard', price: 500 },
    { id: 'c2', name: 'Pikachu', price: 50 },
    { id: 'c3', name: 'Blastoise', price: 200 },
  ];
  const quantities: Record<string, number> = {
    c1: 10, // 1 fica no set, 9 avulsas
    c2: 1,  // 1 fica no set, 0 avulsas
    c3: 0,  // 0 fica no set (desmarcada), 0 avulsas
  };
  const unselected = new Set(['c3']);

  let setPrice = cards.reduce((sum, c) => sum + c.price, 0); // 750
  assert.equal(setPrice, 750);

  // Removendo c3 (Blastoise) subtrai ao vivo do set
  setPrice = Math.max(0, setPrice - 200);
  assert.equal(setPrice, 550);

  const excessItems: { cardId: string; stock: number }[] = [];
  for (const c of cards) {
    const isInc = !unselected.has(c.id);
    const qty = quantities[c.id] ?? (isInc ? 1 : 0);
    const excess = isInc ? Math.max(0, qty - 1) : Math.max(0, qty);
    if (excess > 0) {
      excessItems.push({ cardId: c.id, stock: excess });
    }
  }

  assert.equal(excessItems.length, 1);
  assert.equal(excessItems[0]?.cardId, 'c1');
  assert.equal(excessItems[0]?.stock, 9);
});



