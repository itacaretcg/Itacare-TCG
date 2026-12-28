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
  week?: string;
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
  '30thc': { logo: 'https://images.scrydex.com/pokemon/me55-logo/logo', symbol: 'https://images.scrydex.com/pokemon/me55-symbol/symbol' },
  csv95c: { logo: 'https://www.serebii.net/card/logo/terastalfestivalex.png', symbol: 'https://images.pokemontcg.io/sv8pt5/symbol.png' },
  sv9: { logo: 'https://www.serebii.net/card/logo/battlepartners.png', symbol: 'https://images.pokemontcg.io/sv9/symbol.png' },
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

/** Mapeamento direto e canônico de códigos MYP para set IDs com cartas confirmadas */
export const POKEMON_CODE_TO_SET_ID: Record<string, string> = {
  '30c': 'local:ME: 30th Celebration',
  '30thc': 'local:30th Celebration (CN)',
  csv95c: 'local:Terastal Gathering (CN)',
  sv9: 'local:Battle Partners (JP)',
  sv9_jp: 'local:Battle Partners (JP)',
  pbl: 'me5',
  cri: 'me4',
  por: 'me3',
  asc: 'me2pt5',
  pfl: 'me2',
  meg: 'me1',
  blk: 'zsv10pt5',
  wht: 'rsv10pt5',
  dri: 'sv10',
  jtg: 'sv9',
  pre: 'sv8pt5',
  mc24: 'mcd24',
  ssp: 'sv8',
  mep: 'mep',
  scr: 'sv7',
  sfa: 'sv6pt5',
  twm: 'sv6',
  tef: 'sv5',
  paf: 'sv4pt5',
  par: 'sv4',
  mew: 'sv3pt5',
  mc23: 'mcd23',
  obf: 'sv3',
  pal: 'sv2',
  sv2: 'sv2',
  sv1: 'sv1',
  crz: 'swsh12pt5',
  sit: 'swsh12',
  lor: 'swsh11',
  loa: 'swsh11',
  pgo: 'pgo',
  asr: 'swsh10',
  brs: 'swsh9',
  fst: 'swsh8',
  ccc: 'cel25c',
  clb: 'cel25',
  evs: 'swsh7',
  cre: 'swsh6',
  bst: 'swsh5',
  shf: 'swsh45',
  viv: 'swsh4',
  cpa: 'swsh35',
  daa: 'swsh3',
  rcl: 'swsh2',
  ssh: 'swsh1',
  cec: 'sm12',
  hif: 'sm115',
  unm: 'sm11',
  unb: 'sm10',
  det: 'det1',
  teu: 'sm9',
  lot: 'sm8',
  drm: 'sm75',
  ces: 'sm7',
  fli: 'sm6',
  upr: 'sm5',
  cin: 'sm4',
  slg: 'sm35',
  bus: 'sm3',
  gri: 'sm2',
  sum: 'sm1',
  evo: 'xy12',
  sts: 'xy11',
  fco: 'xy10',
  gen: 'g1',
  bpt: 'xy9',
  bkt: 'xy8',
  aor: 'xy7',
  ros: 'xy6',
  dcr: 'dc1',
  prc: 'xy5',
  phf: 'xy4',
  ffi: 'xy3',
  flf: 'xy2',
  xy: 'xy1',
  ltr: 'bw11',
  plb: 'bw10',
  plf: 'bw9',
  pls: 'bw8',
  bcr: 'bw7',
  drx: 'bw6',
  dex: 'bw5',
  nxd: 'bw4',
  nvi: 'bw3',
  epo: 'bw2',
  bwp: 'bwp',
  bw: 'bw1',
  cl: 'col1',
  tm: 'hgss4',
  ud: 'hgss3',
  ul: 'hgss2',
  hs: 'hgss1',
  ar: 'pl4',
  sv: 'pl3',
  rr: 'pl2',
  pl: 'pl1',
  sf: 'dp7',
  la: 'dp6',
  md: 'dp5',
  ge: 'dp4',
  sw: 'dp3',
  mt: 'dp2',
  dp: 'dp1',
  base: 'base1',
  jungle: 'base2',
  fossil: 'base3',
  base2: 'base4',
  tr: 'base5',
  gym1: 'gym1',
  gym2: 'gym2',
  neo1: 'neo1',
  neo2: 'neo2',
  neo3: 'neo3',
  neo4: 'neo4',
};

