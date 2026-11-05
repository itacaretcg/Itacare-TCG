import { searchMypByGame, resolveMypById } from '../../mypCards.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class GenericMypProvider implements TcgCardProvider {
  readonly gameId: string;

  constructor(gameId: string) {
    this.gameId = gameId;
  }

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];
    const hits = await searchMypByGame(this.gameId, trimmed);
    return hits.map((r) => ({ ...r, game: this.gameId }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    const card = await resolveMypById(id);
    return card ? { ...card, game: this.gameId } : null;
  }
}

