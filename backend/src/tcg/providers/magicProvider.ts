import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class MagicProvider implements TcgCardProvider {
  readonly gameId = 'magic';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];

    const [mypHits, scryHits] = await Promise.all([
      searchMypByGame('magic', trimmed).catch(() => []),
      fetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(trimmed)}`, {
        headers: { 'User-Agent': 'ItacareTCG/1.0 (https://itacaretcg.com.br)' },
        signal: AbortSignal.timeout(4000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => (data?.data ?? []) as any[])
        .catch(() => []),
    ]);

    const combined: CardSearchResult[] = [...mypHits];
    const seenNames = new Set(mypHits.map((m) => m.name.toLowerCase()));

    for (const card of scryHits) {
      const name = card.name ?? '';
      if (!seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        const img = card.image_uris?.normal || card.card_faces?.[0]?.image_uris?.normal || '';
        const imgSmall = card.image_uris?.small || card.card_faces?.[0]?.image_uris?.small || img;
        const imgLarge = card.image_uris?.large || card.card_faces?.[0]?.image_uris?.large || img;
        combined.push({
          id: `scry:${card.id}`,
          name,
          set: card.set_name ?? 'Magic: The Gathering',
          number: card.collector_number ?? '',
          rarity: card.rarity ?? '',
          artist: card.artist ?? '',
          imageUrl: imgSmall || img,
          imageLarge: imgLarge || img,
          game: 'magic',
        });
      }
    }

    return combined.map((r) => ({ ...r, game: 'magic' }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    if (id.startsWith('myp:')) {
      const card = await resolveMypById(id);
      return card ? { ...card, game: 'magic' } : null;
    }
    if (id.startsWith('scry:')) {
      const scryId = id.slice('scry:'.length);
      try {
        const res = await fetch(`https://api.scryfall.com/cards/${encodeURIComponent(scryId)}`, {
          headers: { 'User-Agent': 'ItacareTCG/1.0 (https://itacaretcg.com.br)' },
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return null;
        const card = await res.json();
        const img = card.image_uris?.normal || card.card_faces?.[0]?.image_uris?.normal || '';
        const imgSmall = card.image_uris?.small || card.card_faces?.[0]?.image_uris?.small || img;
        const imgLarge = card.image_uris?.large || card.card_faces?.[0]?.image_uris?.large || img;
        return {
          id,
          name: card.name,
          set: card.set_name ?? 'Magic: The Gathering',
          number: card.collector_number ?? '',
          rarity: card.rarity ?? '',
          artist: card.artist ?? '',
          imageUrl: imgSmall || img,
          imageLarge: imgLarge || img,
          game: 'magic',
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

