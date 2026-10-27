/** Agrupa itens por coleção/set, preservando a ordem de chegada — usado em qualquer lista de
 * busca que exiba resultados agrupados por edição (CardPicker, CatalogPicker, GlobalSearch). */
export function groupBySet<T>(items: T[], keyOf: (item: T) => string, fallbackLabel: string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item) || fallbackLabel;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return [...groups.entries()];
}
