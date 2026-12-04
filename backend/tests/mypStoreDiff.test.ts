import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeArchiveDiff,
  fetchMypHtml,
  isAllowedMypUrl,
  parseCurlHttpResponse,
  type ExistingArchiveSnapshot,
  type ExistingStoreProduct,
} from '../src/mypStoreImporter.js';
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

  it('preserva desconto da vitrine quando só a quantidade aumenta no MYP e contabiliza newStockUnits', () => {
    const existing = [
      // Carta publicada com -10% (MYP 20 -> vitrine 18) e estoque 1; agora MYP tem 3 (+2 unidades novas)
      makeExisting({
        id: 'pub-more-qty',
        mypStockKey: '4001',
        mypPrice: 20,
        mypStock: 1,
        customPrice: 18,
        customStock: 1,
        syncState: 'publicado',
        publishedProductId: 'prod-4001',
        publishedPrice: 18,
        publishedStock: 1,
      }),
      // Carta publicada com -10% (MYP 20 -> vitrine 18) e estoque 2; nada mudou no MYP
      makeExisting({
        id: 'pub-discounted-same',
        mypStockKey: '4002',
        mypPrice: 20,
        mypStock: 2,
        customPrice: 18,
        customStock: 2,
        syncState: 'publicado',
        publishedProductId: 'prod-4002',
        publishedPrice: 18,
        publishedStock: 2,
      }),
    ];

    const scanned = [
      makeScanned({ mypStockKey: '4001', mypPrice: 20, mypStock: 3 }),
      makeScanned({ mypStockKey: '4002', mypPrice: 20, mypStock: 2 }),
    ];

    const plan = computeArchiveDiff(existing, scanned, { allowEmptyRemoval: false });
    const moreQty = plan.toUpdate.find((u) => u.id === 'pub-more-qty')!;
    const sameDiscounted = plan.toUpdate.find((u) => u.id === 'pub-discounted-same')!;

    assert.equal(moreQty.syncState, 'alterado');
    assert.equal(moreQty.customStock, 3);
    assert.equal(moreQty.customPrice, 18); // manteve o desconto da vitrine porque preço MYP não mudou
    assert.equal(sameDiscounted.syncState, 'publicado');
    assert.equal(sameDiscounted.customPrice, 18);
    assert.equal(plan.counts.alteradas, 1);
    assert.equal(plan.counts.iguais, 1);
    assert.equal(plan.counts.newStockUnits, 2);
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

  it('reconhece cartas que já existem na loja do Itacaré (por mypStockKey, catalogRef ou nome+número) e só coloca novas em arquivado', () => {
    const storeProducts: ExistingStoreProduct[] = [
      {
        id: 'prod-key',
        mypStockKey: '5001',
        game: 'pokemon',
        name: 'Ogerpon ex',
        catalogRef: 'card:myp:teal__260318',
        cardNumber: '012/131',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'normal',
        price: 18,
        stock: 2,
        soldCount: 0,
        status: 'ativo',
      },
      {
        id: 'prod-ref',
        mypStockKey: null,
        game: 'pokemon',
        name: 'Charizard ex',
        catalogRef: 'card:myp:charizard__999',
        cardNumber: '125/197',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'foil',
        price: 45,
        stock: 1,
        soldCount: 0,
        status: 'ativo',
      },
      {
        id: 'prod-name',
        mypStockKey: null,
        game: 'pokemon',
        name: 'Pikachu',
        catalogRef: '',
        cardNumber: '025/165',
        condition: 'SP',
        cardLanguage: 'pt',
        variant: 'normal',
        price: 5,
        stock: 1,
        soldCount: 0,
        status: 'ativo',
      },
    ];

    const scanned = [
      // Já na loja por mypStockKey com mesmo estoque (preço diferente na vitrine preservado)
      makeScanned({ mypStockKey: '5001', mypPrice: 20, mypStock: 2 }),
      // Já na loja por catalogRef, mas estoque subiu no MYP (1 -> 3) => alterado
      makeScanned({
        mypStockKey: '5002',
        name: 'Charizard ex',
        catalogRef: 'card:myp:charizard__999',
        cardNumber: '125/197',
        condition: 'NM',
        variant: 'foil',
        mypPrice: 50,
        mypStock: 3,
      }),
      // Já na loja por nome + número + condição + variante (sem mypStockKey nem catalogRef)
      makeScanned({
        mypStockKey: '5003',
        name: 'Pikachu',
        originalName: 'Pikachu',
        catalogRef: 'card:myp:pikachu__777',
        cardNumber: '025/165',
        condition: 'SP',
        variant: 'normal',
        mypPrice: 6,
        mypStock: 1,
      }),
      // Carta genuinamente nova => arquivado
      makeScanned({
        mypStockKey: '5004',
        name: 'Mewtwo ex',
        originalName: 'Mewtwo ex',
        catalogRef: 'card:myp:mewtwo__888',
        cardNumber: '150/165',
        mypPrice: 30,
        mypStock: 1,
      }),
    ];

    const plan = computeArchiveDiff([], scanned, { allowEmptyRemoval: false, storeProducts });

    const byKey = new Map(plan.toInsert.map((i) => [i.item.mypStockKey, i]));
    assert.equal(byKey.get('5001')?.syncState, 'publicado');
    assert.equal(byKey.get('5001')?.publishedProductId, 'prod-key');
    assert.equal(byKey.get('5001')?.customPrice, 18); // preserva preço da vitrine

    assert.equal(byKey.get('5002')?.syncState, 'alterado');
    assert.equal(byKey.get('5002')?.publishedProductId, 'prod-ref');
    assert.equal(byKey.get('5002')?.customStock, 3);

    assert.equal(byKey.get('5003')?.syncState, 'publicado');
    assert.equal(byKey.get('5003')?.publishedProductId, 'prod-name');

    assert.equal(byKey.get('5004')?.syncState, 'arquivado');
    assert.equal(byKey.get('5004')?.publishedProductId ?? null, null);

    assert.equal(plan.counts.novas, 1);
    assert.equal(plan.counts.jaNaLoja, 3);
    assert.equal(plan.counts.iguais, 2);
    assert.equal(plan.counts.alteradas, 1);
    assert.equal(plan.newlyLinkedProducts.filter((p) => !p.hadMypStockKey).length, 2);
  });

  it('não re-publica nem marca como alterado carta vendida/esgotada no Itacaré que ainda está no MYP', () => {
    const storeProducts: ExistingStoreProduct[] = [
      {
        id: 'prod-sold',
        mypStockKey: '6001',
        game: 'pokemon',
        name: 'Umbreon V',
        catalogRef: 'card:myp:umbreon__6001',
        cardNumber: '094/203',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'normal',
        price: 15,
        stock: 0,
        soldCount: 1,
        status: 'inativo',
      },
    ];

    const scanned = [
      makeScanned({
        mypStockKey: '6001',
        name: 'Umbreon V',
        catalogRef: 'card:myp:umbreon__6001',
        cardNumber: '094/203',
        mypPrice: 15,
        mypStock: 1,
      }),
    ];

    const plan = computeArchiveDiff([], scanned, { allowEmptyRemoval: false, storeProducts });
    assert.equal(plan.toInsert.length, 1);
    assert.equal(plan.toInsert[0]!.syncState, 'publicado');
    assert.equal(plan.toInsert[0]!.publishedProductId, 'prod-sold');
    assert.equal(plan.counts.novas, 0);
    assert.equal(plan.counts.alteradas, 0);
    assert.equal(plan.counts.jaNaLoja, 1);
  });

  it('remove do arquivo (sem alarmar removido_myp) carta que sumiu do MYP e já está inativa/zerada no Itacaré', () => {
    const existing = [
      makeExisting({
        id: 'doc-sold-both',
        mypStockKey: '7001',
        syncState: 'publicado',
        publishedProductId: 'prod-7001',
        publishedPrice: 12,
        publishedStock: 0,
        publishedStatus: 'inativo',
        publishedSoldCount: 1,
      }),
      makeExisting({
        id: 'doc-still-active',
        mypStockKey: '7002',
        syncState: 'publicado',
        publishedProductId: 'prod-7002',
        publishedPrice: 12,
        publishedStock: 1,
        publishedStatus: 'ativo',
        publishedSoldCount: 0,
      }),
    ];

    const plan = computeArchiveDiff(existing, [makeScanned({ mypStockKey: '7099' })], {
      allowEmptyRemoval: false,
    });

    assert.deepEqual(plan.toDeleteIds, ['doc-sold-both']);
    assert.deepEqual(plan.toMarkRemovedIds, ['doc-still-active']);
    assert.equal(plan.counts.removidas, 1);
  });

  it('não gera falso "+X novas" em Alteradas no MYP quando houve venda parcial no Itacaré ainda não baixada no MYP', () => {
    // Tinha 2 no MYP e 2 no Itacaré; vendeu 1 no Itacaré (stock=1, soldCount=1), MYP ainda mostra 2
    const storeProducts: ExistingStoreProduct[] = [
      {
        id: 'prod-partial',
        mypStockKey: '8001',
        game: 'pokemon',
        name: 'Gengar ex',
        catalogRef: 'card:myp:gengar__8001',
        cardNumber: '104/162',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'normal',
        price: 25,
        stock: 1,
        soldCount: 1,
        status: 'ativo',
      },
    ];

    const scanned = [
      makeScanned({
        mypStockKey: '8001',
        name: 'Gengar ex',
        catalogRef: 'card:myp:gengar__8001',
        cardNumber: '104/162',
        mypPrice: 25,
        mypStock: 2,
      }),
    ];

    // Caso 1: recém-vinculado (sem prev no arquivo)
    const planFresh = computeArchiveDiff([], scanned, { allowEmptyRemoval: false, storeProducts });
    assert.equal(planFresh.toInsert[0]?.syncState, 'publicado');
    assert.equal(planFresh.counts.alteradas, 0);
    assert.equal(planFresh.counts.newStockUnits, 0);

    // Caso 2: já existente no arquivo com prev.mypStock = 2
    const existing = [
      makeExisting({
        id: 'doc-8001',
        mypStockKey: '8001',
        mypPrice: 25,
        mypStock: 2,
        customPrice: 25,
        customStock: 1,
        syncState: 'publicado',
        publishedProductId: 'prod-partial',
        publishedPrice: 25,
        publishedStock: 1,
        publishedStatus: 'ativo',
        publishedSoldCount: 1,
      }),
    ];
    const planUpdate = computeArchiveDiff(existing, scanned, { allowEmptyRemoval: false, storeProducts });
    assert.equal(planUpdate.toUpdate[0]?.syncState, 'publicado');
    assert.equal(planUpdate.counts.alteradas, 0);
    assert.equal(planUpdate.counts.newStockUnits, 0);
  });

  it('detecta em Sumiram do MYP cartas ativas de origem MYP na loja Itacaré que sumiram do MYP mesmo sem registro prévio no arquivo', () => {
    const storeProducts: ExistingStoreProduct[] = [
      // Carta ativa que veio do MYP (tem mypStockKey) mas sumiu do MYP (vendida lá)
      {
        id: 'prod-gone-myp',
        mypStockKey: '9001',
        game: 'pokemon',
        name: 'Lugias V',
        catalogRef: 'card:myp:lugia__9001',
        cardNumber: '138/195',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'normal',
        imageUrl: 'https://img.mypcards.com/lugia.jpg',
        price: 40,
        stock: 1,
        soldCount: 0,
        status: 'ativo',
      },
      // Carta cadastrada manualmente na loja Itacaré (sem mypStockKey e sem card:myp:) => NÃO pode virar removido_myp
      {
        id: 'prod-manual',
        mypStockKey: null,
        game: 'pokemon',
        name: 'Carta Manual',
        catalogRef: 'card:tcgdex:swsh1-1',
        cardNumber: '001/202',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'normal',
        imageUrl: 'https://example.com/manual.jpg',
        price: 10,
        stock: 1,
        soldCount: 0,
        status: 'ativo',
      },
      // Carta já pausada no Itacaré (inativo, stock 0) => NÃO pode virar removido_myp
      {
        id: 'prod-already-paused',
        mypStockKey: '9002',
        game: 'pokemon',
        name: 'Carta Pausada',
        catalogRef: 'card:myp:paused__9002',
        cardNumber: '010/100',
        condition: 'NM',
        cardLanguage: 'pt',
        variant: 'normal',
        imageUrl: 'https://img.mypcards.com/paused.jpg',
        price: 10,
        stock: 0,
        soldCount: 0,
        status: 'inativo',
      },
    ];

    const scanned = [makeScanned({ mypStockKey: '9999', name: 'Outra Carta' })];

    const plan = computeArchiveDiff([], scanned, { allowEmptyRemoval: false, storeProducts });

    const removed = plan.toInsert.filter((i) => i.syncState === 'removido_myp');
    assert.equal(removed.length, 1);
    assert.equal(removed[0]?.publishedProductId, 'prod-gone-myp');
    assert.equal(removed[0]?.item.mypStockKey, '9001');
    assert.equal(plan.counts.removidas, 1);
  });
});

