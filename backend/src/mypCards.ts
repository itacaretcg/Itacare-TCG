import type { CardSearchResult } from './cardSearch.js';

const MYP_API_BASE = 'https://mypcards.com/api/v1';

// Limite oficial documentado: 60 req/min por chave (https://mypcards.github.io/mypcards-api).
// Fica um pouco abaixo (50/min) pra sobrar folga quando várias buscas chegam juntas, e
// ENFILEIRA localmente em vez de estourar e tomar 429 do lado deles.
const RATE_LIMIT = 50;
const WINDOW_MS = 60_000;
const callTimestamps: number[] = [];

async function throttle(): Promise<void> {
  const now = Date.now();
  while (callTimestamps.length && now - callTimestamps[0]! > WINDOW_MS) callTimestamps.shift();
  if (callTimestamps.length >= RATE_LIMIT) {
    const waitMs = WINDOW_MS - (now - callTimestamps[0]!) + 50;
    await new Promise((r) => setTimeout(r, Math.max(waitMs, 0)));
    return throttle();
  }
  callTimestamps.push(now);
}

export type MypCard = {
  internal_code: number;
  card_code: string;
  name_pt: string | null;
  name_en: string | null;
  edition_pt: string | null;
  edition_en: string | null;
  img_pt: string | null;
  img_en: string | null;
  link: string | null;
  min_price?: string | number | null;
  avg_price?: string | number | null;
};

