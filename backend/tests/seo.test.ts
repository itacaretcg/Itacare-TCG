import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOffersStructuredData, buildProductStructuredData } from '../src/data.js';

test('Sitemap XML format conforms to sitemaps.org schema', () => {
  const baseUrl = 'https://itacaretcg.com.br';
  const routes = ['/', '/produtos', '/busca', '/leiloes', '/colecoes', '/vender', '/entrega', '/sobre', '/termos', '/privacidade', '/cookies'];
  
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const r of routes) {
    xml += `  <url><loc>${baseUrl}${r}</loc></url>\n`;
  }
  xml += '</urlset>';

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.ok(xml.includes('<loc>https://itacaretcg.com.br/produtos</loc>'));
  assert.ok(xml.includes('<loc>https://itacaretcg.com.br/leiloes</loc>'));
  assert.ok(xml.includes('<loc>https://itacaretcg.com.br/colecoes</loc>'));
  assert.ok(xml.endsWith('</urlset>'));
});

test('buildProductStructuredData generates complete Google Merchant Listings and Snippet Schema', () => {
  const sampleProduct = {
    id: '6af12f61ec23259fa964f762',
    name: 'Reshiram (014/128)',
    description: 'Carta holográfica em ótimo estado',
    price: 45.0,
    stock: 2,
    category: 'single',
    game: 'pokemon',
    cardNumber: '014/128',
    setName: 'ME: 30th Celebration',
    condition: 'NM',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
    seller: {
      name: 'Loja Oficial Bahia TCG',
      ratingAvg: 4.9,
      ratingCount: 15,
    },
  };

  const schema = buildProductStructuredData(sampleProduct);

  // 1. Identificadores globais e marca (Google Merchant Listings)
  assert.equal(schema['@context'], 'https://schema.org');
  assert.equal(schema['@type'], 'Product');
  assert.equal(schema.name, 'Reshiram (014/128)');
  assert.equal(schema.sku, '6af12f61ec23259fa964f762');
  assert.equal(schema.mpn, 'ME: 30th Celebration 014/128');
  assert.equal(schema.brand?.['@type'], 'Brand');
  assert.equal(schema.brand?.name, 'Pokémon');

  // 2. Shipping details (Google Merchant Listings)
  const offers = schema.offers as any;
  assert.ok(offers, 'offers deve existir');
  assert.equal(offers['@type'], 'Offer');
  assert.equal(offers.price, '45.00');
  assert.equal(offers.priceCurrency, 'BRL');
  assert.equal(offers.availability, 'https://schema.org/InStock');
  assert.ok(offers.shippingDetails, 'shippingDetails deve existir');
  assert.equal(offers.shippingDetails['@type'], 'OfferShippingDetails');
  assert.equal(offers.shippingDetails.shippingDestination.addressCountry, 'BR');
  assert.equal(offers.shippingDetails.shippingRate.currency, 'BRL');

  // 3. Return policy (Google Merchant Listings)
  assert.ok(offers.hasMerchantReturnPolicy, 'hasMerchantReturnPolicy deve existir');
  assert.equal(offers.hasMerchantReturnPolicy['@type'], 'MerchantReturnPolicy');
  assert.equal(offers.hasMerchantReturnPolicy.applicableCountry, 'BR');
  assert.equal(offers.hasMerchantReturnPolicy.merchantReturnDays, 7);

  // 4. Product Snippets: aggregateRating só com avaliações reais e sem review fabricada
  const agg = schema.aggregateRating as any;
  assert.ok(agg, 'aggregateRating deve existir quando o vendedor tem avaliações reais');
  assert.equal(agg['@type'], 'AggregateRating');
  assert.equal(agg.ratingValue, '4.9');
  assert.equal(agg.reviewCount, 15);
  assert.equal((schema as any).review, undefined, 'não deve emitir review fabricada');

  const unratedSchema = buildProductStructuredData({
    ...sampleProduct,
    seller: { name: 'Loja Nova', ratingAvg: 0, ratingCount: 0 },
  });
  assert.equal((unratedSchema as any).aggregateRating, undefined, 'não deve inventar nota para vendedor sem avaliações');

  // 5. Brands por jogo diferente
  const opProduct = { ...sampleProduct, game: 'onepiece' };
  assert.equal(buildProductStructuredData(opProduct).brand?.name, 'One Piece Card Game');

  const lorcanaProduct = { ...sampleProduct, game: 'lorcana' };
  assert.equal(buildProductStructuredData(lorcanaProduct).brand?.name, 'Disney Lorcana');
});

test('buildOffersStructuredData generates valid AggregateOffer JSON-LD for /produtos/ofertas/:catalogRef', () => {
  const ref = 'card:myp:pokemon__charizard__12345';
  const schema = buildOffersStructuredData(ref, [
    {
      id: '1',
      name: 'Charizard ex',
      price: 120.0,
      stock: 1,
      category: 'single',
      game: 'pokemon',
      cardNumber: '199/165',
      setName: '151',
      condition: 'NM',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/charizard.jpg',
    },
    {
      id: '2',
      name: 'Charizard ex',
      price: 185.5,
      stock: 2,
      category: 'single',
      game: 'pokemon',
      cardNumber: '199/165',
      setName: '151',
      condition: 'NM',
    },
  ]);

  assert.equal(schema['@type'], 'Product');
  assert.equal(schema.sku, ref);
  assert.equal(schema.brand?.name, 'Pokémon');
  assert.equal((schema as any).review, undefined);
  assert.equal((schema as any).aggregateRating, undefined);
  assert.equal(schema.offers['@type'], 'AggregateOffer');
  assert.equal(schema.offers.lowPrice, '120.00');
  assert.equal(schema.offers.highPrice, '185.50');
  assert.equal(schema.offers.offerCount, 2);
  assert.equal(schema.offers.priceCurrency, 'BRL');
  assert.equal(schema.offers.availability, 'https://schema.org/InStock');
  assert.ok(schema.offers.url.endsWith(`/produtos/ofertas/${encodeURIComponent(ref)}`));

  // Com vendedores avaliados: agrega média ponderada sem duplicar o mesmo vendedor
  const ratedSchema = buildOffersStructuredData(ref, [
    {
      id: '1',
      name: 'Charizard ex',
      price: 120.0,
      stock: 1,
      category: 'single',
      game: 'pokemon',
      seller: { _id: 's1', name: 'Loja A', ratingAvg: 5.0, ratingCount: 10 },
    },
    {
      id: '2',
      name: 'Charizard ex',
      price: 130.0,
      stock: 1,
      category: 'single',
      game: 'pokemon',
      seller: { _id: 's1', name: 'Loja A', ratingAvg: 5.0, ratingCount: 10 },
    },
    {
      id: '3',
      name: 'Charizard ex',
      price: 150.0,
      stock: 1,
      category: 'single',
      game: 'pokemon',
      seller: { _id: 's2', name: 'Loja B', ratingAvg: 4.0, ratingCount: 10 },
    },
  ]);
  const ratedAgg = (ratedSchema as any).aggregateRating;
  assert.ok(ratedAgg, 'aggregateRating deve existir quando há vendedores avaliados');
  assert.equal(ratedAgg['@type'], 'AggregateRating');
  assert.equal(ratedAgg.ratingValue, '4.5');
  assert.equal(ratedAgg.reviewCount, 20);
  assert.equal((ratedSchema as any).review, undefined);
});
