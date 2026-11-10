import { GAME_IDS } from '../data.js';
import { PokemonProvider } from './providers/pokemonProvider.js';
import { OnePieceProvider } from './providers/onePieceProvider.js';
import { YugiohProvider } from './providers/yugiohProvider.js';
import { MagicProvider } from './providers/magicProvider.js';
import { LorcanaProvider } from './providers/lorcanaProvider.js';
import { DigimonProvider } from './providers/digimonProvider.js';
import { GenericMypProvider } from './providers/genericMypProvider.js';
import { resolveLocalCatalogCardById } from './localCatalog.js';
import type { CardSearchResult, TcgCardProvider } from './types.js';

const pokemonProvider = new PokemonProvider();
const onePieceProvider = new OnePieceProvider();
const yugiohProvider = new YugiohProvider();
const magicProvider = new MagicProvider();
const lorcanaProvider = new LorcanaProvider();
const digimonProvider = new DigimonProvider();

const specificProviders: Record<string, TcgCardProvider> = {
  pokemon: pokemonProvider,
  onepiece: onePieceProvider,
  yugioh: yugiohProvider,
  magic: magicProvider,
  lorcana: lorcanaProvider,
  digimon: digimonProvider,
  gundam: new GenericMypProvider('gundam'),
  dbsfusion: new GenericMypProvider('dbsfusion'),
  dbsmasters: new GenericMypProvider('dbsmasters'),
};

const genericProviders = new Map<string, TcgCardProvider>();

export function getTcgProvider(gameId: string): TcgCardProvider {
  const normalized = gameId ? gameId.toLowerCase().trim() : 'pokemon';
  if (specificProviders[normalized]) {
    return specificProviders[normalized];
  }
  if ((GAME_IDS as readonly string[]).includes(normalized)) {
    if (!genericProviders.has(normalized)) {
      genericProviders.set(normalized, new GenericMypProvider(normalized));
    }
    return genericProviders.get(normalized)!;
  }
  return pokemonProvider;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;
const queryCache = new Map<string, { at: number; value: CardSearchResult[] }>();

export async function searchTcgCards(gameId: string, q: string): Promise<CardSearchResult[]> {
  const provider = getTcgProvider(gameId);
  const cacheKey = `${provider.gameId}:${q.trim().toLowerCase()}`;
  const hit = queryCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return hit.value;
  }

  const results = await provider.searchCards(q);

  if (queryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey) queryCache.delete(oldestKey);
  }
  queryCache.set(cacheKey, { at: Date.now(), value: results });
  return results;
}

export async function resolveTcgCardById(id: string, gameHint?: string): Promise<CardSearchResult | null> {
  if (gameHint) {
    const provider = getTcgProvider(gameHint);
    if (provider.resolveCardById) {
      const res = await provider.resolveCardById(id);
      if (res) return res;
    }
  }

  if (id.startsWith('tcg:')) {
    const local = resolveLocalCatalogCardById(id, gameHint);
    if (local) return local;
    return pokemonProvider.resolveCardById ? pokemonProvider.resolveCardById(id) : null;
  }
  if (id.startsWith('myp:')) {
    const parts = id.slice('myp:'.length).split('__');
    if (parts.length >= 3) {
      const game = parts[0];
      const provider = getTcgProvider(game);
      if (provider.resolveCardById) return provider.resolveCardById(id);
    }
    return pokemonProvider.resolveCardById(id);
  }
  if (id.startsWith('ygopd:')) return yugiohProvider.resolveCardById?.(id) ?? null;
  if (id.startsWith('scry:')) return magicProvider.resolveCardById?.(id) ?? null;
  if (id.startsWith('lorcana:')) return lorcanaProvider.resolveCardById?.(id) ?? null;
  if (id.startsWith('digi:')) return digimonProvider.resolveCardById?.(id) ?? null;

  return pokemonProvider.resolveCardById(id);
}

