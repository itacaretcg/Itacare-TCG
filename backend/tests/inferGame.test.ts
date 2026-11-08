import test from 'node:test';
import assert from 'node:assert/strict';
import { inferGameFromProduct } from '../src/data.js';

test('inferGameFromProduct resolves games correctly from catalogRef and heuristics', () => {
  // Gundam via catalogRef
  assert.equal(inferGameFromProduct('card:myp:gundam__100__200', 'Steel Requiem', 'Providence Gundam'), 'gundam');
  assert.equal(inferGameFromProduct('card:tcg:gundam:123', '', 'Gundam AGE-2 Normal'), 'gundam');

  // Gundam via heuristics (name/setName)
  assert.equal(inferGameFromProduct('', 'Steel Requiem', 'The-O'), 'gundam');
  assert.equal(inferGameFromProduct('', 'Set Especial', 'Gundam NT-1'), 'gundam');

  // Lorcana via catalogRef
  assert.equal(inferGameFromProduct('card:myp:lorcana__50__10', 'Winterspell', 'Merida'), 'lorcana');
  assert.equal(inferGameFromProduct('card:lorcana:123', '', 'Pocahontas & Meeko'), 'lorcana');

  // Lorcana via heuristics
  assert.equal(inferGameFromProduct('', 'Winterspell', 'Kevin'), 'lorcana');
  assert.equal(inferGameFromProduct('', 'Attack of the Vine', 'Grandmother Willow'), 'lorcana');
  assert.equal(inferGameFromProduct('', 'Rise of the Floodborn', 'Belle'), 'lorcana');

  // One Piece
  assert.equal(inferGameFromProduct('card:myp:onepiece__1__2', '', 'Monkey D. Luffy'), 'onepiece');
  assert.equal(inferGameFromProduct('card:myp:op__1__2', '', 'Roronoa Zoro'), 'onepiece');
  assert.equal(inferGameFromProduct('', 'Romance Dawn', 'Nami'), 'onepiece');

  // Yu-Gi-Oh!
  assert.equal(inferGameFromProduct('card:ygopd:46986414', '', 'Dark Magician'), 'yugioh');
  assert.equal(inferGameFromProduct('card:myp:yugioh__1__2', '', 'Blue-Eyes White Dragon'), 'yugioh');

  // Magic: The Gathering
  assert.equal(inferGameFromProduct('card:scry:123', '', 'Black Lotus'), 'magic');
  assert.equal(inferGameFromProduct('card:myp:magic__1__2', '', 'Lightning Bolt'), 'magic');
  assert.equal(inferGameFromProduct('', 'Bloomburrow', 'Valley Floodcaller'), 'magic');

  // Digimon
  assert.equal(inferGameFromProduct('card:digi:BT1-010', '', 'Agumon'), 'digimon');

  // Pokemon
  assert.equal(inferGameFromProduct('card:ptcg:sv08-012', 'Surging Sparks', 'Pikachu ex'), 'pokemon');
  assert.equal(inferGameFromProduct('card:tcgdex:swsh3-025', 'Darkness Ablaze', 'Charizard V'), 'pokemon');
  assert.equal(inferGameFromProduct('set:2560', '151', 'Set Completo: 151'), 'pokemon');

  // Desconhecido/legado puro sem indicativos -> undefined (para manter fallback padrão)
  assert.equal(inferGameFromProduct('', '', 'Item Comum'), undefined);
});