describe('anti-SSRF em redirects (Important #1)', () => {
  it('isAllowedMypUrl permite apenas https://mypcards.com e https://www.mypcards.com', () => {
    assert.equal(isAllowedMypUrl('https://mypcards.com/wallax'), true);
    assert.equal(isAllowedMypUrl('https://www.mypcards.com/wallax/pokemon?page=2'), true);
    assert.equal(isAllowedMypUrl('http://mypcards.com/wallax'), false);
    assert.equal(isAllowedMypUrl('http://127.0.0.1/admin'), false);
    assert.equal(isAllowedMypUrl('https://evil.com/wallax'), false);
    assert.equal(isAllowedMypUrl('https://mypcards.com:8443/wallax'), false);
  });

  it('fetchMypHtml rejeita redirect HTTP 302 para host externo ou IP interno', async () => {
    const fakeFetcher = (async () =>
      new Response('', {
        status: 302,
        headers: { location: 'http://127.0.0.1/internal-secret' },
      })) as unknown as typeof fetch;

    await assert.rejects(
      () => fetchMypHtml('https://mypcards.com/wallax', new AbortController().signal, fakeFetcher),
      /redirecionamento inválido/i,
    );
  });

  it('fetchMypHtml segue redirect relativo válido dentro do mypcards.com', async () => {
    let calls = 0;
    const fakeFetcher = (async (url: string) => {
      calls++;
      if (calls === 1) {
        return new Response('', { status: 302, headers: { location: '/Wallax/pokemon' } });
      }
      assert.equal(url, 'https://mypcards.com/Wallax/pokemon');
      return new Response('<h2 class="nome-vendedor">Wallax</h2>', { status: 200 });
    }) as unknown as typeof fetch;

    const res = await fetchMypHtml('https://mypcards.com/wallax', new AbortController().signal, fakeFetcher);
    assert.equal(res.status, 200);
    assert.equal(calls, 2);
  });
});

