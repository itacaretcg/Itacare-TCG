import test from 'node:test';
import assert from 'node:assert/strict';
import { searchTcgCards, resolveTcgCardById } from '../src/tcg/registry.js';
import { getSetsForGame } from '../src/setCatalog.js';
import { TOP_GAMES, EXTENDED_GAMES, GAME_IDS } from '../src/data.js';

test('searchTcgCards accepts game parameter and returns array', async () => {
  const opHits = await searchTcgCards('onepiece', 'Nami');
  assert.ok(Array.isArray(opHits));
  const ygoHits = await searchTcgCards('yugioh', 'Dark Magician');
  assert.ok(Array.isArray(ygoHits));
});

test('One Piece search finds Cavendish by name and by code OP10-045 and SP OP10-045', async () => {
  const byCode = await searchTcgCards('onepiece', 'OP10-045');
  assert.ok(byCode.length > 0);
  assert.ok(byCode.some((c) => c.name.toLowerCase().includes('cavendish')));

  const bySpCode = await searchTcgCards('onepiece', 'SP OP10-045');
  assert.ok(bySpCode.length > 0);
  assert.ok(bySpCode.some((c) => c.name.toLowerCase().includes('cavendish')));

  const byName = await searchTcgCards('onepiece', 'Cavendish');
  assert.ok(byName.length > 0);
  assert.ok(byName.some((c) => c.number?.toLowerCase().includes('op10-045')));

  // Test resolution by ID
  const first = byCode[0]!;
  const resolved = await resolveTcgCardById(first.id, 'onepiece');
  assert.ok(resolved);
  assert.ok(resolved.name.toLowerCase().includes('cavendish'));
});

test('DBS Fusion World finds Son Goku by code FB04-129, multi-word and name', async () => {
  const dbsCode = await searchTcgCards('dbsfusion', 'FB04-129');
  assert.ok(dbsCode.length > 0);
  assert.ok(dbsCode.some((c) => c.name.toLowerCase().includes('goku') && c.number?.includes('FB04-129')));

  const dbsMulti = await searchTcgCards('dbsfusion', 'goku 129');
  assert.ok(dbsMulti.length > 0);
  assert.ok(dbsMulti.some((c) => c.number?.includes('FB04-129')));

  const dbsName = await searchTcgCards('dbsfusion', 'Son Goku');
  assert.ok(dbsName.length > 0);
  assert.ok(dbsName.some((c) => c.name.toLowerCase().includes('goku')));
});

test('Yu-Gi-Oh! finds card by set code (LOB-005) and name (Dark Magician)', async () => {
  const ygoSet = await searchTcgCards('yugioh', 'LOB-005');
  assert.ok(ygoSet.length > 0);
  assert.ok(ygoSet.some((c) => c.name.toLowerCase().includes('dark magician')));

  const ygoName = await searchTcgCards('yugioh', 'Dark Magician');
  assert.ok(ygoName.length > 0);
});

test('Digimon finds card by code (BT1-010) and name (Agumon)', async () => {
  const digiCode = await searchTcgCards('digimon', 'BT1-010');
  assert.ok(digiCode.length > 0);
  assert.ok(digiCode.some((c) => c.name.toLowerCase().includes('agumon')));

  const digiName = await searchTcgCards('digimon', 'Agumon');
  assert.ok(digiName.length > 0);
});

test('Games catalog exports consistent list of games', () => {
  assert.equal(TOP_GAMES.length, 8);
  assert.ok(EXTENDED_GAMES.length >= 10);
  assert.ok(GAME_IDS.length >= TOP_GAMES.length + EXTENDED_GAMES.length);
  assert.ok(GAME_IDS.includes('universal'));
});

test('getSetsForGame returns empty array for invalid/unknown game', async () => {
  const invalidSets = await getSetsForGame('udsdgfgb');
  assert.equal(invalidSets.length, 0);
  const anotherInvalid = await getSetsForGame('nonexistent_game_xyz');
  assert.equal(anotherInvalid.length, 0);
});
