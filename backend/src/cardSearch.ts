import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CARD_RARITY_MAP, inferGameFromProduct } from './data.js';
import { getCardNameAliases } from './cardNameAliases.js';
import { fromMyp, resolveMypById } from './mypCards.js';
import { searchSets } from './setCatalog.js';

export type { MarketPrice } from './tcg/types.js';
export type CardSearchResult = {
  game?: string;
  marketPrice?: import('./tcg/types.js').MarketPrice;
  id: string;
  name: string;
  set: string;
  number: string;
  rarity: string;
  artist: string;
  imageUrl: string;
  imageLarge: string;
  // Só preenchido pra cartas vindas do MYP Cards — link pro produto lá, exigido como
  // atribuição visível pelos termos de uso deles sempre que os dados aparecem na UI.
  sourceUrl?: string;
  // Identifica a coleção pra buscar TODAS as cartas dela (ver searchCardsBySet) — prefixo de
  // fonte igual o `id` ("ptcg:<setId>"/"tcgdex:<setId>"/"local:<nome do set>"). Ausente pra
  // cartas do MYP: a API deles não tem endpoint de "listar coleção inteira".
  setRef?: string;
};

type LocalJpCard = CardSearchResult & {
  tcgdexId?: string;
  printedTotal?: string | null;
  lang?: string;
  sortOrder?: number;
};

type PokemonTcgCard = {
  id: string;
  name: string;
  number: string;
  rarity?: string;
  artist?: string;
  set: { id: string; name: string; printedTotal?: number; total?: number };
  images: { small: string; large: string };
};

type TcgdexBrief = { id: string; localId: string; name: string; rarity?: string; image?: string };
type TcgdexFull = {
  id: string;
  name: string;
  localId: string;
  rarity?: string;
  illustrator?: string;
  image?: string;
  set: { id: string; name: string; cardCount?: { official?: number; total?: number } };
};
type TcgdexSetFull = {
  id: string;
  name: string;
  cardCount?: { official?: number; total?: number };
  cards: TcgdexBrief[];
};

const CACHE_TTL_MS = 10 * 60 * 1000;
// Rota anônima desde a Task 3 (busca pública) — sem teto, cada termo de busca único vira uma
// entrada que nunca sai (expirada ou não) até o processo reiniciar. Teto simples: estoura o
// mais velho (Map preserva ordem de inserção) quando passa de MAX_CACHE_ENTRIES.
const MAX_CACHE_ENTRIES = 1000;
const cache = new Map<string, { at: number; value: CardSearchResult[] }>();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadLocalCards(filename: string): LocalJpCard[] {
  try {
    const candidatePaths = [
      path.resolve(__dirname, `./${filename}`),
      path.resolve(__dirname, `../src/${filename}`),
      path.resolve(process.cwd(), `src/${filename}`),
      path.resolve(process.cwd(), `dist/${filename}`),
    ];
    const found = candidatePaths.find((p) => fs.existsSync(p));
    const raw: any[] = found ? JSON.parse(fs.readFileSync(found, 'utf8')) : [];
    // Descarta registros vazios, sem nome ou com imagem inexistente/quebrada
    return raw.filter((c) => c && typeof c.name === 'string' && c.name.trim().length >= 2 && c.imageUrl && !c.imageUrl.includes('undefined'));
  } catch (e) {
    console.warn(`Falha ao carregar ${filename}:`, e);
    return [];
  }
}

// jpCards.json: exportado automaticamente do poke-folio (catálogo japonês), sobrescrito
// a cada reexport — nunca editar à mão. manualPromoCards.json: cartas específicas (ex:
// promos "30th Celebration" do set mep) que a pokemontcg.io/tcgdex não indexam e a API
// do MYP também não devolve pra esses nomes — adicionadas manualmente, mesma curadoria
// já feita no poke-folio (nosso app irmão), em arquivo separado pra sobreviver a reexports.
const localJpCards: LocalJpCard[] = [
  ...loadLocalCards('jpCards.json').filter((c) => c.set !== 'ME: 30th Celebration'),
  ...loadLocalCards('manualPromoCards.json'),
  ...loadLocalCards('me30thCards.json'),
  ...loadLocalCards('gemPackCards.json'),
];

const NUMBER_RX = /^([A-Za-z]*\d+[A-Za-z]*)(?:\s*\/\s*[A-Za-z]*\d+[A-Za-z]*)?$/;

// ~5% do catálogo local (sets específicos, ex: Pokémon GO/Dark Phantasma/Snow Hazard JP) não tem
// o total impresso salvo (nem em `number`, nem em `printedTotal`) -- mas o total mora dentro da
// própria URL da imagem (conferido contra os ~650 registros que já tinham total: bate 100%), e
// sem precisar de nenhuma chamada externa (o tcgdex nem indexa esses sets específicos).
const IMAGE_TOTAL_RX = /_\d{3}_(\d{3})\//;
function totalFromImageUrl(imageUrl: string): string | null {
  return imageUrl.match(IMAGE_TOTAL_RX)?.[1] ?? null;
}
function localCardTotal(c: LocalJpCard): string | null {
  if (c.number.includes('/')) return c.number.split('/')[1] ?? null;
  return c.printedTotal || totalFromImageUrl(c.imageUrl);
}
function localCardDisplayNumber(c: LocalJpCard): string {
  if (c.number.includes('/')) return c.number;
  const total = localCardTotal(c);
  return total ? `${c.number}/${total}` : c.number;
}

// pokemontcg.io sem chave de API falha de forma intermitente e PESADA (confirmado na prática:
// 4 em 5 chamadas seguidas devolveram 500/502) — o tier sem autenticação parece mesmo não ser
// confiável. Sem a chave (POKEMONTCG_API_KEY, pedida pelo Discord deles — ver .env.example),
// a defesa possível é insistir bastante: 5 tentativas com respiro curto e crescente.
const MAX_RETRIES = 2;
async function getJson<T>(url: string, headers: Record<string, string> = {}, attempt = 1): Promise<T | null> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(2500) });
    if (!res.ok) {
      if (res.status >= 500 && attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 150 * attempt));
        return getJson<T>(url, headers, attempt + 1);
      }
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, 150 * attempt));
      return getJson<T>(url, headers, attempt + 1);
    }
    return null;
  }
}

