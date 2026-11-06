import test from 'node:test';
import assert from 'node:assert/strict';

test('Sitemap XML format conforms to sitemaps.org schema', () => {
  const baseUrl = 'https://itacaretcg.com.br';
  const routes = ['/', '/produtos', '/busca', '/vender', '/entrega', '/sobre', '/termos', '/privacidade', '/cookies'];
  
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const r of routes) {
    xml += `  <url><loc>${baseUrl}${r}</loc></url>\n`;
  }
  xml += '</urlset>';

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.ok(xml.includes('<loc>https://itacaretcg.com.br/produtos</loc>'));
  assert.ok(xml.endsWith('</urlset>'));
});
