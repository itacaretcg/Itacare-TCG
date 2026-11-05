import { searchMypByGame, resolveMypById } from '../../mypCards.js';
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

    let results = await searchMypByGame('onepiece', trimmed);
    if (results.length === 0) {
      const alias = ONE_PIECE_ALIASES[trimmed.toLowerCase()];
      if (alias) {
        results = await searchMypByGame('onepiece', alias);
      }
    }
    return results.map((r) => ({ ...r, game: 'onepiece' }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    const res = await resolveMypById(id);
    return res ? { ...res, game: 'onepiece' } : null;
  }
}

