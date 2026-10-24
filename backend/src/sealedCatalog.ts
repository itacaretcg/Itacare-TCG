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

/** Busca por substring (não por palavra inteira) — o vendedor ainda está digitando, então
 * "parceiros inici" já deve achar "Box Parceiros Iniciais". O catálogo é pequeno o bastante
 * (alguns milhares de itens) pra um regex sem índice de texto dar conta tranquilo. */
export async function searchSealedCatalog(raw: string): Promise<SealedCatalogHit[]> {
  const q = raw.trim();
  if (!q) return [];
  const regex = new RegExp(escapeRegex(q), 'i');
  const docs = await SealedProduct.find({ name: regex }).limit(40);
  return docs.map((d) => ({
    id: String(d._id),
    name: d.name,
    setName: d.setName,
    imageUrl: d.imageUrl,
    imageZoomUrl: d.imageZoomUrl,
    sourceUrl: d.sourceUrl,
  }));
}
