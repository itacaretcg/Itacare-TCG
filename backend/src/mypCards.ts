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

export async function mypApiGet(path: string): Promise<{ cards?: MypCard[] } | null> {
  if (!process.env.MYP_API_TOKEN) return null;
  try {
    await throttle();
    const res = await fetch(`${MYP_API_BASE}${path}`, {
      headers: { 'X-Api-Token': process.env.MYP_API_TOKEN },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    return (await res.json()) as { cards?: MypCard[] };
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

function mapMypCard(c: MypCard, slug: string): CardSearchResult {
  const rawNum = c.card_code ? (c.card_code.split('_').pop() ?? '') : '';
  const min = parsePrice(c.min_price);
  const avg = parsePrice(c.avg_price);
  const marketPrice = (min !== null || avg !== null)
    ? { min: min ?? avg ?? 0, avg: avg ?? min ?? 0, currency: 'BRL' as const }
    : undefined;

  return {
    id: `myp:${slug}__${c.internal_code}`,
    name: c.name_en || c.name_pt || '',
    set: c.edition_en || c.edition_pt || '',
    number: rawNum,
    rarity: '',
    artist: '',
    imageUrl: c.img_en || c.img_pt || '',
    imageLarge: c.img_en || c.img_pt || '',
    sourceUrl: c.link || undefined,
    game: 'pokemon',
    marketPrice,
  };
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
  return (data?.cards ?? []).map((c) => mapMypCard(c, slug));
}

/** Busca genérica por jogo no catálogo do MYP Cards */
export async function searchMypByGame(gameSlug: string, name: string): Promise<CardSearchResult[]> {
  if (!name.trim() || !process.env.MYP_API_TOKEN) return [];
  const data = await mypApiGet(`/${gameSlug}/carta/${encodeURIComponent(name.trim())}`);
  return (data?.cards ?? []).map((c) => {
    const rawNum = c.card_code ? (c.card_code.split('_').pop() ?? '') : '';
    const min = parsePrice(c.min_price);
    const avg = parsePrice(c.avg_price);
    const marketPrice = (min !== null || avg !== null)
      ? { min: min ?? avg ?? 0, avg: avg ?? min ?? 0, currency: 'BRL' as const }
      : undefined;

    return {
      id: `myp:${gameSlug}__${encodeURIComponent(name.trim())}__${c.internal_code}`,
      name: c.name_en || c.name_pt || name,
      set: c.edition_en || c.edition_pt || '',
      number: rawNum,
      rarity: '',
      artist: '',
      imageUrl: c.img_en || c.img_pt || '',
      imageLarge: c.img_en || c.img_pt || '',
      sourceUrl: c.link || undefined,
      game: gameSlug,
      marketPrice,
    };
  });
}

/** Resolve 1 carta específica do MYP pelo id (`myp:<slug>__<internal_code>` ou `myp:<game>__<query>__<internal_code>`) */
export async function resolveMypById(id: string): Promise<CardSearchResult | null> {
  if (!process.env.MYP_API_TOKEN || !id.startsWith('myp:')) return null;
  const raw = id.slice('myp:'.length);
  const parts = raw.split('__');
  
  if (parts.length >= 3) {
    const [gameSlug, rawQuery, internalCode] = parts;
    const query = decodeURIComponent(rawQuery);
    const data = await mypApiGet(`/${gameSlug}/carta/${encodeURIComponent(query)}`);
    const hit = (data?.cards ?? []).find((c) => String(c.internal_code) === internalCode);
    if (!hit) return null;
    const rawNum = hit.card_code ? (hit.card_code.split('_').pop() ?? '') : '';
    const min = parsePrice(hit.min_price);
    const avg = parsePrice(hit.avg_price);
    const marketPrice = (min !== null || avg !== null)
      ? { min: min ?? avg ?? 0, avg: avg ?? min ?? 0, currency: 'BRL' as const }
      : undefined;
    return {
      id,
      name: hit.name_en || hit.name_pt || query,
      set: hit.edition_en || hit.edition_pt || '',
      number: rawNum,
      rarity: '',
      artist: '',
      imageUrl: hit.img_en || hit.img_pt || '',
      imageLarge: hit.img_en || hit.img_pt || '',
      sourceUrl: hit.link || undefined,
      game: gameSlug,
      marketPrice,
    };
  }

  // Formato legacy pokemon (slug__code)
  const sep = raw.lastIndexOf('__');
  if (sep === -1) return null;
  const slug = raw.slice(0, sep);
  const internalCode = raw.slice(sep + 2);
  const data = await mypApiGet(`/pokemon/carta/${encodeURIComponent(slug)}`);
  const hit = (data?.cards ?? []).find((c) => String(c.internal_code) === internalCode);
  return hit ? mapMypCard(hit, slug) : null;
}
