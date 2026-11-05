import test from 'node:test';
import assert from 'node:assert/strict';
import { getTcgProvider, searchTcgCards } from '../src/tcg/registry.js';

test('Provider registry returns appropriate provider per game', () => {
  assert.equal(getTcgProvider('pokemon').gameId, 'pokemon');
  assert.equal(getTcgProvider('onepiece').gameId, 'onepiece');
  assert.equal(getTcgProvider('yugioh').gameId, 'yugioh');
  assert.equal(getTcgProvider('magic').gameId, 'magic');
  assert.equal(getTcgProvider('lorcana').gameId, 'lorcana');
  assert.equal(getTcgProvider('digimon').gameId, 'digimon');
  assert.equal(getTcgProvider('gundam').gameId, 'gundam');
  assert.equal(getTcgProvider('unknown_game').gameId, 'pokemon');
});

test('Search empty query behaves gracefully across all games', async () => {
  const pokemonCards = await searchTcgCards('pokemon', '');
  assert.ok(Array.isArray(pokemonCards));
  assert.ok(pokemonCards.length > 0);
  assert.equal(pokemonCards[0].game, 'pokemon');

  const opCards = await searchTcgCards('onepiece', '');
  assert.deepEqual(opCards, []);

  const ygoCards = await searchTcgCards('yugioh', '');
  assert.deepEqual(ygoCards, []);

  const magicCards = await searchTcgCards('magic', '');
  assert.deepEqual(magicCards, []);

  const lorcanaCards = await searchTcgCards('lorcana', '');
  assert.deepEqual(lorcanaCards, []);

  const digiCards = await searchTcgCards('digimon', '');
  assert.deepEqual(digiCards, []);
});
