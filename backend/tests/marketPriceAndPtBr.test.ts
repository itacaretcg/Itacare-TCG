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

test('dedupe merges leading-zero numbers like 012/086 and 12/86 without duplicating', () => {
  const c1: CardSearchResult = {
    id: 'myp__285495__PT',
    name: 'Victini',
    set: 'SV: Black Bolt',
    number: '012/086',
    rarity: '',
    artist: '',
    imageUrl: 'https://img.mypcards.com/victini_pt.jpg',
    imageLarge: 'https://img.mypcards.com/victini_pt.jpg',
    marketPrice: { min: 25.0, avg: 30.0, currency: 'BRL' },
  };

  const c2: CardSearchResult = {
    id: 'ptcg:zsv10pt5-12',
    name: 'Victini',
    set: 'Black Bolt',
    number: '12/86',
    rarity: 'Rare',
    artist: 'Artist Name',
    imageUrl: 'https://images.pokemontcg.io/victini.png',
    imageLarge: 'https://images.pokemontcg.io/victini_hires.png',
  };

  const deduped = dedupe([c1, c2]);
  assert.equal(deduped.length, 1, 'Deve unificar as cartas da mesma coleção e número');
  assert.equal(deduped[0]!.name, 'Victini');
  assert.equal(deduped[0]!.marketPrice?.avg, 30.0, 'Deve preservar a cotação de mercado em BRL');
});

test('dedupe discards cards with empty names or broken images', () => {
  const invalidCard: CardSearchResult = {
    id: 'myp__32745__PT',
    name: '',
    set: 'E-Card 2: Aquapolis',
    number: '006/147',
    rarity: '',
    artist: '',
    imageUrl: 'https://img.mypcards.com/broken.jpg',
    imageLarge: 'https://img.mypcards.com/broken.jpg',
  };

  const validCard: CardSearchResult = {
    id: 'jornada:123',
    name: 'Pikachu',
    set: 'Celebrations',
    number: '005/025',
    rarity: 'Common',
    artist: '',
    imageUrl: 'https://assets.jornadagames.com/pikachu.jpg',
    imageLarge: 'https://assets.jornadagames.com/pikachu.jpg',
    marketPrice: { min: 3.0, avg: 3.0, currency: 'BRL' },
  };

  const deduped = dedupe([invalidCard, validCard]);
  assert.equal(deduped.length, 1, 'Descarta carta com nome vazio');
  assert.equal(deduped[0]!.name, 'Pikachu');
});

test('dedupe merges Jornada set codes (sv10.5w) with descriptive names (SV: White Flare) and keeps price', () => {
  const jornadaCard: CardSearchResult = {
    id: 'jornada:130029',
    name: 'Pignite - 012/086',
    set: 'sv10.5w',
    number: '012/086',
    rarity: 'Common',
    artist: 'Teeziro',
    imageUrl: 'https://assets.jornadagames.com/tcg/pokemon/cards/pt/sv10.5w-012.webp',
    imageLarge: 'https://assets.jornadagames.com/tcg/pokemon/cards/pt/sv10.5w-012.webp',
    marketPrice: { min: 0.5, avg: 0.5, currency: 'BRL' },
  };

  const localCard: CardSearchResult = {
    id: 'myp__285321__PT',
    name: 'Pignite',
    set: 'SV: White Flare',
    number: '012/086',
    rarity: '',
    artist: '',
    imageUrl: 'https://img.mypcards.com/img/2/2321/pokemon_wht_012_086/pokemon_wht_012_086_pt.jpg',
    imageLarge: 'https://img.mypcards.com/img/2/2321/pokemon_wht_012_086/pokemon_wht_012_086_pt.jpg',
  };

  const deduped = dedupe([jornadaCard, localCard]);
  assert.equal(deduped.length, 1, 'Deve unificar as cartas');
  assert.equal(deduped[0]!.name, 'Pignite', 'Limpa o sufixo numérico do nome');
  assert.equal(deduped[0]!.set, 'SV: White Flare', 'Prefere o nome descritivo da coleção');
  assert.equal(deduped[0]!.marketPrice?.avg, 0.5, 'Preserva a cotação BRL');
});

