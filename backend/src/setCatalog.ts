import { mypApiGet } from './mypCards.js';

export type PokemonEditionSummary = {
  id: string;
  name: string;
  namePt: string | null;
  nameEn: string | null;
  code: string;
  totalCards: number | null;
  releaseDate?: string | null;
  editionId: number;
  setRef: string;
};

export type EditionPriceEstimate = {
  editionId: number;
  editionCode: string;
  name: string;
  currency: string;
  week: string;
  totalCards: number;
  setValue: number;
  changeWeekPct?: number;
};

type MypEditionsResponse = {
  total: number;
  editions: Array<{
    edition_id: number;
    id_marca: number;
    edition_code: string;
    edition_pt: string | null;
    edition_en: string | null;
    slug_pt: string | null;
    slug_en: string | null;
    release_date: string | null;
    total_cards: number | null;
    link: string | null;
  }>;
};

type MypPriceResponse = {
  edition_id: number;
  id_marca: number;
  edition_code: string;
  edition_pt: string | null;
  edition_en: string | null;
  currency: string;
  week: string;
  total_cards: number;
  set_value: number;
  change_week_pct?: number;
};

// Cache de edições em memória por 1 hora
let cachedEditions: PokemonEditionSummary[] | null = null;
let editionsCacheExpiresAt = 0;

// Cache de cotação de cada edição em memória por 30 minutos
const priceCache = new Map<number, { data: EditionPriceEstimate; expiresAt: number }>();

// Fallback de sets populares caso a API externa esteja indisponível
const FALLBACK_SETS: PokemonEditionSummary[] = [
  {
    id: 'myp:2560',
    name: 'ME: 30th Celebration',
    namePt: null,
    nameEn: 'ME: 30th Celebration',
    code: '30C',
    totalCards: 161,
    releaseDate: '2026-09-16',
    editionId: 2560,
    setRef: 'myp:2560',
  },
  {
    id: 'myp:2980',
    name: 'ME: 30th Celebration Classic Collection',
    namePt: null,
    nameEn: 'ME: 30th Celebration Classic Collection',
    code: '30CC',
    totalCards: 30,
    releaseDate: '2026-09-16',
    editionId: 2980,
    setRef: 'myp:2980',
  },
  {
    id: 'myp:1447',
    name: 'Escarlate e Violeta: 151',
    namePt: 'Escarlate e Violeta: 151',
    nameEn: 'Scarlet & Violet: 151',
    code: 'MEW',
    totalCards: 207,
    releaseDate: '2023-09-22',
    editionId: 1447,
    setRef: 'myp:1447',
  },
  {
    id: 'myp:1238',
    name: 'Zenite Régio',
    namePt: 'Zenite Régio',
    nameEn: 'Crown Zenith',
    code: 'CRZ',
    totalCards: 230,
    releaseDate: '2023-01-20',
    editionId: 1238,
    setRef: 'myp:1238',
  },
];

async function loadPokemonEditions(): Promise<PokemonEditionSummary[]> {
  const now = Date.now();
  if (cachedEditions && now < editionsCacheExpiresAt) {
    return cachedEditions;
  }

  try {
    const res = await mypApiGet('/pokemon/edicoes') as MypEditionsResponse | null;
    if (res?.editions && Array.isArray(res.editions)) {
      cachedEditions = res.editions.map((ed) => {
        const displayName = ed.edition_pt || ed.edition_en || ed.edition_code;
        return {
          id: `myp:${ed.edition_id}`,
          name: displayName,
          namePt: ed.edition_pt,
          nameEn: ed.edition_en,
          code: ed.edition_code,
          totalCards: ed.total_cards,
          releaseDate: ed.release_date,
          editionId: ed.edition_id,
          setRef: `myp:${ed.edition_id}`,
        };
      });
      // Ordena por data de lançamento decrescente
      cachedEditions.sort((a, b) => {
        if (!a.releaseDate) return 1;
        if (!b.releaseDate) return -1;
        return b.releaseDate.localeCompare(a.releaseDate);
      });
      editionsCacheExpiresAt = now + 60 * 60 * 1000; // 1 hora
      return cachedEditions;
    }
  } catch (err) {
    console.warn('[setCatalog] Erro ao carregar edições de Pokemon:', err);
  }

  return cachedEditions || FALLBACK_SETS;
}

/**
 * Busca coleções/edições por termo ou retorna os mais recentes.
 */
export async function searchSets(q?: string): Promise<PokemonEditionSummary[]> {
  const all = await loadPokemonEditions();
  const term = q?.trim().toLowerCase();
  if (!term) {
    return all.slice(0, 50);
  }

  return all.filter((s) => {
    return (
      s.name.toLowerCase().includes(term) ||
      (s.namePt && s.namePt.toLowerCase().includes(term)) ||
      (s.nameEn && s.nameEn.toLowerCase().includes(term)) ||
      (s.code && s.code.toLowerCase().includes(term))
    );
  }).slice(0, 50);
}

/**
 * Obtém a cotação estimada de mercado do set fechado/completo via MYP Cards.
 */
export async function getSetMarketEstimate(editionId: number): Promise<EditionPriceEstimate | null> {
  const now = Date.now();
  const cached = priceCache.get(editionId);
  if (cached && now < cached.expiresAt) {
    return cached.data;
  }

  try {
    const res = await mypApiGet(`/pokemon/edicoes/${editionId}/precos`) as MypPriceResponse | null;
    if (res && typeof res.set_value === 'number') {
      const data: EditionPriceEstimate = {
        editionId: res.edition_id,
        editionCode: res.edition_code,
        name: res.edition_pt || res.edition_en || res.edition_code,
        currency: res.currency || 'BRL',
        week: res.week,
        totalCards: res.total_cards,
        setValue: res.set_value,
        changeWeekPct: res.change_week_pct,
      };
      priceCache.set(editionId, { data, expiresAt: now + 30 * 60 * 1000 }); // 30 min
      return data;
    }
  } catch (err) {
    console.warn(`[setCatalog] Erro ao obter cotação da edição ${editionId}:`, err);
  }

  return null;
}