export async function mypApiGet(path: string): Promise<any> {
  if (!process.env.MYP_API_TOKEN) return null;
  try {
    await throttle();
    const res = await fetch(`${MYP_API_BASE}${path}`, {
      headers: {
        'X-Api-Token': process.env.MYP_API_TOKEN,
        'User-Agent': 'ItacareTCG/1.0',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function parsePrice(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? num : null;
}

/** Nome da carta -> slug que a API do MYP aceita em /pokemon/carta/{slug}: tira prefixo de
 * variante (Mega/Dark/Shadow) e sufixo de forma (ex/GX/V/VMAX/VSTAR...), fica só com a
 * primeira palavra — o endpoint deles busca por UM Pokémon, não pelo nome completo da carta.
 * Mesmo recorte que o poke-folio (nosso app irmão) já usa pra bater com essa mesma API. */
function toSlug(name: string): string {
  const noPrefix = name.replace(/^(?:mega|dark|light|shadow)\s+/i, '').trim();
  const noSuffix = noPrefix.replace(/\s+(ex|gx|v|vmax|vstar|prime|break|gl)\s*$/i, '').trim();
  return (noSuffix.split(' ')[0] ?? noSuffix).toLowerCase();
}

export function mapMypCard(c: MypCard, slug: string): CardSearchResult {
  const rawNum = c.card_code ? (c.card_code.split('_').pop() ?? '') : '';
  const min = parsePrice(c.min_price);
  const avg = parsePrice(c.avg_price);
  const marketPrice = (min !== null || avg !== null)
    ? { min: min ?? avg ?? 0, avg: avg ?? min ?? 0, currency: 'BRL' as const }
    : undefined;

  return {
    id: `myp:${slug}__${c.internal_code}`,
    name: c.name_pt || c.name_en || '',
    set: c.edition_pt || c.edition_en || '',
    number: rawNum,
    rarity: '',
    artist: '',
    imageUrl: c.img_pt || c.img_en || '',
    imageLarge: c.img_pt || c.img_en || '',
    sourceUrl: c.link || undefined,
    game: 'pokemon',
    marketPrice,
  };
}

export function mapMypCardFromProduct(c: MypCard, gameSlug: string, query: string): CardSearchResult {
  const rawNum = c.card_code ? (c.card_code.split('_').pop() ?? '') : '';
  const min = parsePrice(c.min_price);
  const avg = parsePrice(c.avg_price);
  const marketPrice = (min !== null || avg !== null)
    ? { min: min ?? avg ?? 0, avg: avg ?? min ?? 0, currency: 'BRL' as const }
    : undefined;

  return {
    id: `myp:${gameSlug}__${encodeURIComponent(query.trim())}__${c.internal_code}`,
    name: c.name_pt || c.name_en || query,
    set: c.edition_pt || c.edition_en || '',
    number: rawNum,
    rarity: '',
    artist: '',
    imageUrl: c.img_pt || c.img_en || '',
    imageLarge: c.img_pt || c.img_en || '',
    sourceUrl: c.link || undefined,
    game: gameSlug,
    marketPrice,
  };
}

const GAME_CODE_PREFIXES: Record<string, string> = {
  dbsfusion: 'dbsf',
  dbsmasters: 'dbsm',
  onepiece: 'one',
  gundam: 'gundam',
  digimon: 'digimon',
  lorcana: 'lorcana',
  yugioh: 'yugioh',
  pokemon: 'pokemon',
};

/** Busca carta pelo código do jogo no MYP usando o endpoint /{jogo}/precos/{base64(codigo)} */
export async function findMypCardByCode(gameSlug: string, query: string): Promise<MypCard | null> {
  const trimmed = query.trim();
  const codeMatch = trimmed.match(/([a-zA-Z]{1,6}\d{0,3})[-_ ]+(\d{1,4}[a-zA-Z0-9]*)/i);
  if (!codeMatch) return null;

  const setPart = codeMatch[1]!.toLowerCase();
  const numPart = codeMatch[2]!.toLowerCase();
  const fullCode = `${setPart}-${numPart}`;
  const prefix = GAME_CODE_PREFIXES[gameSlug] || gameSlug;

  const candidates = [
    `${prefix}_${setPart}_${fullCode}`,
    `${prefix}_${fullCode}`,
    `${prefix}_${setPart}_${numPart}`,
    fullCode,
  ];

  for (const c of candidates) {
    const b64 = Buffer.from(c).toString('base64');
    const hit = await mypApiGet(`/${gameSlug}/precos/${encodeURIComponent(b64)}`);
    if (hit && hit.internal_code) return hit as MypCard;
  }
  return null;
}

/** Catálogo oficial do MYP Cards (mercado BR) via API autenticada — 4ª fonte de busca, além
 * de PokemonTCG/Tcgdex/catálogo local JP, pra cobrir sets muito recentes (ex: "SV: White
 * Flare", 2025) que as outras ainda não indexaram. A API deles só busca por nome de Pokémon
 * (slug), não por número isolado — sem nome na busca, não tem o que mandar pra eles. Sem
 * MYP_API_TOKEN configurado, nem tenta (retorna vazio na hora, sem custo de rede).
 * Dados: MYP Cards (mypcards.com) — atribuição obrigatória pelos termos de uso deles sempre
 * que esses dados aparecem na UI (ver sourceUrl em CardSearchResult). */
export async function fromMyp(q: string): Promise<CardSearchResult[]> {
  if (!q.trim() || !process.env.MYP_API_TOKEN) return [];
  const slug = toSlug(q);
  if (!slug) return [];
  const data = await mypApiGet(`/pokemon/carta/${encodeURIComponent(slug)}`);
  return ((data?.cards ?? []) as MypCard[]).map((c) => mapMypCard(c, slug));
}

/** Busca genérica por jogo no catálogo do MYP Cards com suporte a busca por código (ex: FB04-129, OP01-024) e por nome */
export async function searchMypByGame(gameSlug: string, name: string): Promise<CardSearchResult[]> {
  const trimmed = name.trim();
  if (!trimmed || !process.env.MYP_API_TOKEN) return [];

  // 1. Tenta buscar por código da carta (ex: FB04-129, OP01-024, ST01-001)
  const codeHit = await findMypCardByCode(gameSlug, trimmed);
  const codeResult = codeHit ? mapMypCardFromProduct(codeHit, gameSlug, trimmed) : null;

  // 2. Busca por nome no catálogo (/carta/{nome})
  const nameOnly = trimmed.replace(/([a-zA-Z]{1,6}\d{0,3})[-_ ]+(\d{1,4}[a-zA-Z0-9]*)/gi, '').trim() || trimmed;
  const data = await mypApiGet(`/${gameSlug}/carta/${encodeURIComponent(nameOnly)}`);
  const nameHits = ((data?.cards ?? []) as MypCard[]).map((c) => mapMypCardFromProduct(c, gameSlug, nameOnly));

  if (codeResult) {
    const others = nameHits.filter((h) => h.id !== codeResult.id && h.number.toLowerCase() !== codeResult.number.toLowerCase());
    return [codeResult, ...others];
  }

  return nameHits;
}

/** Resolve 1 carta específica do MYP pelo id (`myp:<slug>__<internal_code>` ou `myp:<game>__<query>__<internal_code>`) */
export async function resolveMypById(id: string): Promise<CardSearchResult | null> {
  if (!process.env.MYP_API_TOKEN || !id.startsWith('myp:')) return null;
  const raw = id.slice('myp:'.length);
  const parts = raw.split('__');

  if (parts.length >= 3) {
    const [gameSlug, rawQuery, internalCode] = parts;
    const query = decodeURIComponent(rawQuery!);
    // 1. Tenta resolver direto pelo endpoint /produto/{internal_code}
    const directProd = await mypApiGet(`/produto/${internalCode}`);
    if (directProd && directProd.internal_code) {
      return mapMypCardFromProduct(directProd as MypCard, gameSlug!, query);
    }

    // 2. Fallback para busca por /carta/{query}
    const data = await mypApiGet(`/${gameSlug}/carta/${encodeURIComponent(query)}`);
    const hit = ((data?.cards ?? []) as MypCard[]).find((c) => String(c.internal_code) === internalCode);
    if (hit) {
      return mapMypCardFromProduct(hit, gameSlug!, query);
    }
    return null;
  }

  // Formato legacy pokemon (slug__code)
  const sep = raw.lastIndexOf('__');
  if (sep === -1) return null;
  const slug = raw.slice(0, sep);
  const internalCode = raw.slice(sep + 2);
  const directProd = await mypApiGet(`/produto/${internalCode}`);
  if (directProd && directProd.internal_code) {
    return mapMypCard(directProd as MypCard, slug);
  }
  const data = await mypApiGet(`/pokemon/carta/${encodeURIComponent(slug)}`);
  const hit = ((data?.cards ?? []) as MypCard[]).find((c) => String(c.internal_code) === internalCode);
  return hit ? mapMypCard(hit, slug) : null;
}
