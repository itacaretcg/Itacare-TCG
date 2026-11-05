import test from 'node:test';
import assert from 'node:assert/strict';
import { searchTcgCards } from '../src/tcg/registry.js';
import { TOP_GAMES, EXTENDED_GAMES, GAME_IDS } from '../src/data.js';

test('searchTcgCards accepts game parameter and returns array', async () => {
  const opHits = await searchTcgCards('onepiece', 'Nami');
  assert.ok(Array.isArray(opHits));
  const ygoHits = await searchTcgCards('yugioh', 'Dark Magician');
  assert.ok(Array.isArray(ygoHits));
});

test('Games catalog exports consistent list of games', () => {
  assert.equal(TOP_GAMES.length, 8);
  assert.ok(EXTENDED_GAMES.length >= 10);
  assert.ok(GAME_IDS.length >= TOP_GAMES.length + EXTENDED_GAMES.length);
  assert.ok(GAME_IDS.includes('universal'));
});
