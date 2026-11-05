import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_IDS, TOP_GAMES, EXTENDED_GAMES, GAME_CARD_ATTRIBUTES } from '../src/data.js';

test('TCG data definitions exist and contain expected games', () => {
  assert.ok(GAME_IDS.includes('pokemon'));
  assert.ok(GAME_IDS.includes('onepiece'));
  assert.ok(GAME_IDS.includes('yugioh'));
  assert.ok(GAME_IDS.includes('magic'));
  assert.ok(GAME_IDS.includes('lorcana'));
  assert.ok(GAME_IDS.includes('digimon'));
  assert.ok(GAME_IDS.includes('gundam'));
  assert.equal(TOP_GAMES.length, 8);
  assert.ok(EXTENDED_GAMES.length >= 10);
  assert.ok(GAME_CARD_ATTRIBUTES.pokemon);
  assert.ok(GAME_CARD_ATTRIBUTES.onepiece);
  assert.ok(GAME_CARD_ATTRIBUTES.yugioh);
  assert.ok(GAME_CARD_ATTRIBUTES.magic);
  assert.ok(GAME_CARD_ATTRIBUTES.lorcana);
  assert.ok(GAME_CARD_ATTRIBUTES.digimon);
});

