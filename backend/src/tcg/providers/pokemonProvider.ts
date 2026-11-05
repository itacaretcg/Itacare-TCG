import { searchCards, resolveCardById } from '../../cardSearch.js';
import type { CardSearchResult, TcgCardProvider } from '../types.js';

export class PokemonProvider implements TcgCardProvider {
  readonly gameId = 'pokemon';

  async searchCards(q: string): Promise<CardSearchResult[]> {
    const results = await searchCards(q);
    return results.map((r) => ({ ...r, game: 'pokemon' }));
  }

  async resolveCardById(id: string): Promise<CardSearchResult | null> {
    const card = await resolveCardById(id);
    return card ? { ...card, game: 'pokemon' } : null;
  }
}

