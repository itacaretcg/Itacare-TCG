// Função pura usada pela rota GET /api/products/offers/:catalogRef (ver index.ts) pra montar
// o filtro opcional de condition/cardLanguage/variant/minStock a partir da query string.
// Fica fora de index.ts de propósito: index.ts conecta no Mongo e sobe o Express logo que é
// importado (ver main() no fim do arquivo), então importar daquele arquivo num teste unitário
// puro (sem subir app/banco, no mesmo padrão dos outros testes deste projeto) derrubaria o
// processo de teste com ECONNREFUSED + process.exit(1). minRating fica de fora por depender do
// seller populado (ver index.ts), não cabe numa função pura sobre Product.
export function buildOffersFilter(q: Record<string, string | undefined>): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (q.condition) filter.condition = String(q.condition);
  if (q.cardLanguage) filter.cardLanguage = String(q.cardLanguage);
  if (q.variant) filter.variant = String(q.variant);
  const minStock = q.minStock ? Number(q.minStock) : undefined;
  if (Number.isFinite(minStock)) filter.stock = { $gte: minStock };
  return filter;
}
