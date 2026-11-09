import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

type LorcanaApiCard = {
  Name: string;
  Set_Name: string;
  Unique_ID: string;
  Card_Num: number;
  Rarity: string;
  Artist: string;
  Image: string;
};

let cachedLorcanaCards: LorcanaApiCard[] | null = null;
let lastLorcanaFetch = 0;
const LORCANA_CACHE_TTL = 24 * 60 * 60 * 1000;

export async function getLorcanaAllCards(): Promise<LorcanaApiCard[]> {
  const now = Date.now();
  if (cachedLorcanaCards && now - lastLorcanaFetch < LORCANA_CACHE_TTL) {
    return cachedLorcanaCards;
  }
  try {
    const res = await fetch('https://api.lorcana-api.com/cards/all', {
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        cachedLorcanaCards = data;
        lastLorcanaFetch = now;
        return data;
      }
    }
  } catch {
    // fallback se a API remota estiver inacessível
  }
  return cachedLorcanaCards ?? [];
}

export class LorcanaProvider implements TcgCardProvider {
  readonly gameId = 'lorcana';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim().toLowerCase();
    if (!trimmed) return [];

    const cleanNum = trimmed.replace(/^(?:0+)?(\d+)(?:\/\d+)?$/, '$1');
    const isNumSearch = /^\d+$/.test(cleanNum);

    const [mypHits, allLorcana] = await Promise.all([
      searchMypByGame('lorcana', q.trim()).catch(() => []),
      getLorcanaAllCards(),
    ]);

    const hits: CardSearchResult[] = [...mypHits];
    const seenNames = new Set(mypHits.map((m) => m.name.toLowerCase()));

    const filtered = allLorcana
      .filter((c) => {
        if (!c.Name) return false;
        if (c.Name.toLowerCase().includes(trimmed)) return true;
        if (c.Unique_ID && c.Unique_ID.toLowerCase().includes(trimmed)) return true;
        if (isNumSearch && String(c.Card_Num) === cleanNum) return true;
        return false;
      })
      .slice(0, 40);

    for (const card of filtered) {
      if (!seenNames.has(card.Name.toLowerCase())) {
        seenNames.add(card.Name.toLowerCase());
        hits.push({
          id: `lorcana:${card.Unique_ID || card.Card_Num}`,
          name: card.Name,
          set: card.Set_Name ?? 'Disney Lorcana',
          number: String(card.Card_Num ?? ''),
          rarity: card.Rarity ?? '',
          artist: card.Artist ?? '',
          imageUrl: card.Image ?? '',
          imageLarge: card.Image ?? '',
          game: 'lorcana',
        });
      }
    }

    return hits.map((r) => ({ ...r, game: 'lorcana' }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    if (id.startsWith('myp:')) {
      const card = await resolveMypById(id);
      return card ? { ...card, game: 'lorcana' } : null;
    }
    if (id.startsWith('lorcana:')) {
      const uniqueId = id.slice('lorcana:'.length);
      const all = await getLorcanaAllCards();
      const card = all.find((c) => c.Unique_ID === uniqueId || String(c.Card_Num) === uniqueId);
      if (!card) return null;
      return {
        id,
        name: card.Name,
        set: card.Set_Name ?? 'Disney Lorcana',
        number: String(card.Card_Num ?? ''),
        rarity: card.Rarity ?? '',
        artist: card.Artist ?? '',
        imageUrl: card.Image ?? '',
        imageLarge: card.Image ?? '',
        game: 'lorcana',
      };
    }
    return null;
  }
}
