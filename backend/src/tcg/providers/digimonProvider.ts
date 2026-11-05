import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class DigimonProvider implements TcgCardProvider {
  readonly gameId = 'digimon';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];

    const [mypHits, digiHits] = await Promise.all([
      searchMypByGame('digimon', trimmed).catch(() => []),
      fetch(`https://digimoncard.io/api-public/search.php?n=${encodeURIComponent(trimmed)}`, {
        signal: AbortSignal.timeout(4000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => (Array.isArray(data) ? data : []))
        .catch(() => []),
    ]);

    const combined: CardSearchResult[] = [...mypHits];
    const seenCodes = new Set(mypHits.map((m) => m.number.toLowerCase()));

    for (const card of digiHits) {
      const code = card.id ?? '';
      if (!seenCodes.has(code.toLowerCase())) {
        seenCodes.add(code.toLowerCase());
        const img = `https://images.digimoncard.io/images/cards/${code}.jpg`;
        const set = Array.isArray(card.set_name) ? card.set_name[0] : card.set_name;
        combined.push({
          id: `digi:${code}`,
          name: card.name,
          set: set || 'Digimon Card Game',
          number: code,
          rarity: card.rarity ?? '',
          artist: card.artist ?? '',
          imageUrl: img,
          imageLarge: img,
          game: 'digimon',
        });
      }
    }

    return combined.map((r) => ({ ...r, game: 'digimon' }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    if (id.startsWith('myp:')) {
      const card = await resolveMypById(id);
      return card ? { ...card, game: 'digimon' } : null;
    }
    if (id.startsWith('digi:')) {
      const code = id.slice('digi:'.length);
      try {
        const res = await fetch(`https://digimoncard.io/api-public/search.php?card=${encodeURIComponent(code)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return null;
        const data = await res.json();
        const card = Array.isArray(data) ? data[0] : data;
        if (!card) return null;
        const img = `https://images.digimoncard.io/images/cards/${code}.jpg`;
        const set = Array.isArray(card.set_name) ? card.set_name[0] : card.set_name;
        return {
          id,
          name: card.name,
          set: set || 'Digimon Card Game',
          number: code,
          rarity: card.rarity ?? '',
          artist: card.artist ?? '',
          imageUrl: img,
          imageLarge: img,
          game: 'digimon',
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

