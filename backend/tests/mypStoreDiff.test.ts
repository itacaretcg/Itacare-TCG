import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeArchiveDiff, type ExistingArchiveSnapshot } from '../src/mypStoreImporter.js';
import type { ParsedMypSingle } from '../src/mypStoreParser.js';

function makeScanned(overrides: Partial<ParsedMypSingle> = {}): ParsedMypSingle {
  return {
    mypStockKey: '1001',
    mypProductId: '260318',
    mypCardCode: 'pokemon_pre_012/131',
    mypUrl: '/pokemon/produto/260318/ogerpon',
    game: 'pokemon',
    name: 'Ogerpon ex',
    originalName: 'Teal Mask Ogerpon ex',
    setName: 'Evoluções Prismáticas',
    editionCode: 'PRE',
    cardNumber: '012/131',
    condition: 'NM',
    cardLanguage: 'pt',
    variant: 'normal',
    imageUrl: 'https://img.mypcards.com/img/1/a_thumb.jpg',
    imageZoomUrl: 'https://img.mypcards.com/img/1/a.jpg',
    catalogRef: 'card:myp:teal__260318',
    mypPrice: 20,
    mypStock: 2,
    ...overrides,
  };
}

function makeExisting(overrides: Partial<ExistingArchiveSnapshot> = {}): ExistingArchiveSnapshot {
  return {
    id: 'doc-1',
    mypStockKey: '1001',
    mypPrice: 20,
    mypStock: 2,
    customPrice: 20,
    customStock: 2,
    syncState: 'arquivado',
    publishedProductId: null,
    publishedPrice: null,
    publishedStock: null,
    ...overrides,
  };
}

describe('computeArchiveDiff (reconciliação inteligente)', () => {
  it('insere cartas novas como arquivado com customPrice/customStock iguais ao MYP', () => {
    const plan = computeArchiveDiff([], [makeScanned({ mypStockKey: '1001', mypPrice: 35, mypStock: 3 })], {
      allowEmptyRemoval: false,
    });
    assert.equal(plan.toInsert.length, 1);
    assert.equal(plan.toInsert[0]!.syncState, 'arquivado');
    assert.equal(plan.toInsert[0]!.customPrice, 35);
    assert.equal(plan.toInsert[0]!.customStock, 3);
    assert.equal(plan.counts.novas, 1);
  });

  it('preserva edição manual de preço/estoque em item arquivado durante re-sync (Review Focus #4)', () => {
    const existing = [
      makeExisting({ id: 'doc-1', mypStockKey: '1001', mypPrice: 30, customPrice: 25, mypStock: 2, customStock: 1 }),
      makeExisting({ id: 'doc-2', mypStockKey: '1002', mypPrice: 10, customPrice: 10, mypStock: 1, customStock: 1 }),
    ];
    const scanned = [
      makeScanned({ mypStockKey: '1001', mypPrice: 30, mypStock: 2 }),
      makeScanned({ mypStockKey: '1002', mypPrice: 12, mypStock: 4 }),
    ];

    const plan = computeArchiveDiff(existing, scanned, { allowEmptyRemoval: false });
    const edited = plan.toUpdate.find((u) => u.id === 'doc-1')!;
    assert.equal(edited.customPrice, 25);
    assert.equal(edited.customStock, 1);
    assert.equal(edited.syncState, 'arquivado');

    const untouched = plan.toUpdate.find((u) => u.id === 'doc-2')!;
    assert.equal(untouched.customPrice, 12);
    assert.equal(untouched.customStock, 4);
  });

  it('classifica itens publicados como igual, alterado ou removido_myp sem tocar na vitrine', () => {
    const existing = [
      makeExisting({
        id: 'pub-same',
        mypStockKey: '2001',
        syncState: 'publicado',
        publishedProductId: 'prod-1',
        publishedPrice: 20,
        publishedStock: 2,
      }),
      makeExisting({
        id: 'pub-changed',
        mypStockKey: '2002',
        syncState: 'publicado',
        publishedProductId: 'prod-2',
        publishedPrice: 20,
        publishedStock: 2,
      }),
      makeExisting({
        id: 'pub-removed',
        mypStockKey: '2003',
        syncState: 'publicado',
        publishedProductId: 'prod-3',
        publishedPrice: 15,
        publishedStock: 1,
      }),
      makeExisting({
        id: 'pub-returned',
        mypStockKey: '2004',
        syncState: 'removido_myp',
        publishedProductId: 'prod-4',
        publishedPrice: 10,
        publishedStock: 1,
      }),
      makeExisting({
        id: 'draft-gone',
        mypStockKey: '2005',
        syncState: 'arquivado',
        publishedProductId: null,
      }),
    ];

    const scanned = [
      makeScanned({ mypStockKey: '2001', mypPrice: 20, mypStock: 2 }),
      makeScanned({ mypStockKey: '2002', mypPrice: 18, mypStock: 1 }),
      makeScanned({ mypStockKey: '2004', mypPrice: 10, mypStock: 1 }),
    ];

    const plan = computeArchiveDiff(existing, scanned, { allowEmptyRemoval: false });

    assert.equal(plan.toUpdate.find((u) => u.id === 'pub-same')?.syncState, 'publicado');
    const changed = plan.toUpdate.find((u) => u.id === 'pub-changed')!;
    assert.equal(changed.syncState, 'alterado');
    assert.equal(changed.customPrice, 18);
    assert.equal(changed.customStock, 1);

    assert.equal(plan.toUpdate.find((u) => u.id === 'pub-returned')?.syncState, 'publicado');
    assert.deepEqual(plan.toMarkRemovedIds, ['pub-removed']);
    assert.deepEqual(plan.toDeleteIds, ['draft-gone']);
    assert.equal(plan.counts.iguais, 2);
    assert.equal(plan.counts.alteradas, 1);
    assert.equal(plan.counts.removidas, 1);
  });

  it('não marca publicados como removidos nem apaga rascunhos em scan vazio com allowEmptyRemoval=false (Review Focus #3)', () => {
    const existing = [
      makeExisting({ id: 'pub-1', mypStockKey: '3001', syncState: 'publicado', publishedProductId: 'prod-1', publishedPrice: 10, publishedStock: 1 }),
      makeExisting({ id: 'draft-1', mypStockKey: '3002', syncState: 'arquivado', publishedProductId: null }),
    ];

    const plan = computeArchiveDiff(existing, [], { allowEmptyRemoval: false });
    assert.deepEqual(plan.toMarkRemovedIds, []);
    assert.deepEqual(plan.toDeleteIds, []);
    assert.equal(plan.counts.removidas, 0);
  });
});
