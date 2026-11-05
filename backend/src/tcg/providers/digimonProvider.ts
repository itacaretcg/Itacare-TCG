import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class DigimonProvider implements TcgCardProvider {
  readonly gameId = 'digimon';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];

    const isCode = /^[a-zA-Z]{1,4}\d{0,3}[-_ ]\d{1,4}/i.test(trimmed);

    const [mypHits, digiNameHits, digiCodeHits] = await Promise.all([
      searchMypByGame('digimon', trimmed).catch(() => []),
      fetch(`https://digimoncard.io/api-public/search.php?n=${encodeURIComponent(trimmed)}`, {
        signal: AbortSignal.timeout(4000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => (Array.isArray(data) ? data : []))
        .catch(() => []),
      isCode
        ? fetch(`https://digimoncard.io/api-public/search.php?card=${encodeURIComponent(trimmed)}`, {
            signal: AbortSignal.timeout(4000),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => (Array.isArray(data) ? data : data ? [data] : []))
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const combined: CardSearchResult[] = [];
    const seenCodes = new Set<string>();

    // Se bateu na busca direta por código (ex: BT1-010), coloca no topo
    for (const card of digiCodeHits) {
      const code = card.id ?? '';
      if (code && !seenCodes.has(code.toLowerCase())) {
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

    for (const m of mypHits) {
      combined.push(m);
      if (m.number) seenCodes.add(m.number.toLowerCase());
    }

    for (const card of digiNameHits) {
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
