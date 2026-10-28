import { SealedProduct } from './models.js';

export type SealedCatalogHit = {
  id: string;
  name: string;
  setName: string;
  imageUrl: string;
  imageZoomUrl: string;
  sourceUrl: string;
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "Code Card - ..." é um código digital de resgate (sem o produto físico), não algo que dá pra
// anunciar/entregar — a TCGplayer mistura isso no mesmo feed de produto lacrado (não tem um
// campo "é físico"), então filtra pelo nome mesmo.
const NOT_SELLABLE_RX = /^code card\b/i;

/** Busca por substring (não por palavra inteira) — o vendedor ainda está digitando, então
 * "parceiros inici" já deve achar "Box Parceiros Iniciais". O catálogo é pequeno o bastante
 * (alguns milhares de itens) pra um regex sem índice de texto dar conta tranquilo. */
/** Resolve UM produto lacrado pelo id exato (o próprio `_id` do Mongo, gravado em `catalogRef`
 * na hora do pick) — usado quando a ficha "mesma carta, vários vendedores" não acha nenhum
 * `Product` local. Diferente da busca por carta, aqui não há fonte externa: o catálogo já é
 * uma coleção local, então "resolver por id" é só uma leitura direta. */
export async function resolveSealedById(id: string): Promise<SealedCatalogHit | null> {
  let doc;
  try {
    doc = await SealedProduct.findById(id);
  } catch {
    return null; // id que não é um ObjectId válido faz o Mongoose lançar CastError
  }
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name,
    setName: doc.setName,
    imageUrl: doc.imageUrl,
    imageZoomUrl: doc.imageZoomUrl,
    sourceUrl: doc.sourceUrl,
  };
}

export async function searchSealedCatalog(raw: string): Promise<SealedCatalogHit[]> {
  const q = raw.trim();
  if (!q) return [];
  const regex = new RegExp(escapeRegex(q), 'i');
  // Teto generoso (bem acima do que uma página mostra) — ver GET /catalog/search pra paginação.
  const docs = await SealedProduct.find({ name: regex, $nor: [{ name: NOT_SELLABLE_RX }] }).limit(200);
  return docs.map((d) => ({
    id: String(d._id),
    name: d.name,
    setName: d.setName,
    imageUrl: d.imageUrl,
    imageZoomUrl: d.imageZoomUrl,
    sourceUrl: d.sourceUrl,
  }));
}
