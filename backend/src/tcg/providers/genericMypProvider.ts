import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import { searchLocalCatalog, resolveLocalCatalogCardById } from '../localCatalog.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class GenericMypProvider implements TcgCardProvider {
  readonly gameId: string;

  constructor(gameId: string) {
    this.gameId = gameId;
  }

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];

    // Busca no catálogo local e no MYP em paralelo
    const [localHits, mypHits] = await Promise.all([
      Promise.resolve(searchLocalCatalog(this.gameId, trimmed)),
      searchMypByGame(this.gameId, trimmed).catch(() => []),
    ]);

    if (localHits.length === 0 && mypHits.length === 0) {
      return [];
    }

    // Mapeia preços do MYP por número de carta limpo
    const priceByNumber = new Map<string, import('../types.js').MarketPrice>();
    for (const m of mypHits) {
      if (m.number && m.marketPrice) {
        priceByNumber.set(m.number.toLowerCase().replace(/[^a-z0-9]/g, ''), m.marketPrice);
      }
    }

    const combined: CardSearchResult[] = [];
    const seenIds = new Set<string>();

    // 1. Resultados do catálogo local enriquecidos com preço do MYP
    for (const card of localHits) {
      const cleanNum = (card.number || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const price = cleanNum ? priceByNumber.get(cleanNum) : undefined;
      combined.push({
        ...card,
        marketPrice: card.marketPrice || price,
        game: this.gameId,
      });
      seenIds.add(card.id);
    }

    // 2. Resultados do MYP que não estão no catálogo local
    for (const card of mypHits) {
      const cleanNum = (card.number || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const alreadyHave = combined.some((c) => {
        const cNum = (c.number || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return cNum && cleanNum && cNum === cleanNum;
      });
      if (!alreadyHave && !seenIds.has(card.id)) {
        combined.push({ ...card, game: this.gameId });
      }
    }

    return combined;
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    if (id.startsWith('tcg:')) {
      return resolveLocalCatalogCardById(id, this.gameId);
    }
    const card = await resolveMypById(id);
    return card ? { ...card, game: this.gameId } : null;
  }
}