describe('parseCurlHttpResponse (parser de headers/body do curl sem -L)', () => {
  it('extrai status 200 e corpo HTML UTF-8 preservando quebras de linha', () => {
    const raw =
      'HTTP/2 200 \r\ncontent-type: text/html; charset=UTF-8\r\nserver: cloudflare\r\n\r\n<html>\n<body>Olá MYP</body>\n</html>';
    const parsed = parseCurlHttpResponse(raw);
    assert.equal(parsed.status, 200);
    assert.equal(parsed.location, null);
    assert.equal(parsed.body, '<html>\n<body>Olá MYP</body>\n</html>');
  });

  it('extrai status 302 e header location (case-insensitive)', () => {
    const raw = 'HTTP/1.1 302 Found\r\nLocation: /Wallax/pokemon\r\nContent-Length: 0\r\n\r\n';
    const parsed = parseCurlHttpResponse(raw);
    assert.equal(parsed.status, 302);
    assert.equal(parsed.location, '/Wallax/pokemon');
    assert.equal(parsed.body, '');
  });

  it('ignora bloco inicial HTTP/1.1 200 Connection established de proxy CONNECT', () => {
    const raw =
      'HTTP/1.1 200 Connection established\r\n\r\n' +
      'HTTP/2 200 \r\ncontent-type: text/html\r\n\r\n<h2 class="nome-vendedor">Wallax</h2>';
    const parsed = parseCurlHttpResponse(raw);
    assert.equal(parsed.status, 200);
    assert.equal(parsed.body, '<h2 class="nome-vendedor">Wallax</h2>');
  });
});
