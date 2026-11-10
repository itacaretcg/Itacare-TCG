import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CardSearchResult } from './types.js';
import { mapRarity } from '../cardSearch.js';

export interface LocalCatalogCard {
  id: string; // ex: "tcg:617086"
  name: string;
  set: string;
  setCode?: string;
  number: string;
  rarity: string;
  artist?: string;
  imageUrl: string;
  imageLarge: string;
  game: string;
  sourceUrl?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const loadedCatalogs = new Map<string, LocalCatalogCard[]>();
const idIndex = new Map<string, LocalCatalogCard>();

function findCatalogFile(game: string): string | null {
  const candidateDirs = [
    path.resolve(__dirname, './catalogs'),
    path.resolve(__dirname, '../catalogs'),
    path.resolve(__dirname, '../../src/catalogs'),
    path.resolve(process.cwd(), 'src/catalogs'),
    path.resolve(process.cwd(), 'dist/catalogs'),
    path.resolve(process.cwd(), 'catalogs'),
  ];
  for (const dir of candidateDirs) {
    const p = path.join(dir, `${game}Cards.json`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function loadCatalog(game: string): LocalCatalogCard[] {
  const normalizedGame = game.toLowerCase().trim();
  if (loadedCatalogs.has(normalizedGame)) {
    return loadedCatalogs.get(normalizedGame)!;
  }

  const filePath = findCatalogFile(normalizedGame);
  if (!filePath) {
    loadedCatalogs.set(normalizedGame, []);
    return [];
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const cards: LocalCatalogCard[] = JSON.parse(raw);
    for (const c of cards) {
      if (c.id && !idIndex.has(c.id)) {
        idIndex.set(c.id, c);
      }
    }
    loadedCatalogs.set(normalizedGame, cards);
    return cards;
  } catch (err) {
    console.warn(`[LocalCatalog] Falha ao carregar catálogo para ${game}:`, err);
    loadedCatalogs.set(normalizedGame, []);
    return [];
  }
}

// Sets não lançados ou com 100% das imagens indisponíveis/bloqueadas no CDN externo
const EXCLUDED_SETS = new Set([
  'The Dominance of God',
  'The Time of Battle Release Event Cards',
  'Impact Beyond Dimensions Release Event',
  'Three Glorious Fighters Release Event',
  'Fearsome Rivals Release Event',
  'Prismatic Clash Release Event',
  'Rise of the Unison Warrior (2nd Edition)',
  'Vermilion Bloodline (2nd Edition)',
  'Vermilion Bloodline Pre-Release Cards',
  'Vicious Rejuvenation Pre-Release Cards',
]);

export function getLocalCatalogSets(game: string): Array<{
  id: string;
  name: string;
  namePt: string | null;
  nameEn: string | null;
  code: string;
  totalCards: number;
  setRef: string;
  logoUrl?: string | null;
  game: string;
}> {
  const cards = loadCatalog(game);
  const map = new Map<string, {
    name: string;
    code: string;
    totalCards: number;
    logoUrl?: string;
  }>();

  for (const c of cards) {
    if (!c.set || EXCLUDED_SETS.has(c.set)) continue;
    const existing = map.get(c.set);
    if (existing) {
      existing.totalCards++;
      if (!existing.code && c.setCode) existing.code = c.setCode;
      if (!existing.logoUrl && c.imageUrl) existing.logoUrl = c.imageUrl;
    } else {
      map.set(c.set, {
        name: c.set,
        code: c.setCode || '',
        totalCards: 1,
        logoUrl: c.imageUrl,
      });
    }
  }

  return Array.from(map.values())
    .filter((s) => !EXCLUDED_SETS.has(s.name) && s.totalCards > 0)
    .map((s) => ({
      id: `${game}:${s.name}`,
      name: s.name,
      namePt: s.name,
      nameEn: s.name,
      code: s.code,
      totalCards: s.totalCards,
      setRef: `${game}:${s.name}`,
      logoUrl: s.logoUrl,
      game,
    }));
}

export function getCardsBySetFromCatalog(game: string, setName: string): CardSearchResult[] {
  const cards = loadCatalog(game);
  const cleanTarget = setName.trim().toLowerCase();
  const matched = cards.filter(
    (c) => (c.set && c.set.toLowerCase() === cleanTarget) || (c.setCode && c.setCode.toLowerCase() === cleanTarget),
  );
  return matched.map((card) => ({
    id: card.id,
    name: card.name,
    set: card.set,
    number: card.number,
    rarity: mapRarity(card.rarity || ''),
    artist: card.artist || '',
    imageUrl: card.imageUrl,
    imageLarge: card.imageLarge,
    sourceUrl: card.sourceUrl,
    game: card.game || game,
  }));
}

function normalizeCode(str: string): string {
  return str.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function searchLocalCatalog(game: string, query: string, limit = 50): CardSearchResult[] {
  const cards = loadCatalog(game);
  if (cards.length === 0) return [];

  const trimmed = query.trim();
  if (!trimmed) return [];

  // Remove prefixos como SP, SEC, AA, L se houver código em seguida (ex: "SP OP10-045" -> "OP10-045")
  const cleanedQuery = trimmed.replace(/^(?:sp|sec|l|aa|pr)\s+/i, '').trim();
  const queryLower = cleanedQuery.toLowerCase();
  const queryWords = queryLower.split(/\s+/).filter(Boolean);
  const queryCode = normalizeCode(cleanedQuery);

  const isCodeQuery = /^[a-zA-Z]{1,6}\d{0,3}[-_ ]*\d{1,4}/i.test(cleanedQuery);

  type Scored = { card: LocalCatalogCard; score: number };
  const scored: Scored[] = [];

  for (const c of cards) {
    const cardNumLower = (c.number || '').toLowerCase();
    const cardNumClean = normalizeCode(c.number || '');
    const cardNameLower = (c.name || '').toLowerCase();
    const cardSetLower = (c.set || '').toLowerCase();
    const haystack = `${cardNameLower} ${cardNumLower} ${cardSetLower}`;

    let score = 0;

    // 1. Casamento exato ou aproximado por número/código
    if (cardNumLower === queryLower || (queryCode && cardNumClean === queryCode)) {
      score += 120;
    } else if (isCodeQuery && (cardNumLower.includes(queryLower) || (queryCode && cardNumClean.includes(queryCode)))) {
      score += 90;
    } else if (cardNumLower && cardNumLower.startsWith(queryLower)) {
      score += 70;
    }

    // 2. Casamento exato por nome
    if (cardNameLower === queryLower) {
      score += 85;
    } else if (cardNameLower.startsWith(queryLower)) {
      score += 65;
    }

    // 3. Casamento por palavras-chave (ex: "goku 129", "son goku fb04", "cavendish parallel")
    if (queryWords.length > 0 && queryWords.every((w) => haystack.includes(w))) {
      score += 55 + queryWords.length * 5;
      if (cardNameLower.includes(queryWords[0]!)) {
        score += 15;
      }
    } else if (queryWords.some((w) => cardNameLower.includes(w))) {
      score += 25;
    }

    if (score > 0) {
      scored.push({ card: c, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(({ card }) => ({
    id: card.id,
    name: card.name,
    set: card.set,
    number: card.number,
    rarity: mapRarity(card.rarity || ''),
    artist: card.artist || '',
    imageUrl: card.imageUrl,
    imageLarge: card.imageLarge,
    sourceUrl: card.sourceUrl,
    game: card.game || game,
  }));
}

export function resolveLocalCatalogCardById(id: string, gameHint?: string): CardSearchResult | null {
  if (gameHint) {
    loadCatalog(gameHint);
  }
  let card = idIndex.get(id);
  if (!card) {
    // Carrega os jogos conhecidos se ainda não estavam em memória
    for (const g of ['onepiece', 'dbsfusion', 'dbsmasters', 'gundam']) {
      loadCatalog(g);
      card = idIndex.get(id);
      if (card) break;
    }
  }

  if (!card) return null;

  return {
    id: card.id,
    name: card.name,
    set: card.set,
    number: card.number,
    rarity: mapRarity(card.rarity || ''),
    artist: card.artist || '',
    imageUrl: card.imageUrl,
    imageLarge: card.imageLarge,
    sourceUrl: card.sourceUrl,
    game: card.game,
  };
}

