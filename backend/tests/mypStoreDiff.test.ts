import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeArchiveDiff,
  fetchMypHtml,
  isAllowedMypUrl,
  parseCurlHttpResponse,
  type ExistingArchiveSnapshot,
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