// Fallback de sets populares caso a API externa esteja indisponível (apenas sets com cartas confirmadas)
const FALLBACK_SETS: PokemonEditionSummary[] = [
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
    id: 'local:30th Celebration (CN)',
    name: '30th Celebration (CN)',
    namePt: '30th Celebration (CN)',
    nameEn: '30th Celebration (CN)',
    code: '30THC',
    totalCards: 174,
    releaseDate: '2026-09-16',
    editionId: 3123,
    setRef: 'local:30th Celebration (CN)',
    logoUrl: 'https://images.scrydex.com/pokemon/me55-logo/logo',
    symbolUrl: 'https://images.scrydex.com/pokemon/me55-symbol/symbol',
  },
  {
    id: 'local:Terastal Gathering (CN)',
    name: 'Terastal Gathering (CN)',
    namePt: 'Terastal Gathering (CN)',
    nameEn: 'Terastal Gathering (CN)',
    code: 'CSV95C',
    totalCards: 259,
    releaseDate: '2026-07-17',
    editionId: 3053,
    setRef: 'local:Terastal Gathering (CN)',
    logoUrl: 'https://www.serebii.net/card/logo/terastalfestivalex.png',
    symbolUrl: 'https://images.pokemontcg.io/sv8pt5/symbol.png',
  },
  {
    id: 'ptcg:sv3pt5',
    name: 'Escarlate e Violeta: 151',
    namePt: 'Escarlate e Violeta: 151',
    nameEn: 'Scarlet & Violet: 151',
    code: 'MEW',
    totalCards: 208,
    releaseDate: '2023-09-22',
    editionId: 1447,
    setRef: 'ptcg:sv3pt5',
    logoUrl: 'https://images.pokemontcg.io/sv3pt5/logo.png',
    symbolUrl: 'https://images.pokemontcg.io/sv3pt5/symbol.png',
  },
  {
    id: 'ptcg:swsh12pt5',
    name: 'Zenite Régio',
    namePt: 'Zenite Régio',
    nameEn: 'Crown Zenith',
    code: 'CRZ',
    totalCards: 230,
    releaseDate: '2023-01-20',
    editionId: 1238,
    setRef: 'ptcg:swsh12pt5',
    logoUrl: 'https://images.pokemontcg.io/swsh12pt5/logo.png',
    symbolUrl: 'https://images.pokemontcg.io/swsh12pt5/symbol.png',
  },
  {
    id: 'ptcg:sv8',
    name: 'Fagulhas Impetuosas',
    namePt: 'Fagulhas Impetuosas',
    nameEn: 'Surging Sparks',
    code: 'SSP',
    totalCards: 252,
    releaseDate: '2024-11-08',
    editionId: 2181,
    setRef: 'ptcg:sv8',
    logoUrl: 'https://images.pokemontcg.io/sv8/logo.png',
    symbolUrl: 'https://images.pokemontcg.io/sv8/symbol.png',
  },
  {
    id: 'ptcg:me5',
    name: 'Megaevolução: Escuridão Absoluta',
    namePt: 'Megaevolução: Escuridão Absoluta',
    nameEn: 'Pitch Black',
    code: 'PBL',
    totalCards: 120,
    releaseDate: '2026-07-17',
    editionId: 2559,
    setRef: 'ptcg:me5',
    logoUrl: 'https://images.scrydex.com/pokemon/me5-logo/logo',
    symbolUrl: 'https://images.scrydex.com/pokemon/me5-symbol/symbol',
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

      const validEditions: PokemonEditionSummary[] = [];

      for (const ed of res.editions) {
        if (ed.edition_id === 2980 || clean(ed.edition_code) === '30cc') continue;

        const code = clean(ed.edition_code);
        const pt = clean(ed.edition_pt);
        const en = clean(ed.edition_en);

        // Sets conhecidos vazios, não lançados ou de torneio/brinquedo sem cartas catalogadas
        if (['dlr', 'cbb3c', 'pps9', 'mee', 'ba24', 'sea', 'ttbb', 'ba22', 'bta', 'm18'].includes(code)) {
          continue;
        }

        const is30thChinese = code === '30thc' || ed.edition_id === 3123;
        const is30th =
          !is30thChinese &&
          (ed.edition_id === 2560 ||
            code === '30c' ||
            (ed.edition_en || '').toLowerCase().includes('30th celebration'));

        const mappedTarget = POKEMON_CODE_TO_SET_ID[code];

        // Busca hit no PokeFolio para logos, symbols e contagem de cartas
        let hit =
          mappedTarget && !mappedTarget.startsWith('local:')
            ? pokeFolioSets.find((s) => clean(s.id) === clean(mappedTarget))
            : null;

        if (!hit && pokeFolioSets.length > 0) {
          hit = pokeFolioSets.find((s) => {
            const sName = clean(s.name);
            const sId = clean(s.id);
            return (
              (code && (sId === code || sName === code)) ||
              (en && (sName === en || sName.includes(en) || en.includes(sName))) ||
              (pt && (sName === pt || sName.includes(pt) || pt.includes(sName)))
            );
          });
        }

        // Se não for 30th celebration, nem tiver mapeamento canônico, nem tiver hit no Poké-folio com cartas > 0, ignora (elimina sets com 0 cartas)
        if (!is30th && !mappedTarget && (!hit || !hit.total || hit.total <= 0)) {
          continue;
        }

        const displayName = is30th
          ? 'ME: 30th Celebration'
          : ed.edition_pt || ed.edition_en || (hit ? hit.name : ed.edition_code);

        let logoUrl: string | null = null;
        let symbolUrl: string | null = null;

        if (code && KNOWN_CODE_LOGOS[code]) {
          logoUrl = KNOWN_CODE_LOGOS[code].logo;
          symbolUrl = KNOWN_CODE_LOGOS[code].symbol ?? null;
        } else if (hit) {
          logoUrl = hit.logo;
          symbolUrl = hit.symbol;
        }

        const targetRef = is30th
          ? 'local:ME: 30th Celebration'
          : mappedTarget
            ? mappedTarget.startsWith('local:')
              ? mappedTarget
              : `ptcg:${mappedTarget}`
            : hit
              ? `ptcg:${hit.id}`
              : `myp:${ed.edition_id}`;

        const totalCards = is30th
          ? 191
          : hit?.total && hit.total > 0
            ? hit.total
            : ed.total_cards && ed.total_cards > 0
              ? ed.total_cards
              : null;

        validEditions.push({
          id: targetRef,
          name: displayName,
          namePt: is30th ? 'ME: 30th Celebration' : ed.edition_pt,
          nameEn: is30th ? 'ME: 30th Celebration' : ed.edition_en || hit?.name || null,
          code: ed.edition_code,
          totalCards,
          releaseDate: ed.release_date || hit?.releaseDate || null,
          editionId: ed.edition_id,
          setRef: targetRef,
          logoUrl,
          symbolUrl,
        });
      }

      if (!validEditions.some((e) => clean(e.code) === '30thc' || e.editionId === 3123)) {
        validEditions.push({
          id: 'local:30th Celebration (CN)',
          name: '30th Celebration (CN)',
          namePt: '30th Celebration (CN)',
          nameEn: '30th Celebration (CN)',
          code: '30THC',
          totalCards: 174,
          releaseDate: '2026-09-16',
          editionId: 3123,
          setRef: 'local:30th Celebration (CN)',
          logoUrl: KNOWN_CODE_LOGOS['30thc'].logo,
          symbolUrl: KNOWN_CODE_LOGOS['30thc'].symbol ?? null,
        });
      }

      if (!validEditions.some((e) => clean(e.code) === 'csv95c' || e.editionId === 3053)) {
        validEditions.push({
          id: 'local:Terastal Gathering (CN)',
          name: 'Terastal Gathering (CN)',
          namePt: 'Terastal Gathering (CN)',
          nameEn: 'Terastal Gathering (CN)',
          code: 'CSV95C',
          totalCards: 259,
          releaseDate: '2026-07-17',
          editionId: 3053,
          setRef: 'local:Terastal Gathering (CN)',
          logoUrl: KNOWN_CODE_LOGOS.csv95c.logo,
          symbolUrl: KNOWN_CODE_LOGOS.csv95c.symbol ?? null,
        });
      }

      if (!validEditions.some((e) => clean(e.code) === 'sv9' || e.editionId === 2363)) {
        validEditions.push({
          id: 'local:Battle Partners (JP)',
          name: 'Battle Partners (JP)',
          namePt: 'Battle Partners (JP)',
          nameEn: 'Battle Partners (JP)',
          code: 'SV9',
          totalCards: 132,
          releaseDate: '2025-01-24',
          editionId: 2363,
          setRef: 'local:Battle Partners (JP)',
          logoUrl: KNOWN_CODE_LOGOS.sv9.logo,
          symbolUrl: KNOWN_CODE_LOGOS.sv9.symbol ?? null,
        });
      }

      // Ordena por data de lançamento decrescente
      validEditions.sort((a, b) => {
        if (!a.releaseDate) return 1;
        if (!b.releaseDate) return -1;
        return b.releaseDate.localeCompare(a.releaseDate);
      });

      cachedEditions = validEditions;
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

  // Coleção unificada de 30 Anos (191 cartas com todas as variantes e promos oficiais)
  if (editionId === 2560 || editionId === 2980) {
    const data: EditionPriceEstimate = {
      editionId: 2560,
      editionCode: '30C',
      name: 'ME: 30th Celebration',
      currency: 'BRL',
      week: new Date().toISOString().slice(0, 10),
      totalCards: 191,
      setValue: 74016.24,
    };
    priceCache.set(editionId, { data, expiresAt: now + 24 * 60 * 60 * 1000 });
    return data;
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


