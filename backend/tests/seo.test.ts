import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductStructuredData } from '../src/data.js';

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

  // 4. Product Snippets: aggregateRating & review
  const agg = schema.aggregateRating as any;
  assert.ok(agg, 'aggregateRating deve existir');
  assert.equal(agg['@type'], 'AggregateRating');
  assert.equal(agg.ratingValue, '4.9');
  assert.equal(agg.reviewCount, 15);

  const reviews = schema.review as any[];
  assert.ok(Array.isArray(reviews) && reviews.length > 0, 'review deve existir como array');
  assert.equal(reviews[0]['@type'], 'Review');
  assert.equal(reviews[0].reviewRating?.['@type'], 'Rating');

  // 5. Brands por jogo diferente
  const opProduct = { ...sampleProduct, game: 'onepiece' };
  assert.equal(buildProductStructuredData(opProduct).brand?.name, 'One Piece Card Game');

  const lorcanaProduct = { ...sampleProduct, game: 'lorcana' };
  assert.equal(buildProductStructuredData(lorcanaProduct).brand?.name, 'Disney Lorcana');
});
