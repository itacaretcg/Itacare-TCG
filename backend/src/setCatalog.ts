import { mypApiGet } from './mypCards.js';
import { GAME_IDS } from './data.js';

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
  logoUrl?: string | null;
  symbolUrl?: string | null;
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

type PokeFolioSet = {
  id: string;
  name: string;
  series?: string;
  releaseDate?: string;
  total?: number;
  printedTotal?: number;
  logo: string | null;
  symbol: string | null;
};

let cachedPokeFolioSets: PokeFolioSet[] | null = null;
let pokeFolioCacheExpiresAt = 0;

async function getPokeFolioSets(): Promise<PokeFolioSet[]> {
  const now = Date.now();
  if (cachedPokeFolioSets && now < pokeFolioCacheExpiresAt) {
    return cachedPokeFolioSets;
  }
  try {
    const res = await fetch('https://api.poke-folio.xyz/api/public/sets', { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const data = (await res.json()) as PokeFolioSet[];
      if (Array.isArray(data) && data.length > 0) {
        cachedPokeFolioSets = data;
        pokeFolioCacheExpiresAt = now + 6 * 60 * 60 * 1000; // 6 horas
        return data;
      }
    }
  } catch (err) {
    console.warn('[setCatalog] Aviso: não foi possível carregar logos do Poké-folio:', (err as Error).message);
  }
  return cachedPokeFolioSets || [];
}

const KNOWN_CODE_LOGOS: Record<string, { logo: string; symbol?: string }> = {
  dlr: { logo: 'https://images.scrydex.com/pokemon/me6-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me6-symbol/symbol' },
  '30cc': { logo: 'https://images.scrydex.com/pokemon/me55-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me55-symbol/symbol' },
  '30c': { logo: 'https://images.scrydex.com/pokemon/me55-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me55-symbol/symbol' },
  pbl: { logo: 'https://images.scrydex.com/pokemon/me5-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me5-symbol/symbol' },
  cri: { logo: 'https://www.serebii.net/card/logo/chaosrising.png', symbol: 'https://www.serebii.net/card/logo/chaosrising.png' },
  por: { logo: 'https://images.scrydex.com/pokemon/me3-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me3-symbol/symbol' },
  asc: { logo: 'https://images.scrydex.com/pokemon/me2pt5-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me2pt5-symbol/symbol' },
  pfl: { logo: 'https://images.pokemontcg.io/me2/logo.png', symbol: 'https://images.pokemontcg.io/me2/symbol.png' },
  meg: { logo: 'https://images.pokemontcg.io/me1/logo.png', symbol: 'https://images.pokemontcg.io/me1/symbol.png' },
  blk: { logo: 'https://www.serebii.net/card/logo/blackbolt.png', symbol: 'https://www.serebii.net/card/logo/blackbolt.png' },
  wht: { logo: 'https://www.serebii.net/card/logo/whiteflare.png', symbol: 'https://www.serebii.net/card/logo/whiteflare.png' },
  dri: { logo: 'https://images.pokemontcg.io/sv10/logo.png', symbol: 'https://images.pokemontcg.io/sv10/symbol.png' },
  jtg: { logo: 'https://images.pokemontcg.io/sv9/logo.png', symbol: 'https://images.pokemontcg.io/sv9/symbol.png' },
  pre: { logo: 'https://images.pokemontcg.io/sv8pt5/logo.png', symbol: 'https://images.pokemontcg.io/sv8pt5/symbol.png' },
  ssp: { logo: 'https://images.pokemontcg.io/sv8/logo.png', symbol: 'https://images.pokemontcg.io/sv8/symbol.png' },
  scr: { logo: 'https://images.pokemontcg.io/sv7/logo.png', symbol: 'https://images.pokemontcg.io/sv7/symbol.png' },
  sfa: { logo: 'https://images.pokemontcg.io/sv6pt5/logo.png', symbol: 'https://images.pokemontcg.io/sv6pt5/symbol.png' },
  twm: { logo: 'https://images.pokemontcg.io/sv6/logo.png', symbol: 'https://images.pokemontcg.io/sv6/symbol.png' },
  tef: { logo: 'https://images.pokemontcg.io/sv5/logo.png', symbol: 'https://images.pokemontcg.io/sv5/symbol.png' },
  paf: { logo: 'https://images.pokemontcg.io/sv4pt5/logo.png', symbol: 'https://images.pokemontcg.io/sv4pt5/symbol.png' },
  par: { logo: 'https://images.pokemontcg.io/sv4/logo.png', symbol: 'https://images.pokemontcg.io/sv4/symbol.png' },
  mew: { logo: 'https://images.pokemontcg.io/sv3pt5/logo.png', symbol: 'https://images.pokemontcg.io/sv3pt5/symbol.png' },
  obf: { logo: 'https://images.pokemontcg.io/sv3/logo.png', symbol: 'https://images.pokemontcg.io/sv3/symbol.png' },
  pal: { logo: 'https://images.pokemontcg.io/sv2/logo.png', symbol: 'https://images.pokemontcg.io/sv2/symbol.png' },
  sv1: { logo: 'https://images.pokemontcg.io/sv1/logo.png', symbol: 'https://images.pokemontcg.io/sv1/symbol.png' },
  crz: { logo: 'https://images.pokemontcg.io/swsh12pt5/logo.png', symbol: 'https://images.pokemontcg.io/swsh12pt5/symbol.png' },
  sit: { logo: 'https://images.pokemontcg.io/swsh12/logo.png', symbol: 'https://images.pokemontcg.io/swsh12/symbol.png' },
  loa: { logo: 'https://images.pokemontcg.io/swsh11/logo.png', symbol: 'https://images.pokemontcg.io/swsh11/symbol.png' },
};

// Fallback de sets populares caso a API externa esteja indisponível
const FALLBACK_SETS: PokemonEditionSummary[] = [
  {
    id: 'myp:3087',
    name: 'Reinado Delta',
    namePt: 'Reinado Delta',
    nameEn: 'Delta Reign',
    code: 'DLR',
    totalCards: 141,
    releaseDate: '2026-11-06',
    editionId: 3087,
    setRef: 'myp:3087',
    logoUrl: 'https://images.scrydex.com/pokemon/me6-logo/logo',
    symbolUrl: 'https://images.scrydex.com/pokemon/me6-symbol/symbol',
  },
  {
    id: 'local:ME: 30th Celebration',
    name: 'ME: 30th Celebration',
    namePt: 'ME: 30th Celebration',
    nameEn: 'ME: 30th Celebration',
    code: '30C',
    totalCards: 191,
    releaseDate: '2026-09-16',
    editionId: 2560,
    setRef: 'local:ME: 30th Celebration',
    logoUrl: 'https://images.scrydex.com/pokemon/me55-logo/logo',
    symbolUrl: 'https://images.scrydex.com/pokemon/me55-symbol/symbol',
  },
  {
    id: 'myp:2559',
    name: 'Megaevolução: Escuridão Absoluta',
    namePt: 'Megaevolução: Escuridão Absoluta',
    nameEn: 'Pitch Black',
    code: 'PBL',
    totalCards: 120,
    releaseDate: '2026-07-17',
    editionId: 2559,
    setRef: 'myp:2559',
    logoUrl: 'https://images.scrydex.com/pokemon/me5-logo/logo',
    symbolUrl: 'https://images.scrydex.com/pokemon/me5-symbol/symbol',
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
    logoUrl: 'https://images.pokemontcg.io/sv3pt5/logo.png',
    symbolUrl: 'https://images.pokemontcg.io/sv3pt5/symbol.png',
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
    logoUrl: 'https://images.pokemontcg.io/swsh12pt5/logo.png',
    symbolUrl: 'https://images.pokemontcg.io/swsh12pt5/symbol.png',
  },
];

async function loadPokemonEditions(): Promise<PokemonEditionSummary[]> {
  const now = Date.now();
  if (cachedEditions && now < editionsCacheExpiresAt) {
    return cachedEditions;
  }

  try {
    const [res, pokeFolioSets] = await Promise.all([
      mypApiGet('/pokemon/edicoes') as Promise<MypEditionsResponse | null>,
      getPokeFolioSets(),
    ]);

    if (res?.editions && Array.isArray(res.editions)) {
      const clean = (s?: string | null) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

      cachedEditions = res.editions
        .filter((ed) => ed.edition_id !== 2980 && clean(ed.edition_code) !== '30cc')
        .map((ed) => {
          const is30th = ed.edition_id === 2560 || clean(ed.edition_code) === '30c' || (ed.edition_en || '').toLowerCase().includes('30th celebration');
          const displayName = is30th ? 'ME: 30th Celebration' : (ed.edition_pt || ed.edition_en || ed.edition_code);
          const code = clean(ed.edition_code);
          const pt = clean(ed.edition_pt);
          const en = clean(ed.edition_en);

          let logoUrl: string | null = null;
          let symbolUrl: string | null = null;

          // 1. Tabela de códigos conhecidos prioritários
          if (code && KNOWN_CODE_LOGOS[code]) {
            logoUrl = KNOWN_CODE_LOGOS[code].logo;
            symbolUrl = KNOWN_CODE_LOGOS[code].symbol ?? null;
          }

          // 2. Lookup no catálogo de sets do Poké-folio (pokemontcg.io / serebii / scrydex)
          if (!logoUrl && pokeFolioSets.length > 0) {
            const hit = pokeFolioSets.find((s) => {
              const sName = clean(s.name);
              const sId = clean(s.id);
              return (
                (code && (sId === code || sName === code)) ||
                (en && (sName === en || sName.includes(en) || en.includes(sName))) ||
                (pt && (sName === pt || sName.includes(pt) || pt.includes(sName)))
              );
            });
            if (hit) {
              logoUrl = hit.logo;
              symbolUrl = hit.symbol;
            }
          }

          return {
            id: is30th ? 'local:ME: 30th Celebration' : `myp:${ed.edition_id}`,
            name: displayName,
            namePt: is30th ? 'ME: 30th Celebration' : ed.edition_pt,
            nameEn: is30th ? 'ME: 30th Celebration' : ed.edition_en,
            code: ed.edition_code,
            totalCards: is30th ? 191 : ed.total_cards,
            releaseDate: ed.release_date,
            editionId: ed.edition_id,
            setRef: is30th ? 'local:ME: 30th Celebration' : `myp:${ed.edition_id}`,
            logoUrl,
            symbolUrl,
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

export type GameEditionSummary = {
  id: string;
  name: string;
  namePt: string | null;
  nameEn: string | null;
  code: string;
  totalCards: number | null;
  releaseDate?: string | null;
  editionId?: number;
  setRef: string;
  logoUrl?: string | null;
  symbolUrl?: string | null;
  game: string;
};

let cachedYgoSets: GameEditionSummary[] | null = null;
let ygoCacheExpiresAt = 0;

async function getYugiohSets(): Promise<GameEditionSummary[]> {
  const now = Date.now();
  if (cachedYgoSets && now < ygoCacheExpiresAt) return cachedYgoSets;
  try {
    const res = await fetch('https://db.ygoprodeck.com/api/v7/cardsets.php', { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const data = (await res.json()) as Array<{
        set_name: string;
        set_code: string;
        num_of_cards: number;
        tcg_date?: string;
        set_image?: string;
      }>;
      cachedYgoSets = data.map((s) => ({
        id: `yugioh:${s.set_name}`,
        name: s.set_name,
        namePt: s.set_name,
        nameEn: s.set_name,
        code: s.set_code || '',
        totalCards: s.num_of_cards || null,
        releaseDate: s.tcg_date || null,
        setRef: `yugioh:${s.set_name}`,
        logoUrl: s.set_image || null,
        game: 'yugioh',
      }));
      ygoCacheExpiresAt = now + 4 * 60 * 60 * 1000;
      return cachedYgoSets;
    }
  } catch (err) {
    console.warn('[setCatalog] Erro ao carregar sets de Yu-Gi-Oh:', err);
  }
  return cachedYgoSets || [];
}

let cachedMtgSets: GameEditionSummary[] | null = null;
let mtgCacheExpiresAt = 0;

async function getMagicSets(): Promise<GameEditionSummary[]> {
  const now = Date.now();
  if (cachedMtgSets && now < mtgCacheExpiresAt) return cachedMtgSets;
  try {
    const res = await fetch('https://api.scryfall.com/sets', {
      headers: { 'User-Agent': 'ItacareTCG/1.0 (https://itacaretcg.com.br)' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const json = await res.json();
      const data = (json?.data ?? []) as Array<{
        name: string;
        code: string;
        card_count: number;
        released_at?: string;
        icon_svg_uri?: string;
      }>;
      cachedMtgSets = data.map((s) => ({
        id: `magic:${s.code}`,
        name: s.name,
        namePt: s.name,
        nameEn: s.name,
        code: s.code.toUpperCase(),
        totalCards: s.card_count || null,
        releaseDate: s.released_at || null,
        setRef: `magic:${s.code}`,
        symbolUrl: s.icon_svg_uri || null,
        game: 'magic',
      }));
      mtgCacheExpiresAt = now + 4 * 60 * 60 * 1000;
      return cachedMtgSets;
    }
  } catch (err) {
    console.warn('[setCatalog] Erro ao carregar sets de Magic:', err);
  }
  return cachedMtgSets || [];
}

export async function getSetsForGame(game = 'pokemon', q = ''): Promise<GameEditionSummary[]> {
  const normGame = (game || 'pokemon').toLowerCase().trim();
  const term = q.trim().toLowerCase();

  // Se o jogo for desconhecido/inválido, não tenta buscar nem retorna nada
  if (normGame !== 'pokemon' && !(GAME_IDS as readonly string[]).includes(normGame)) {
    return [];
  }

  if (['onepiece', 'dbsfusion', 'dbsmasters', 'gundam'].includes(normGame)) {
    const { getLocalCatalogSets } = await import('./tcg/localCatalog.js');
    const sets = getLocalCatalogSets(normGame);
    if (!term) return sets.slice(0, 50);
    return sets.filter((s) => s.name.toLowerCase().includes(term) || (s.code && s.code.toLowerCase().includes(term))).slice(0, 50);
  }

  if (normGame === 'lorcana') {
    const { getLorcanaAllCards } = await import('./tcg/providers/lorcanaProvider.js');
    const all = await getLorcanaAllCards();
    const map = new Map<string, { name: string; totalCards: number; logoUrl?: string }>();
    for (const c of all) {
      if (!c.Set_Name) continue;
      const ex = map.get(c.Set_Name);
      if (ex) {
        ex.totalCards++;
        if (!ex.logoUrl && c.Image) ex.logoUrl = c.Image;
      } else {
        map.set(c.Set_Name, { name: c.Set_Name, totalCards: 1, logoUrl: c.Image });
      }
    }
    const sets: GameEditionSummary[] = Array.from(map.values()).map((s) => ({
      id: `lorcana:${s.name}`,
      name: s.name,
      namePt: s.name,
      nameEn: s.name,
      code: '',
      totalCards: s.totalCards,
      setRef: `lorcana:${s.name}`,
      logoUrl: s.logoUrl,
      game: 'lorcana',
    }));
    if (!term) return sets.slice(0, 50);
    return sets.filter((s) => s.name.toLowerCase().includes(term)).slice(0, 50);
  }

  if (normGame === 'yugioh') {
    const sets = await getYugiohSets();
    if (!term) return sets.slice(0, 50);
    return sets.filter((s) => s.name.toLowerCase().includes(term) || (s.code && s.code.toLowerCase().includes(term))).slice(0, 50);
  }

  if (normGame === 'magic') {
    const sets = await getMagicSets();
    if (!term) return sets.slice(0, 50);
    return sets.filter((s) => s.name.toLowerCase().includes(term) || (s.code && s.code.toLowerCase().includes(term))).slice(0, 50);
  }

  // Outros TCGs suportados via MYP Cards (Digimon, Flesh and Blood, Vanguard, Union Arena, Weiss Schwarz, Battle Scenes, etc.)
  if (normGame !== 'pokemon') {
    const cacheHit = otherGamesEditionsCache.get(normGame);
    let sets = cacheHit && Date.now() - cacheHit.at < 3600_000 ? cacheHit.items : null;

    if (!sets) {
      try {
        const res = (await mypApiGet(`/${normGame}/edicoes`)) as {
          editions?: Array<{
            edition_id: number;
            edition_code?: string;
            edition_pt?: string | null;
            edition_en?: string | null;
            release_date?: string | null;
            total_cards?: number | null;
          }>;
        } | null;

        if (res?.editions && Array.isArray(res.editions)) {
          sets = res.editions.map((ed) => {
            const name = ed.edition_pt || ed.edition_en || ed.edition_code || 'Coleção';
            return {
              id: `myp:${ed.edition_id}`,
              name,
              namePt: ed.edition_pt || null,
              nameEn: ed.edition_en || null,
              code: ed.edition_code || '',
              totalCards: ed.total_cards || null,
              releaseDate: ed.release_date || null,
              editionId: ed.edition_id,
              setRef: `myp:${normGame}:${ed.edition_id}:${encodeURIComponent(name)}`,
              game: normGame,
            };
          });
          otherGamesEditionsCache.set(normGame, { at: Date.now(), items: sets });
        }
      } catch (err) {
        console.warn(`[setCatalog] Falha ao carregar edições de ${normGame} via MYP:`, err);
      }
    }

    if (sets && sets.length > 0) {
      if (!term) return sets.slice(0, 50);
      return sets.filter((s) => s.name.toLowerCase().includes(term) || (s.code && s.code.toLowerCase().includes(term))).slice(0, 50);
    }

    return [];
  }

  // Pokémon (apenas quando normGame === 'pokemon')
  const pkmnSets = await searchSets(term);
  return pkmnSets.map((s) => ({
    ...s,
    game: 'pokemon',
  }));
}

const otherGamesEditionsCache = new Map<string, { at: number; items: GameEditionSummary[] }>();


