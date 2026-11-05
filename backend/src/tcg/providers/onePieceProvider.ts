import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import { searchLocalCatalog, resolveLocalCatalogCardById } from '../localCatalog.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

const ONE_PIECE_ALIASES: Record<string, string> = {
  zoro: 'Roronoa Zoro',
  luffy: 'Monkey.D.Luffy',
  law: 'Trafalgar Law',
  ace: 'Portgas.D.Ace',
  doflamingo: 'Donquixote Doflamingo',
  crocodile: 'Sir Crocodile',
  teach: 'Marshall.D.Teach',
  blackbeard: 'Marshall.D.Teach',
  whitebeard: 'Edward.Newgate',
  kid: 'Eustass"Captain"Kid',
};

export class OnePieceProvider implements TcgCardProvider {
  readonly gameId = 'onepiece';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];

    const alias = ONE_PIECE_ALIASES[trimmed.toLowerCase()];
    const queryToUse = alias || trimmed;

    // Busca no catálogo local e no MYP em paralelo
    const [localHits, mypHits] = await Promise.all([
      Promise.resolve(searchLocalCatalog('onepiece', queryToUse)),
      searchMypByGame('onepiece', queryToUse).catch(() => []),
    ]);

    // Mapeia preços do MYP por número de carta limpo (ex: "op10045")
    const priceByNumber = new Map<string, import('../types.js').MarketPrice>();
    for (const m of mypHits) {
      if (m.number && m.marketPrice) {
        priceByNumber.set(m.number.toLowerCase().replace(/[^a-z0-9]/g, ''), m.marketPrice);
      }
    }

    const combined: CardSearchResult[] = [];
    const seenIds = new Set<string>();

    // 1. Catálogo local (prioritário, completo, com imagens de alta resolução e variantes alt-art)
    for (const card of localHits) {
      const cleanNum = (card.number || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const price = cleanNum ? priceByNumber.get(cleanNum) : undefined;
      combined.push({
        ...card,
        marketPrice: card.marketPrice || price,
        game: 'onepiece',
      });
      seenIds.add(card.id);
    }

    // 2. Cartas do MYP que não estavam no catálogo local
    for (const card of mypHits) {
      const cleanNum = (card.number || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const alreadyHave = combined.some((c) => {
        const cNum = (c.number || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return cNum && cleanNum && cNum === cleanNum;
      });
      if (!alreadyHave && !seenIds.has(card.id)) {
        combined.push({ ...card, game: 'onepiece' });
      }
    }

    return combined;
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    if (id.startsWith('tcg:')) {
      return resolveLocalCatalogCardById(id, 'onepiece');
    }
    const res = await resolveMypById(id);
    return res ? { ...res, game: 'onepiece' } : null;
  }
}