function escapeQuotes(s: string) {
  return s.replace(/"/g, '');
}

async function fromPokemonTcg(q: string, number: string | null, total: string | null): Promise<CardSearchResult[]> {
  const headers: Record<string, string> = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};
  const fields = 'id,name,set,number,rarity,images,artist';

  const aliases = q ? getCardNameAliases(q) : [];
  const terms = q ? [q, ...aliases] : [];

  const queries: string[] = [];
  for (const term of terms) {
    queries.push(`name:"${escapeQuotes(term)}*"`);
    const withHyphen = term.replace(/\s+(ex|gx|v|vmax|vstar)$/i, '-$1');
    if (withHyphen !== term) {
      queries.push(`name:"${escapeQuotes(withHyphen)}*"`);
    }
  }
  if (q) queries.push(`artist:"${escapeQuotes(q)}*"`);
  if (number) {
    const numClean = number.replace(/^0+(?=\d)/, '');
    // Com o total em mãos, a API aceita filtrar pelo printedTotal do set direto na query —
    // bem mais preciso que "number:X" sozinho (que bate em QUALQUER coleção com esse número,
    // às vezes centenas, e sem nome pra ajudar a desempatar não tem como achar a carta certa).
    // Confirmado na prática: "012/086" sem isso nunca achava o Pignite certo (White Flare),
    // que JÁ está indexado na pokemontcg.io — o problema nunca foi a carta não existir lá.
    queries.push(total ? `number:"${numClean}" set.printedTotal:${total.replace(/^0+(?=\d)/, '')}` : `number:"${number}"`);
  }

  if (queries.length === 0) return [];

  const lists = await Promise.all(
    queries.map((query) =>
      getJson<{ data: PokemonTcgCard[] }>(
        `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(query)}&pageSize=120&select=${fields}`,
        headers,
      ),
    ),
  );
  return lists.flatMap((l) => l?.data ?? []).map((c) => {
    const total = c.set.printedTotal ?? c.set.total;
    return {
      id: `ptcg:${c.id}`,
      name: c.name,
      set: c.set.name,
      // Com o total da coleção junto (ex: "030/217") a busca por numeração ("030/217") consegue
      // filtrar pra carta certa — sem isso, "030" sozinho bate em toda coleção que tiver uma
      // carta #30, de qualquer Pokémon.
      number: total ? `${c.number}/${total}` : c.number,
      rarity: c.rarity ?? '',
      artist: c.artist ?? '',
      setRef: `ptcg:${c.set.id}`,
      imageUrl: c.images.small,
      imageLarge: c.images.large,
    };
  });
}

/** Nomes em português e inglês via tcgdex (catálogo ocidental, sem kanji). */
async function fromTcgdex(q: string, number: string | null): Promise<CardSearchResult[]> {
  const aliases = q ? getCardNameAliases(q) : [];
  const terms = q ? [q, ...aliases] : [];

  const paramSets: string[] = [];
  if (number) {
    paramSets.push(`localId=${encodeURIComponent(number)}`);
  }
  for (const term of terms) {
    paramSets.push(`name=${encodeURIComponent(term)}`);
    paramSets.push(`illustrator=${encodeURIComponent(term)}`);
  }

  if (paramSets.length === 0) return [];

  const locales = ['en', 'pt'];
  const briefLists = await Promise.all(
    locales.flatMap((loc) => paramSets.map((p) => getJson<TcgdexBrief[]>(`https://api.tcgdex.net/v2/${loc}/cards?${p}`))),
  );
  const seen = new Map<string, TcgdexBrief>();
  for (const list of briefLists) for (const c of list ?? []) seen.set(c.id, c);

  const briefs = [...seen.values()].slice(0, 15);
  const details = await Promise.all(
    briefs.map((b) => getJson<TcgdexFull>(`https://api.tcgdex.net/v2/en/cards/${b.id}`)),
  );

  return details.flatMap((d) => (!d || !d.image ? [] : [mapTcgdexFull(d)]));
}

function mapTcgdexFull(d: TcgdexFull): CardSearchResult {
  const total = d.set.cardCount?.official ?? d.set.cardCount?.total;
  return {
    id: `tcgdex:${d.id}`,
    name: d.name,
    set: d.set.name,
    number: total ? `${d.localId}/${total}` : d.localId,
    rarity: d.rarity ?? '',
    artist: d.illustrator ?? '',
    setRef: `tcgdex:${d.set.id}`,
    imageUrl: `${d.image}/low.webp`,
    imageLarge: `${d.image}/high.webp`,
  };
}

/** Catálogo local japonês em memória (< 1ms) com nomes ocidentais e sets traduzidos. */
function fromLocalJp(q: string, number: string | null, total: string | null): CardSearchResult[] {
  const aliases = q ? getCardNameAliases(q) : [];
  const terms = q ? [q, ...aliases].map((t) => t.toLowerCase()) : [];
  const numTarget = number ? number.replace(/^0+(?=\d)/, '').toLowerCase() : null;
  const totalTarget = total ? total.replace(/^0+(?=\d)/, '').toLowerCase() : null;

  const hits = localJpCards.filter((c) => {
    // Descarta registros sem nome ou com nome vazio
    if (!c.name || !c.name.trim() || c.name.trim().length < 2) return false;
    if (numTarget) {
      const cNum = c.number.split('/')[0]?.replace(/^0+(?=\d)/, '').toLowerCase() ?? '';
      if (cNum !== numTarget) return false;
      if (totalTarget) {
        const cTotal = localCardTotal(c)?.replace(/^0+(?=\d)/, '').toLowerCase() ?? null;
        if (cTotal !== totalTarget) return false;
      }
    }
    if (terms.length > 0) {
      const cName = c.name.toLowerCase();
      const match = terms.some((t) => {
        if (!t || t.length < 2) return false;
        return cName.includes(t) || (t.includes(' ') && t.split(/\s+/).every((w) => cName.includes(w)));
      });
      if (!match) return false;
    }
    return true;
  });

  return hits.slice(0, 150).map((c) => ({
    id: c.id,
    name: c.name,
    set: c.set,
    number: localCardDisplayNumber(c),
    rarity: c.rarity,
    artist: c.artist,
    setRef: `local:${c.set}`,
    imageUrl: c.imageUrl,
    imageLarge: c.imageLarge,
  }));
}

function normalizeCardName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*-\s*[a-z0-9\.\-]+(?:\/[a-z0-9\.\-]+)?$/i, '')
    .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
    .trim();
}

function parseCollectorNumber(num?: string): { base: string; total: string | null; full: string } {
  if (!num) return { base: '', total: null, full: '' };
  const clean = num.toLowerCase().trim();
  const parts = clean.split('/').map((p) => p.replace(/^0+(?=\d)/, '').trim());
  const base = parts[0] || '';
  const total = parts[1] || null;
  const full = total ? `${base}/${total}` : base;
  return { base, total, full };
}

function normalizeNum(num?: string): string {
  return parseCollectorNumber(num).full;
}

