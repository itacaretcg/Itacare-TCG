// Função pura usada pela rota GET /api/sellers/:id/editions (ver index.ts) pra agrupar as
// edições (setName) distintas de um vendedor, juntando duplicatas causadas pelo prefixo
// "ME: " (ver incidente "30th Celebration" — mesma normalização já usada no filtro setName
// de GET /api/products). Fica fora de index.ts de propósito: index.ts conecta no Mongo e sobe
// o Express logo que é importado (ver main() no fim do arquivo), então importar daquele arquivo
// num teste unitário puro derrubaria o processo de teste com ECONNREFUSED + process.exit(1).
// Mesmo padrão de buildOffersFilter em offersFilter.ts.
export function groupEditionsByNormalizedSetName(
  rows: { _id: string; count: number }[],
): { setName: string; count: number }[] {
  const bySetName = new Map<string, number>();
  for (const r of rows) {
    const normalized = r._id.replace(/^ME:\s*/i, '').trim();
    bySetName.set(normalized, (bySetName.get(normalized) ?? 0) + r.count);
  }
  return Array.from(bySetName.entries())
    .map(([setName, count]) => ({ setName, count }))
    .sort((a, b) => a.setName.localeCompare(b.setName, 'pt-BR'));
}
