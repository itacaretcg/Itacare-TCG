/**
 * Utilitário de SEO e Sanitização de JSON-LD
 * Protege contra injeção de scripts (XSS) e incompatibilidades de quebra de linha (\u2028 / \u2029)
 * ao serializar objetos estruturados para blocos <script type="application/ld+json">.
 * Padrão extraído e refinado de next-forge / W3C HTML5 Script escaping.
 */

export const escapeJsonForHtml = (json: string): string =>
  json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

export const serializeJsonLd = (data: unknown): string =>
  escapeJsonForHtml(JSON.stringify(data));