test('dedupe merges 4 variations (012/086, 12/86, 012, 12) of Victini into 1 card and upgrades to official image', () => {
  const cards: CardSearchResult[] = [
    {
      id: 'jornada:130202',
      name: 'Victini - sv10.5b-012',
      set: 'sv10.5b',
      number: '012/086',
      rarity: 'rare',
      artist: '',
      imageUrl: 'https://assets.jornadagames.com/tcg/pokemon/cards/pt/sv10.5b-012.webp',
      imageLarge: 'https://assets.jornadagames.com/tcg/pokemon/cards/pt/sv10.5b-012.webp',
      marketPrice: { min: 0.4, avg: 0.4, currency: 'BRL' },
    },
    {
      id: 'myp__285495__PT',
      name: 'Victini',
      set: 'SV: Black Bolt',
      number: '012/086',
      rarity: '',
      artist: '',
      imageUrl: 'https://img.mypcards.com/img/2/2322/pokemon_blk_012_086/pokemon_blk_012_086_pt.jpg',
      imageLarge: 'https://img.mypcards.com/img/2/2322/pokemon_blk_012_086/pokemon_blk_012_086_pt.jpg',
    },
    {
      id: 'ptcg:zsv10pt5-12',
      name: 'Victini',
      set: 'Black Bolt',
      number: '12/86',
      rarity: 'rare',
      artist: 'Natsumi Yoshida',
      imageUrl: 'https://images.pokemontcg.io/zsv10pt5/12.png',
      imageLarge: 'https://images.pokemontcg.io/zsv10pt5/12_hires.png',
    },
    {
      id: 'tcgdex:zsv10pt5-12',
      name: 'Victini',
      set: 'Black Bolt',
      number: '12',
      rarity: 'rare',
      artist: 'Natsumi Yoshida',
      imageUrl: 'https://assets.tcgdex.net/en/sv/sv10.5b/12/high.webp',
      imageLarge: 'https://assets.tcgdex.net/en/sv/sv10.5b/12/high.webp',
    },
  ];

  const deduped = dedupe(cards);
  assert.equal(deduped.length, 1, 'Deve unificar as 4 variações da mesma carta para apenas 1 resultado');
  assert.equal(deduped[0]!.name, 'Victini', 'Nome limpo sem código no final');
  assert.equal(deduped[0]!.number, '12/86', 'Preserva formato com total');
  assert.equal(deduped[0]!.marketPrice?.avg, 0.4, 'Preserva a cotação');
  assert.ok(
    deduped[0]!.imageUrl.includes('mypcards.com') || deduped[0]!.imageUrl.includes('pokemontcg.io'),
    'Deve preferir imagem oficial de alta definição em vez de upload de terceiro',
  );
});

test('dedupe merges promo cards across different sources (BWP vs BW Black Star Promos)', () => {
  const c1: CardSearchResult = {
    id: 'ptcg:bwp-BW02',
    name: 'Tepig',
    set: 'BW Black Star Promos',
    number: 'bw02/101',
    rarity: 'promo',
    artist: '5ban Graphics',
    imageUrl: 'https://images.pokemontcg.io/bwp/BW02.png',
    imageLarge: 'https://images.pokemontcg.io/bwp/BW02_hires.png',
  };

  const c2: CardSearchResult = {
    id: 'jornada:116308',
    name: 'Tepig',
    set: 'BWP',
    number: 'bw02',
    rarity: 'promo',
    artist: '',
    imageUrl: 'https://assets.jornadagames.com/tcg/pokemon/cards/en/bwp-BW02.webp',
    imageLarge: 'https://assets.jornadagames.com/tcg/pokemon/cards/en/bwp-BW02.webp',
    marketPrice: { min: 15.0, avg: 18.0, currency: 'BRL' },
  };

  const deduped = dedupe([c1, c2]);
  assert.equal(deduped.length, 1, 'Deve unificar as cartas promocionais da mesma numeração');
  assert.equal(deduped[0]!.name, 'Tepig');
  assert.equal(deduped[0]!.number, 'bw02/101');
  assert.equal(deduped[0]!.marketPrice?.avg, 18.0);
});