function normalizeSet(set?: string): string {
  if (!set) return '';
  return set
    .toLowerCase()
    .replace(/^(sv|swsh|sm|bw|xy|dp|ex|me|b&w)\s*:\s*/i, '')
    .replace(/^(e-card|platinum)\s*\d*\s*:\s*/i, '')
    .replace(/^(coleção|expansão|set)\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

const SET_ALIASES = [
  ['sv11b', 'sv105b', 'blackbolt'],
  ['sv11w', 'sv105w', 'whiteflare'],
  ['me04', 'chaosrising'],
  ['bwp', 'blackstarpromos', 'bwblackstarpromos'],
  ['swshp', 'blackstarpromos', 'swshblackstarpromos'],
  ['smp', 'blackstarpromos', 'smblackstarpromos', 'solluapromos'],
  ['xyp', 'blackstarpromos', 'xyblackstarpromos'],
  ['svp', 'blackstarpromos', 'svblackstarpromos', 'promos'],
];

function areSetsCompatible(setA?: string, setB?: string): boolean {
  if (!setA || !setB) return false;
  if (setA === setB) return true;
  if (setA.includes(setB) || setB.includes(setA)) return true;
  return SET_ALIASES.some((group) => group.includes(setA) && group.includes(setB));
}

function isOfficialImage(url?: string): boolean {
  if (!url) return false;
  return (
    url.includes('images.pokemontcg.io') ||
    url.includes('img.mypcards.com') ||
    url.includes('assets.tcgdex.net') ||
    url.includes('res.cloudinary.com')
  );
}

/** Deduplicação inteligente e unificação de cotações entre fontes.
 * Para cartas com numeração de coleção (ex: "12/86", "25/113", "swsh172"), a chave nome + número
 * é globalmente única e funde códigos de set (ex: "sv10.5w" do Jornada com "SV: White Flare" do MYP). */
export function dedupe(list: CardSearchResult[], enrichmentSources: CardSearchResult[] = []): CardSearchResult[] {
  // Descarta registros vazios, corruptos ou sem imagem
  const valid = list.filter((c) => c && c.name && c.name.trim().length >= 2 && c.imageUrl && !c.imageUrl.includes('undefined'));

  // Mapa de preços e imagens em português vindos do utilitário Jornada ou de outras fontes
  const priceMap = new Map<string, { marketPrice?: import('./tcg/types.js').MarketPrice; sourceUrl?: string; ptImageUrl?: string }>();

  const ingest = (c: CardSearchResult) => {
    const hasPrice = Boolean(c.marketPrice);
    const isPtImg = Boolean(c.imageUrl && (c.imageUrl.includes('/pt/') || c.imageUrl.includes('_pt.')));
    if (!hasPrice && !isPtImg) return;

    const nameKey = normalizeCardName(c.name);
    const { base, total, full } = parseCollectorNumber(c.number);
    const setKey = normalizeSet(c.set);
    const ptImg = isPtImg ? c.imageUrl : undefined;
    const data = { marketPrice: c.marketPrice, sourceUrl: c.sourceUrl, ptImageUrl: ptImg };

    const mergeData = (key: string) => {
      const cur = priceMap.get(key);
      priceMap.set(key, {
        marketPrice: data.marketPrice || cur?.marketPrice,
        sourceUrl: data.sourceUrl || cur?.sourceUrl,
        ptImageUrl: data.ptImageUrl || cur?.ptImageUrl,
      });
    };

    if (full) mergeData(`${nameKey}|${full}`);
    if (total && base) mergeData(`${nameKey}|total:${total}|num:${base}`);
    if (setKey && base) mergeData(`${nameKey}|set:${setKey}|num:${base}`);
    if (base) mergeData(`${nameKey}|base:${base}`);
  };

  for (const c of enrichmentSources) ingest(c);
  for (const c of valid) ingest(c);

  const map = new Map<string, CardSearchResult>();
  const baseListMap = new Map<string, CardSearchResult[]>();
  const primaryKeys = new Set<CardSearchResult>();

  for (const c of valid) {
    const normName = normalizeCardName(c.name);
    const { base, total, full } = parseCollectorNumber(c.number);
    const normSet = normalizeSet(c.set);
    const isPromo = /[a-z]/i.test(base);

    // Tenta encontrar carta existente por múltiplas chaves compatíveis:
    // 1. Chave exata por nome + total + número base (ex: victini|total:86|num:12)
    // 2. Chave por nome + set normalizado + número base (ex: victini|set:blackbolt|num:12)
    // 3. Chave fallback por nome + número completo
    // 4. Chave para cards promocionais: número promo é globalmente único por Pokémon (ex: bw02, sm227, swsh172)
    // 5. Mesma imagem oficial/cadastrada
    // 6. Coleções compatíveis/apelidos (ex: sv11b e Black Bolt, sv11w e White Flare, bwp e Black Star Promos)
    let existing: CardSearchResult | undefined;
    if (total && base) {
      existing = map.get(`${normName}|total:${total}|num:${base}`);
    }
    if (!existing && normSet && base) {
      existing = map.get(`${normName}|set:${normSet}|num:${base}`);
    }
    if (!existing && full) {
      existing = map.get(`${normName}|${full}`);
    }
    if (!existing && isPromo && base) {
      existing = map.get(`${normName}|promo:${base}`);
    }
    if (!existing && c.imageUrl) {
      existing = map.get(`img:${c.imageUrl}`);
    }
    if (!existing && base) {
      const candidates = baseListMap.get(`${normName}|${base}`) || [];
      for (const cand of candidates) {
        const candNormSet = normalizeSet(cand.set);
        if (areSetsCompatible(normSet, candNormSet)) {
          existing = cand;
          break;
        }
      }
    }

    if (!existing) {
      const cleanName = c.name.replace(/\s*-\s*[a-z0-9\.\-]+(?:\/[a-z0-9\.\-]+)?$/i, '').trim();
      const clone: CardSearchResult = { ...c, name: cleanName, number: full || c.number };

      const enriched =
        (total && base ? priceMap.get(`${normName}|total:${total}|num:${base}`) : undefined) ||
        (normSet && base ? priceMap.get(`${normName}|set:${normSet}|num:${base}`) : undefined) ||
        (full ? priceMap.get(`${normName}|${full}`) : undefined) ||
        (base ? priceMap.get(`${normName}|base:${base}`) : undefined);

      if (enriched) {
        if (!clone.marketPrice && enriched.marketPrice) clone.marketPrice = enriched.marketPrice;
        if (!clone.sourceUrl && enriched.sourceUrl) clone.sourceUrl = enriched.sourceUrl;
        if (enriched.ptImageUrl && !clone.imageUrl.includes('/pt/') && !clone.imageUrl.includes('_pt.')) {
          if (!clone.imageLarge || clone.imageLarge === clone.imageUrl) {
            clone.imageLarge = clone.imageUrl;
          }
          clone.imageUrl = enriched.ptImageUrl;
        }
      }

      // Registra o card nos índices para unificação rápida de variações
      if (total && base) map.set(`${normName}|total:${total}|num:${base}`, clone);
      if (normSet && base) map.set(`${normName}|set:${normSet}|num:${base}`, clone);
      if (full) map.set(`${normName}|${full}`, clone);
      if (isPromo && base) map.set(`${normName}|promo:${base}`, clone);
      if (clone.imageUrl) map.set(`img:${clone.imageUrl}`, clone);
      map.set(`id:${clone.id}`, clone);
      if (base) {
        if (!baseListMap.has(`${normName}|${base}`)) baseListMap.set(`${normName}|${base}`, []);
        baseListMap.get(`${normName}|${base}`)!.push(clone);
      }
      primaryKeys.add(clone);
    } else {
      // Mescla cotação e URL da fonte caso o card anterior não tivesse
      if (!existing.marketPrice && c.marketPrice) {
        existing.marketPrice = c.marketPrice;
      }
      if (!existing.sourceUrl && c.sourceUrl) {
        existing.sourceUrl = c.sourceUrl;
      }
      // Se existing tem número sem total (ex: "12") e c tem número com total (ex: "12/86"), preserva o número completo
      if (!existing.number.includes('/') && full.includes('/')) {
        existing.number = full;
      }
      // Se existing tem set curto/código (ex: "sv10.5w" ou "bw11") e c tem set descritivo (ex: "SV: White Flare"), atualiza set
      const existingIsCode = /^[a-z0-9\.\-]+$/i.test(existing.set.trim()) && existing.set.length <= 8;
      const cIsDescriptive = c.set && c.set.length > existing.set.length && (!/^[a-z0-9\.\-]+$/i.test(c.set.trim()) || c.set.length > 8);
      if (existingIsCode && cIsDescriptive) {
        existing.set = c.set;
      }

      // Mantém os índices do mapa sincronizados com os dados mais ricos/completos
      const currentNormSet = normalizeSet(existing.set);
      const { base: currentBase, total: currentTotal, full: currentFull } = parseCollectorNumber(existing.number);
      if (currentTotal && currentBase) map.set(`${normName}|total:${currentTotal}|num:${currentBase}`, existing);
      if (currentNormSet && currentBase) map.set(`${normName}|set:${currentNormSet}|num:${currentBase}`, existing);
      if (currentFull) map.set(`${normName}|${currentFull}`, existing);
      if (/[a-z]/i.test(currentBase) && currentBase) map.set(`${normName}|promo:${currentBase}`, existing);
      if (existing.imageUrl) map.set(`img:${existing.imageUrl}`, existing);
      // Priorização de imagens: nunca deixar foto de upload/raspagem externa sobrescrever imagem oficial (PTCG / MYP / TCGdex)
      const cHasOfficial = isOfficialImage(c.imageUrl);
      const existingHasOfficial = isOfficialImage(existing.imageUrl);
      const cIsPt = c.imageUrl && (c.imageUrl.includes('_pt.') || c.imageUrl.includes('/pt/'));
      const existingIsPt = existing.imageUrl && (existing.imageUrl.includes('_pt.') || existing.imageUrl.includes('/pt/'));

      if (cHasOfficial && !existingHasOfficial) {
        existing.imageUrl = c.imageUrl;
        existing.imageLarge = c.imageLarge || c.imageUrl;
      } else if (cIsPt && !existingIsPt) {
        if (!existing.imageLarge || existing.imageLarge === existing.imageUrl) {
          existing.imageLarge = existing.imageUrl;
        }
        existing.imageUrl = c.imageUrl;
      } else if (!existing.imageLarge && c.imageLarge) {
        existing.imageLarge = c.imageLarge;
      }
      if (!existing.artist && c.artist) {
        existing.artist = c.artist;
      }
    }
  }

  // Segunda passada de garantia para propagar cotação e arte PT
  for (const c of primaryKeys) {
    const normName = normalizeCardName(c.name);
    const { base, total, full } = parseCollectorNumber(c.number);
    const normSet = normalizeSet(c.set);
    const enriched =
      (total && base ? priceMap.get(`${normName}|total:${total}|num:${base}`) : undefined) ||
      (normSet && base ? priceMap.get(`${normName}|set:${normSet}|num:${base}`) : undefined) ||
      (full ? priceMap.get(`${normName}|${full}`) : undefined) ||
      (base ? priceMap.get(`${normName}|base:${base}`) : undefined);
    if (enriched) {
      if (!c.marketPrice && enriched.marketPrice) c.marketPrice = enriched.marketPrice;
      if (!c.sourceUrl && enriched.sourceUrl) c.sourceUrl = enriched.sourceUrl;
      if (enriched.ptImageUrl && !c.imageUrl.includes('/pt/') && !c.imageUrl.includes('_pt.')) {
        if (!c.imageLarge || c.imageLarge === c.imageUrl) {
          c.imageLarge = c.imageUrl;
        }
        c.imageUrl = enriched.ptImageUrl;
      }
    }
  }

  return [...primaryKeys];
}

type JornadaCardItem = {
  id: string;
  publicId: number;
  cardCode: string;
  collectorNumber?: string;
  name: string;
  setCode: string;
  setName?: string;
  rarity?: string;
  artist?: string;
  imageUrl?: string;
  price?: number | null;
  priceKind?: string;
};

async function fromJornada(q: string): Promise<CardSearchResult[]> {
  const trimmed = q.trim();
  if (!trimmed || trimmed.length < 2) return [];
  try {
    const res = await fetch(`https://api.jornadagames.com/v1/cards/search?q=${encodeURIComponent(trimmed)}&limit=30`, {
      headers: { 'User-Agent': 'ItacareTCG/1.0' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: JornadaCardItem[] };
    if (!Array.isArray(data?.data)) return [];

    const lowerQ = trimmed.toLowerCase();
    const isNumSearch = /^\d+(\/\d+)?$/.test(trimmed) || /^[A-Za-z]*\d+[A-Za-z]*(?:\/[A-Za-z]*\d+[A-Za-z]*)?$/.test(trimmed);
    const items = data.data.filter((item) => {
      if (!item.name || !item.name.trim()) return false;
      const itemLower = item.name.toLowerCase();
      // Descarta acessórios que a API do Jornada às vezes mistura na busca de cartas
      if (
        itemLower.includes('sleeve') ||
        itemLower.includes('shield') ||
        itemLower.includes('binder') ||
        itemLower.includes('deck box') ||
        itemLower.includes('playmat') ||
        itemLower.includes('pasta') ||
        itemLower.includes('moeda')
      ) {
        return false;
      }
      // Descarta fotos de verso de carta ou imagens corrompidas
      if (!item.imageUrl || item.imageUrl.includes('placeholder') || item.imageUrl.includes('undefined') || item.imageUrl.toLowerCase().includes('back')) {
        return false;
      }
      if (!isNumSearch) {
        return itemLower.includes(lowerQ) || lowerQ.includes(itemLower);
      }
      return true;
    });

    const mapped = items.map((item) => {
      const priceBrl = typeof item.price === 'number' && item.price > 0 ? item.price / 100 : null;
      const marketPrice = priceBrl !== null
        ? { min: priceBrl, avg: priceBrl, currency: 'BRL' as const }
        : undefined;

      const rawNum = item.collectorNumber || item.cardCode || '';
      return {
        id: `jornada:${item.publicId || item.id}`,
        name: item.name.replace(/\s*-\s*[a-z0-9\.\-]+(?:\/[a-z0-9\.\-]+)?$/i, '').trim(),
        set: item.setName || item.setCode?.toUpperCase() || '',
        number: rawNum,
        rarity: item.rarity || '',
        artist: item.artist || '',
        imageUrl: item.imageUrl || '',
        imageLarge: item.imageUrl || '',
        game: inferGameFromProduct(`card:jornada:${item.publicId || item.id}`, item.setName || item.setCode, item.name) || 'pokemon',
        marketPrice,
        sourceUrl: `https://www.jornadagames.com/product/${item.publicId}`,
      };
    });

    return mapped.sort((a, b) => (b.marketPrice ? 1 : 0) - (a.marketPrice ? 1 : 0));
  } catch {
    return [];
  }
}

export async function searchCards(raw: string): Promise<CardSearchResult[]> {
  let cleaned = raw.replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '').trim();
  cleaned = cleaned.replace(/\s+\d+[\.,]\d{2}(?:\s*-[^\n]*)?$/i, '').trim();
  cleaned = cleaned.replace(/\s+(?:masterball|pokeball|reverse|holo)$/i, '').trim();

  const key = cleaned.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const numberMatch = cleaned.match(NUMBER_RX);
  let number = numberMatch ? numberMatch[1]! : null;
  let q = numberMatch ? '' : cleaned;
  let total: string | null = null;

  if (cleaned.includes('/') && /^[A-Za-z]*\d+[A-Za-z]*\s*\/\s*[A-Za-z]*\d+[A-Za-z]*$/.test(cleaned)) {
    const parts = cleaned.split('/');
    number = parts[0]!.trim();
    total = parts[1]!.trim();
    q = '';
  }

  const mixed = cleaned.match(/^(.*?)\s*\(?\s*([A-Za-z]*\d+[A-Za-z]*(?:\/[A-Za-z]*\d+[A-Za-z]*)?)\s*\)?$/i);
  if (mixed && mixed[1] && mixed[1].trim().length >= 2 && mixed[2]) {
    q = mixed[1].trim();
    const numRaw = mixed[2].trim();
    if (numRaw.includes('/')) {
      const parts = numRaw.split('/');
      number = parts[0]!.trim();
      total = parts[1]!.trim();
    } else {
      number = numRaw;
    }
  }

  const [a, b, c, d, e] = await Promise.all([
    fromPokemonTcg(q, number, total),
    fromTcgdex(q, number),
    Promise.resolve(fromLocalJp(q, number, total)),
    fromMyp(q),
    fromJornada(cleaned),
  ]);

  // O catálogo oficial é formado unicamente pelas fontes autoritativas (MYP, PTCG, TCGdex, Local JP)
  // O Jornada Games é utilizado estritamente como UTILITÁRIO de preços e imagens PT-BR
  let all = [...d, ...a, ...b, ...c];

  // Se a busca oficial não retornou nada, usa os resultados do Jornada como fallback
  if (all.length === 0 && e.length > 0) {
    all = [...e];
  }

  // Se a busca tem nome e número (ex: "Larvitar 114/108"), filtra candidatos
  if (q && number) {
    const aliases = getCardNameAliases(q);
    const validTerms = [q, ...aliases].map((t) => t.toLowerCase());
    all = all.filter((card) => {
      if (!card.name || card.name.trim().length < 2) return false;
      const cName = card.name.toLowerCase();
      return validTerms.some((t) => cName.includes(t) || (t.includes(' ') && t.split(/\s+/).every((w) => cName.includes(w))));
    });
  }

  // Busca por "número/total" (ex: "030/217") é uma busca precisa de UMA carta
  if (total) {
    const targetTotal = total.replace(/^0+(?=\d)/, '');
    const targetNum = number ? number.replace(/^0+(?=\d)/, '') : '';
    all = all.filter((card) => {
      const [cNum, cTotal] = card.number.split('/');
      return (cNum?.replace(/^0+(?=\d)/, '') ?? '') === targetNum && (cTotal?.replace(/^0+(?=\d)/, '') ?? '') === targetTotal;
    });
  }

  // Deduplicação inteligente e enriquecimento com cotação/arte do utilitário Jornada (e)
  const value = dedupe(all, e)
    .slice(0, 200)
    .map((card) => ({ ...card, rarity: mapRarity(card.rarity) }));

  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * Resolve UMA carta pelo id exato (gravado em `catalogRef` na hora do pick) — diferente de
 * `searchCards`, que é busca por texto. Usado quando a ficha de "mesma carta, vários
 * vendedores" não acha nenhum `Product` local: sem isso, não haveria como mostrar nome/imagem
 * da carta pra quem chegou via busca global. `id` decide a fonte pelo prefixo gravado em
 * `fromPokemonTcg`/`fromTcgdex` (sem prefixo = catálogo JP local, que já tem id próprio).
 */
export async function resolveCardById(id: string): Promise<CardSearchResult | null> {
  if (id.startsWith('ptcg:')) {
    const raw = id.slice('ptcg:'.length);
    if (!raw) return null;

    // 1. Tenta buscar no cache / API do poke-folio se tiver formato setId-number (ex: sv3pt5-1)
    const dash = raw.lastIndexOf('-');
    if (dash !== -1) {
      const setId = raw.slice(0, dash);
      const cardNum = raw.slice(dash + 1);
      const pf = await fetchPokeFolioSetCards(setId);
      if (pf && pf.cards) {
        const numClean = cardNum.replace(/^0+/, '');
        const hit = pf.cards.find((c) => {
          if (c.tcgId === raw || c.tcgId === id || c.id === raw) return true;
          const cNumClean = (c.number || '').split('/')[0].replace(/^0+/, '');
          return cNumClean === numClean;
        });
        if (hit) {
          return {
            id,
            name: hit.name,
            set: hit.setName || setId.toUpperCase(),
            number: hit.number,
            rarity: mapRarity(hit.rarity || ''),
            artist: hit.artist || '',
            imageUrl: hit.imageUrl,
            imageLarge: hit.imageUrlHiRes || hit.imageUrl,
            setRef: `ptcg:${setId}`,
            marketPrice:
              typeof hit.marketPriceBrl === 'number' && hit.marketPriceBrl > 0
                ? {
                    avg: hit.marketPriceBrl,
                    min: hit.marketPriceBrlMin ?? hit.marketPriceBrl,
                    currency: 'BRL',
                  }
                : undefined,
            sourceUrl: hit.mypLink || undefined,
            game: 'pokemon',
          };
        }
      }
    }

    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    };
    if (process.env.POKEMONTCG_API_KEY) headers['X-Api-Key'] = process.env.POKEMONTCG_API_KEY;
    try {
      const res = await getJson<{ data: PokemonTcgCard }>(`https://api.pokemontcg.io/v2/cards/${encodeURIComponent(raw)}`, headers);
      const c = res?.data;
      if (c && !Array.isArray(c) && c.set && c.images) {
        return {
          id,
          name: c.name,
          set: c.set.name,
          number: c.number,
          rarity: mapRarity(c.rarity ?? ''),
          artist: c.artist ?? '',
          setRef: `ptcg:${c.set.id}`,
          imageUrl: c.images.small,
          imageLarge: c.images.large,
        };
      }
    } catch {
      // Ignora falha de rede da API oficial
    }

    // Fallback: se raw for no formato setId-number (ex: sv3pt5-1), resolve via tcgdex ou cria representação oficial
    if (dash !== -1) {
      const setId = raw.slice(0, dash);
      const cardNum = raw.slice(dash + 1);
      const padded = cardNum.padStart(3, '0');
      const tcgdexSetId = setId.replace(/^sv(\d+)pt(\d+)$/, 'sv0$1.$2').replace(/^swsh(\d+)pt(\d+)$/, 'swsh$1.$2');
      try {
        const d = await getJson<TcgdexFull>(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(`${tcgdexSetId}-${padded}`)}`);
        if (d && d.image) {
          const mapped = mapTcgdexFull(d);
          return { ...mapped, id, rarity: mapRarity(mapped.rarity) };
        }
      } catch {
        // Fallback silencioso
      }
      return {
        id,
        name: `Card #${cardNum}`,
        set: setId.toUpperCase(),
        number: cardNum,
        rarity: 'common',
        artist: '',
        imageUrl: `https://images.pokemontcg.io/${setId}/${cardNum}.png`,
        imageLarge: `https://images.pokemontcg.io/${setId}/${cardNum}_hires.png`,
        setRef: `ptcg:${setId}`,
      };
    }
    return null;
  }

  if (id.startsWith('tcgdex:')) {
    const raw = id.slice('tcgdex:'.length);
    if (!raw) return null;
    const d = await getJson<TcgdexFull>(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(raw)}`);
    if (!d || !d.image) return null;
    const mapped = mapTcgdexFull(d);
    return { ...mapped, rarity: mapRarity(mapped.rarity) };
  }

  if (id.startsWith('myp:')) return resolveMypById(id);

  if (id.startsWith('tcg:')) {
    const hitLocal = localJpCards.find((c) => c.id === id);
    if (hitLocal) {
      return {
        id: hitLocal.id,
        name: hitLocal.name,
        set: hitLocal.set,
        number: localCardDisplayNumber(hitLocal),
        rarity: mapRarity(hitLocal.rarity),
        artist: hitLocal.artist,
        setRef: `local:${hitLocal.set}`,
        imageUrl: hitLocal.imageUrl,
        imageLarge: hitLocal.imageLarge,
        game: 'pokemon',
      };
    }
    const { resolveLocalCatalogCardById } = await import('./tcg/localCatalog.js');
    return resolveLocalCatalogCardById(id);
  }

  const hit = localJpCards.find((c) => c.id === id);
  if (!hit) return null;
  return {
    id: hit.id,
    name: hit.name,
    set: hit.set,
    number: localCardDisplayNumber(hit),
    rarity: mapRarity(hit.rarity),
    artist: hit.artist,
    setRef: `local:${hit.set}`,
    imageUrl: hit.imageUrl,
    imageLarge: hit.imageLarge,
  };
}

export type PokeFolioSetCardsResponse = {
  setId: string;
  total: number;
  cards: Array<{
    tcgId?: string;
    id?: string;
    name: string;
    number: string;
    rarity?: string;
    artist?: string;
    imageUrl: string;
    imageUrlHiRes?: string;
    setName?: string;
    marketPriceBrl?: number;
    marketPriceBrlMin?: number;
    marketPriceBrlMax?: number;
    priceUpdatedAt?: string;
    mypLink?: string;
  }>;
};

const pokeFolioCardsCache = new Map<string, { data: PokeFolioSetCardsResponse; at: number }>();

export async function fetchPokeFolioSetCards(setId: string): Promise<PokeFolioSetCardsResponse | null> {
  const cleanId = setId.trim().toLowerCase();
  const cached = pokeFolioCardsCache.get(cleanId);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) {
    return cached.data;
  }
  try {
    const res = await fetch(`https://api.poke-folio.xyz/api/public/sets/${encodeURIComponent(cleanId)}/cards`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      // 4s, não 8 — essa é a 1ª fonte de uma cadeia com mais 2 fallbacks (tcgdex, pokemontcg.io)
      // só pra listar uma coleção completa; com poke-folio lento/fora do ar, o usuário não
      // precisa esperar o dobro do tempo só pra essa fonte desistir e tentar a próxima.
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = (await res.json()) as PokeFolioSetCardsResponse;
      if (data && Array.isArray(data.cards) && data.cards.length > 0) {
        pokeFolioCardsCache.set(cleanId, { data, at: Date.now() });
        return data;
      }
    }
  } catch (err) {
    console.warn(`[cardSearch] Falha ao carregar cartas do set ${cleanId} via Poke-folio:`, (err as Error).message);
  }
  return null;
}

/**
 * Todas as cartas de UMA coleção, paginado — pra "clicar na coleção e ver tudo dela", igual o
 * poke-folio tem. `setRef` decide a fonte pelo mesmo prefixo usado em `id`/`setRef` das cartas
 * (ptcg:<setId> / tcgdex:<setId> / local:<nome do set>) — MYP não tem endpoint de "listar
 * coleção inteira", então cartas vindas de lá nunca geram um setRef pra cá.
 */
export async function searchCardsBySet(
  setRef: string,
  page = 1,
  pageSize = 60,
): Promise<{ setName: string; items: CardSearchResult[]; total: number } | null> {
  const sep = setRef.indexOf(':');
  if (sep === -1) return null;
  const prefix = setRef.slice(0, sep);
  const rawId = setRef.slice(sep + 1);
  if (!rawId) return null;

  if (prefix === 'ptcg') {
    // 1. Tenta carregar do catálogo completo do Poké-folio (cartas completas com imagens HD e preços de mercado em BRL da MYP)
    const pf = await fetchPokeFolioSetCards(rawId);
    if (pf && pf.cards && pf.cards.length > 0) {
      const start = (page - 1) * pageSize;
      const items: CardSearchResult[] = pf.cards.slice(start, start + pageSize).map((c) => ({
        id: `ptcg:${c.tcgId || c.id || `${rawId}-${c.number}`}`,
        name: c.name,
        set: c.setName || pf.cards[0]?.setName || rawId,
        number: c.number,
        rarity: mapRarity(c.rarity || ''),
        artist: c.artist || '',
        imageUrl: c.imageUrl,
        imageLarge: c.imageUrlHiRes || c.imageUrl,
        marketPrice:
          typeof c.marketPriceBrl === 'number' && c.marketPriceBrl > 0
            ? {
                avg: c.marketPriceBrl,
                min: c.marketPriceBrlMin ?? c.marketPriceBrl,
                currency: 'BRL',
              }
            : undefined,
        sourceUrl: c.mypLink || undefined,
        game: 'pokemon',
        setRef: `ptcg:${rawId}`,
      }));
      return {
        setName: pf.cards[0]?.setName || rawId,
        items,
        total: pf.total || pf.cards.length,
      };
    }

    // 2. Fallback: tcgdex
    try {
      const tcgdexId = rawId.replace(/^sv(\d+)pt(\d+)$/, 'sv0$1.$2').replace(/^swsh(\d+)pt(\d+)$/, 'swsh$1.$2');
      const d = await getJson<TcgdexSetFull>(`https://api.tcgdex.net/v2/en/sets/${encodeURIComponent(tcgdexId)}`);
      if (d && Array.isArray(d.cards) && d.cards.length > 0) {
        const total = d.cardCount?.official ?? d.cardCount?.total;
        const sorted = [...d.cards].sort((a, b) => a.localId.localeCompare(b.localId, undefined, { numeric: true }));
        const start = (page - 1) * pageSize;
        const items: CardSearchResult[] = sorted.slice(start, start + pageSize).map((c) => ({
          id: `tcgdex:${c.id}`,
          name: c.name,
          set: d.name,
          number: total ? `${c.localId}/${total}` : c.localId,
          rarity: mapRarity(c.rarity ?? ''),
          artist: '',
          setRef: `ptcg:${rawId}`,
          imageUrl: c.image ? `${c.image}/low.webp` : '',
          imageLarge: c.image ? `${c.image}/high.webp` : '',
          game: 'pokemon',
        }));
        return { setName: d.name, items, total: sorted.length };
      }
    } catch {
      // Ignora erro
    }

    // 3. Fallback: pokemontcg.io
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    };
    if (process.env.POKEMONTCG_API_KEY) headers['X-Api-Key'] = process.env.POKEMONTCG_API_KEY;
    const fields = 'id,name,set,number,rarity,images,artist';
    const [setRes, cardsRes] = await Promise.all([
      getJson<{ data: { name: string } }>(`https://api.pokemontcg.io/v2/sets/${encodeURIComponent(rawId)}`, headers),
      getJson<{ data: PokemonTcgCard[]; totalCount: number }>(
        `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(`set.id:${rawId}`)}&orderBy=number&page=${page}&pageSize=${pageSize}&select=${fields}`,
        headers,
      ),
    ]);
    const items: CardSearchResult[] = (cardsRes?.data ?? []).map((c) => {
      const total = c.set.printedTotal ?? c.set.total;
      return {
        id: `ptcg:${c.id}`,
        name: c.name,
        set: c.set.name,
        number: total ? `${c.number}/${total}` : c.number,
        rarity: mapRarity(c.rarity ?? ''),
        artist: c.artist ?? '',
        setRef: `ptcg:${c.set.id}`,
        imageUrl: c.images.small,
        imageLarge: c.images.large,
        game: 'pokemon',
      };
    });
    const setName = setRes?.data?.name ?? items[0]?.set ?? null;
    if (!setName) return null;
    return { setName, items, total: cardsRes?.totalCount ?? items.length };
  }

  if (prefix === 'tcgdex') {
    // O endpoint de set do tcgdex já devolve a coleção inteira numa chamada só (sem paginação
    // do lado deles) — a página é cortada aqui, do lado de cá.
    const d = await getJson<TcgdexSetFull>(`https://api.tcgdex.net/v2/en/sets/${encodeURIComponent(rawId)}`);
    if (!d) return null;
    const total = d.cardCount?.official ?? d.cardCount?.total;
    const sorted = [...d.cards].sort((a, b) => a.localId.localeCompare(b.localId, undefined, { numeric: true }));
    const start = (page - 1) * pageSize;
    const items: CardSearchResult[] = sorted.slice(start, start + pageSize).map((c) => ({
      id: `tcgdex:${c.id}`, name: c.name, set: d.name,
      number: total ? `${c.localId}/${total}` : c.localId,
      rarity: mapRarity(c.rarity ?? ''), artist: '',
      setRef: `tcgdex:${d.id}`,
      imageUrl: c.image ? `${c.image}/low.webp` : '',
      imageLarge: c.image ? `${c.image}/high.webp` : '',
    }));
    return { setName: d.name, items, total: sorted.length };
  }

  if (prefix === 'local') {
    // rawId aqui é o NOME do set (catálogo local não tem um id numérico separado).
    let targetSet = rawId;
    const lower = rawId.toLowerCase();
    const isChinese30th = lower.includes('chin') || lower.includes('(cn)') || lower === '30thc';
    if (isChinese30th) {
      targetSet = '30th Celebration (CN)';
    } else if (lower.includes('30th') || lower.includes('30 anos') || lower.includes('celebration')) {
      targetSet = 'ME: 30th Celebration';
    }
    const hits = localJpCards.filter((c) => c.set === targetSet || c.set === rawId);
    if (hits.length === 0) return null;
    const sorted = [...hits].sort((a, b) => {
      const soA = (a as any).sortOrder;
      const soB = (b as any).sortOrder;
      if (typeof soA === 'number' && typeof soB === 'number') return soA - soB;
      const an = parseInt(a.number.split('/')[0] ?? '0', 10) || 0;
      const bn = parseInt(b.number.split('/')[0] ?? '0', 10) || 0;
      return an - bn;
    });
    const start = (page - 1) * pageSize;
    const items: CardSearchResult[] = sorted.slice(start, start + pageSize).map((c) => ({
      id: c.id, name: c.name, set: c.set,
      number: localCardDisplayNumber(c), rarity: mapRarity(c.rarity), artist: c.artist,
      setRef: `local:${c.set}`, imageUrl: c.imageUrl, imageLarge: c.imageLarge,
      marketPrice: c.marketPrice,
    }));
    return { setName: targetSet, items, total: sorted.length };
  }

  if (prefix === 'myp' || prefix === 'set') {
    if (rawId === '2363' || rawId.toLowerCase() === 'sv9_jp' || rawId.toLowerCase().includes('battle partners')) {
      return searchCardsBySet('local:Battle Partners (JP)', page, pageSize);
    }
    if (rawId === '3053' || rawId.toLowerCase() === 'csv95c' || rawId.toLowerCase().includes('terastal gathering')) {
      return searchCardsBySet('local:Terastal Gathering (CN)', page, pageSize);
    }
    if (rawId === '3123' || rawId.toLowerCase() === '30thc' || (rawId.toLowerCase().includes('30th') && (rawId.toLowerCase().includes('chin') || rawId.toLowerCase().includes('(cn)')))) {
      return searchCardsBySet('local:30th Celebration (CN)', page, pageSize);
    }
    if (rawId === '2560' || rawId === '2980' || rawId.toLowerCase() === '30c' || rawId.toLowerCase() === '30cc' || rawId.toLowerCase().includes('30th')) {
      return searchCardsBySet('local:ME: 30th Celebration', page, pageSize);
    }
    if (rawId.includes(':')) {
      const subParts = rawId.split(':');
      const targetGame = subParts[0]!;
      const targetSetName = decodeURIComponent(subParts.slice(2).join(':') || subParts[1] || '');
      const { searchTcgCards } = await import('./tcg/registry.js');
      const cards = await searchTcgCards(targetGame, targetSetName);
      const start = (page - 1) * pageSize;
      return {
        setName: targetSetName,
        items: cards.slice(start, start + pageSize),
        total: cards.length,
      };
    }
    const lowerRaw = rawId.toLowerCase();
    const { POKEMON_CODE_TO_SET_ID, getSetsForGame } = await import('./setCatalog.js');
    if (POKEMON_CODE_TO_SET_ID[lowerRaw]) {
      const target = POKEMON_CODE_TO_SET_ID[lowerRaw];
      return searchCardsBySet(target.startsWith('local:') ? target : `ptcg:${target}`, page, pageSize);
    }
    const allSets = await getSetsForGame('pokemon');
    const ed = allSets.find((s) => String((s as any).editionId) === rawId || (s.code && s.code.toLowerCase() === lowerRaw) || s.id === `myp:${rawId}` || s.id === setRef);
    if (ed) {
      if (ed.setRef && ed.setRef !== setRef && !ed.setRef.startsWith('myp:')) {
        return searchCardsBySet(ed.setRef, page, pageSize);
      }
    }
    const term = ed ? (ed.namePt || ed.nameEn || ed.name) : rawId;
    const cards = await searchCards(term);
    const start = (page - 1) * pageSize;
    return { setName: ed?.name || rawId, items: cards.slice(start, start + pageSize), total: cards.length };
  }

  if (['onepiece', 'dbsfusion', 'dbsmasters', 'gundam'].includes(prefix)) {
    const { getCardsBySetFromCatalog } = await import('./tcg/localCatalog.js');
    const cards = getCardsBySetFromCatalog(prefix, rawId);
    if (cards.length === 0) return null;
    const start = (page - 1) * pageSize;
    return {
      setName: rawId,
      items: cards.slice(start, start + pageSize),
      total: cards.length,
    };
  }

  if (prefix === 'lorcana') {
    const { getLorcanaAllCards } = await import('./tcg/providers/lorcanaProvider.js');
    const all = await getLorcanaAllCards();
    const cleanRaw = rawId.trim().toLowerCase();
    const matches = all.filter((c) => (c.Set_Name || '').trim().toLowerCase() === cleanRaw);
    if (matches.length === 0) return null;
    const start = (page - 1) * pageSize;
    const items: CardSearchResult[] = matches.slice(start, start + pageSize).map((c) => ({
      id: `lorcana:${c.Unique_ID || c.Card_Num}`,
      name: c.Name,
      set: c.Set_Name,
      number: String(c.Card_Num || ''),
      rarity: mapRarity(c.Rarity || ''),
      artist: c.Artist || '',
      imageUrl: c.Image || '',
      imageLarge: c.Image || '',
      game: 'lorcana',
      setRef: `lorcana:${c.Set_Name}`,
    }));
    return {
      setName: rawId,
      items,
      total: matches.length,
    };
  }

  if (prefix === 'yugioh') {
    try {
      const res = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?cardset=${encodeURIComponent(rawId)}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = await res.json();
        const list = (data?.data ?? []) as any[];
        const start = (page - 1) * pageSize;
        const items: CardSearchResult[] = list.slice(start, start + pageSize).map((c) => {
          const setMatch = c.card_sets?.find((s: any) => (s.set_name || '').toLowerCase() === rawId.toLowerCase()) || c.card_sets?.[0];
          const primaryImg = c.card_images?.[0];
          return {
            id: `ygopd:${c.id}`,
            name: c.name,
            set: setMatch?.set_name || rawId,
            number: setMatch?.set_code || String(c.id),
            rarity: mapRarity(setMatch?.set_rarity || ''),
            artist: '',
            imageUrl: primaryImg?.image_url_small || `https://images.ygoprodeck.com/images/cards_small/${c.id}.jpg`,
            imageLarge: primaryImg?.image_url || `https://images.ygoprodeck.com/images/cards/${c.id}.jpg`,
            game: 'yugioh',
            setRef: `yugioh:${rawId}`,
          };
        });
        return { setName: rawId, items, total: list.length };
      }
    } catch (err) {
      console.warn('[cardSearch] Erro ao buscar cartas de Yu-Gi-Oh por set:', err);
    }
    return null;
  }

  if (prefix === 'magic') {
    try {
      const res = await fetch(`https://api.scryfall.com/cards/search?q=set:${encodeURIComponent(rawId)}&order=set`, {
        headers: { 'User-Agent': 'ItacareTCG/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = await res.json();
        const list = (data?.data ?? []) as any[];
        const start = (page - 1) * pageSize;
        const items: CardSearchResult[] = list.slice(start, start + pageSize).map((c) => {
          const img = c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.normal || '';
          const imgSmall = c.image_uris?.small || c.card_faces?.[0]?.image_uris?.small || img;
          const imgLarge = c.image_uris?.large || c.card_faces?.[0]?.image_uris?.large || img;
          return {
            id: `scry:${c.id}`,
            name: c.name,
            set: c.set_name || rawId,
            number: c.collector_number || '',
            rarity: mapRarity(c.rarity || ''),
            artist: c.artist || '',
            imageUrl: imgSmall,
            imageLarge: imgLarge,
            game: 'magic',
            setRef: `magic:${rawId}`,
          };
        });
        return {
          setName: list[0]?.set_name || rawId.toUpperCase(),
          items,
          total: typeof data.total_cards === 'number' ? data.total_cards : list.length,
        };
      }
    } catch (err) {
      console.warn('[cardSearch] Erro ao buscar cartas de Magic por set:', err);
    }
    return null;
  }

  return null;
}

export function mapRarity(source: string): string {
  const s = source.toLowerCase();
  for (const [needle, rarity] of CARD_RARITY_MAP) {
    if (s.includes(needle)) return rarity;
  }
  return 'common';
}
