import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class YugiohProvider implements TcgCardProvider {
  readonly gameId = 'yugioh';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];

    // Busca no MYP e na API aberta do YGOPRODeck em paralelo
    const [mypHits, ygoHits] = await Promise.all([
      searchMypByGame('yugioh', trimmed).catch(() => []),
      fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${encodeURIComponent(trimmed)}`, {
        signal: AbortSignal.timeout(4000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => (data?.data ?? []) as any[])
        .catch(() => []),
    ]);

    const combined: CardSearchResult[] = [...mypHits];
    const seenNames = new Set(mypHits.map((m) => m.name.toLowerCase()));

    for (const card of ygoHits) {
      const name = card.name ?? '';
      if (!seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        const primarySet = card.card_sets?.[0];
        const primaryImg = card.card_images?.[0];
        combined.push({
          id: `ygopd:${card.id}`,
          name,
          set: primarySet?.set_name ?? 'Yu-Gi-Oh!',
          number: primarySet?.set_code ?? String(card.id),
          rarity: primarySet?.set_rarity ?? '',
          artist: '',
          imageUrl: primaryImg?.image_url_small || primaryImg?.image_url || '',
          imageLarge: primaryImg?.image_url || '',
          game: 'yugioh',
        });
      }
    }

    return combined.map((r) => ({ ...r, game: 'yugioh' }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    if (id.startsWith('myp:')) {
      const card = await resolveMypById(id);
      return card ? { ...card, game: 'yugioh' } : null;
    }
    if (id.startsWith('ygopd:')) {
      const numId = id.slice('ygopd:'.length);
      try {
        const res = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?id=${encodeURIComponent(numId)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return null;
        const data = await res.json();
        const card = data?.data?.[0];
        if (!card) return null;
        const primarySet = card.card_sets?.[0];
        const primaryImg = card.card_images?.[0];
        return {
          id,
          name: card.name,
          set: primarySet?.set_name ?? 'Yu-Gi-Oh!',
          number: primarySet?.set_code ?? String(card.id),
          rarity: primarySet?.set_rarity ?? '',
          artist: '',
          imageUrl: primaryImg?.image_url_small || primaryImg?.image_url || '',
          imageLarge: primaryImg?.image_url || '',
          game: 'yugioh',
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

