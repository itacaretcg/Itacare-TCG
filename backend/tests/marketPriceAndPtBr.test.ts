import test from 'node:test';
import assert from 'node:assert/strict';
import { mapMypCard, type MypCard } from '../src/mypCards.js';
import { dedupe } from '../src/cardSearch.js';
import type { CardSearchResult } from '../src/tcg/types.js';

test('mapMypCard prioritizes Portuguese names, editions and images over English for Brazilian market', () => {
  const sample: MypCard = {
    internal_code: 12345,
    card_code: 'pokemon_b2_004/130',
    name_pt: 'Charizard Radiante',
    name_en: 'Radiant Charizard',
    edition_pt: 'Coleção Básica 2',
    edition_en: 'Base Set 2',
    img_pt: 'https://img.mypcards.com/img/pt.jpg',
    img_en: 'https://img.mypcards.com/img/en.jpg',
    link: 'https://mypcards.com/pokemon/produto/12345',
    min_price: '45.00',
    avg_price: '52.50',
  };

  const mapped = mapMypCard(sample, 'charizard');

  assert.equal(mapped.name, 'Charizard Radiante', 'Deve preferir o nome em português');
  assert.equal(mapped.set, 'Coleção Básica 2', 'Deve preferir a edição em português');
  assert.equal(mapped.imageUrl, 'https://img.mypcards.com/img/pt.jpg', 'Deve preferir a imagem em português');
  assert.ok(mapped.marketPrice, 'Deve ter marketPrice preenchido');
  assert.equal(mapped.marketPrice?.min, 45.0);
  assert.equal(mapped.marketPrice?.avg, 52.5);
  assert.equal(mapped.marketPrice?.currency, 'BRL');
});

test('mapMypCard falls back gracefully to English when Portuguese is absent', () => {
  const sample: MypCard = {
    internal_code: 67890,
    card_code: 'pokemon_promo_001',
    name_pt: null,
    name_en: 'Pikachu Promo',
    edition_pt: null,
    edition_en: 'Promo Cards',
    img_pt: null,
    img_en: 'https://img.mypcards.com/img/en_promo.jpg',
    link: 'https://mypcards.com/pokemon/produto/67890',
    min_price: '10.00',
    avg_price: '15.00',
  };

  const mapped = mapMypCard(sample, 'pikachu');

  assert.equal(mapped.name, 'Pikachu Promo');
  assert.equal(mapped.set, 'Promo Cards');
  assert.equal(mapped.imageUrl, 'https://img.mypcards.com/img/en_promo.jpg');
});

test('dedupe merges marketPrice from secondary source into existing card', () => {
  const cardFromPtcg: CardSearchResult = {
    id: 'ptcg:swsh12-100',
    name: 'Lugia V',
    set: 'Silver Tempest',
    number: '138/195',
    rarity: 'Ultra Rare',
    artist: 'PLANETA Mochizuki',
    imageUrl: 'https://images.pokemontcg.io/swsh12/138.png',
    imageLarge: 'https://images.pokemontcg.io/swsh12/138_hires.png',
  };

  const cardFromMyp: CardSearchResult = {
    id: 'myp:lugia__999',
    name: 'Lugia V',
    set: 'Silver Tempest',
    number: '138/195',
    rarity: '',
    artist: '',
    imageUrl: 'https://img.mypcards.com/img/pt.jpg',
    imageLarge: 'https://img.mypcards.com/img/pt.jpg',
    sourceUrl: 'https://mypcards.com/card/999',
    marketPrice: { min: 80.0, avg: 95.0, currency: 'BRL' },
  };

  const deduped = dedupe([cardFromPtcg, cardFromMyp]);

  assert.equal(deduped.length, 1, 'Deve desduplicar para apenas 1 card');
  assert.equal(deduped[0]!.id, 'ptcg:swsh12-100', 'Mantém o id da primeira fonte');
  assert.ok(deduped[0]!.marketPrice, 'Deve herdar marketPrice da segunda fonte');
  assert.equal(deduped[0]!.marketPrice?.min, 80.0);
  assert.equal(deduped[0]!.marketPrice?.avg, 95.0);
  assert.equal(deduped[0]!.sourceUrl, 'https://mypcards.com/card/999');
});
