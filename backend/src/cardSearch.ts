import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CARD_RARITY_MAP } from './data.js';
import { getCardNameAliases } from './cardNameAliases.js';
import { fromMyp, resolveMypById } from './mypCards.js';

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
    return found ? JSON.parse(fs.readFileSync(found, 'utf8')) : [];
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
const localJpCards: LocalJpCard[] = [...loadLocalCards('jpCards.json'), ...loadLocalCards('manualPromoCards.json')];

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
const MAX_RETRIES = 5;
async function getJson<T>(url: string, headers: Record<string, string> = {}, attempt = 1): Promise<T | null> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(3500) });
    if (!res.ok) {
      if (res.status >= 500 && attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 250 * attempt));
        return getJson<T>(url, headers, attempt + 1);
      }
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, 250 * attempt));
      return getJson<T>(url, headers, attempt + 1);
    }
    console.warn('Falha ao consultar fonte de cartas:', (err as Error).message);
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

  const briefs = [...seen.values()].slice(0, 50);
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
      const match = terms.some((t) => cName.includes(t) || t.includes(cName));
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

/** Mesmo número pode existir em dezenas de coleções: a chave de deduplicação é nome + set + número.
 * `id` também é checado à parte — as 3 fontes (local JP, PokemonTCG, Tcgdex) têm esquemas de id
 * próprios e já levam prefixo (ptcg:/tcgdex:) pra não colidir entre si, mas uma mesma consulta
 * pode bater o mesmo card em mais de uma busca (nome + artista, por ex.) com texto ligeiramente
 * diferente — isso escapa da chave nome|set|número mas tem o id idêntico. Sem isso, o id duplicado
 * vira `key` repetida na lista do React (CardPicker) e pode até confundir catalogRef por engano. */
export function dedupe(list: CardSearchResult[]): CardSearchResult[] {
  const seenIds = new Set<string>();
  const map = new Map<string, CardSearchResult>();
  for (const c of list) {
    if (seenIds.has(c.id)) continue;
    seenIds.add(c.id);
    const key = `${c.name.toLowerCase()}|${c.set.toLowerCase()}|${c.number.toLowerCase()}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...c });
    } else {
      // Mescla cotação e URL da fonte caso o card anterior não tivesse
      if (!existing.marketPrice && c.marketPrice) {
        existing.marketPrice = c.marketPrice;
      }
      if (!existing.sourceUrl && c.sourceUrl) {
        existing.sourceUrl = c.sourceUrl;
      }
      // Se o novo card veio com imagem oficial em português, prioriza a imagem em português
      if (c.imageUrl && (c.imageUrl.includes('_pt.') || c.imageUrl.includes('/pt/'))) {
        existing.imageUrl = c.imageUrl;
        existing.imageLarge = c.imageLarge || c.imageUrl;
      }
    }
  }
  return [...map.values()];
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
    const res = await fetch(`https://api.jornadagames.com/v1/cards/search?q=${encodeURIComponent(trimmed)}&limit=20`, {
      headers: { 'User-Agent': 'ItacareTCG/1.0' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: JornadaCardItem[] };
    if (!Array.isArray(data?.data)) return [];

    return data.data.map((item) => {
      const priceBrl = typeof item.price === 'number' && item.price > 0 ? item.price / 100 : null;
      const marketPrice = priceBrl !== null
        ? { min: priceBrl, avg: priceBrl, currency: 'BRL' as const }
        : undefined;

      return {
        id: `jornada:${item.publicId || item.id}`,
        name: item.name,
        set: item.setName || item.setCode || '',
        number: item.collectorNumber || item.cardCode || '',
        rarity: item.rarity || '',
        artist: item.artist || '',
        imageUrl: item.imageUrl || '',
        imageLarge: item.imageUrl || '',
        game: 'pokemon',
        marketPrice,
        sourceUrl: `https://www.jornadagames.com/product/${item.publicId}`,
      };
    });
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
    fromJornada(q),
  ]);

  // Mescla fontes globais, locais e nacionais brasileiras (MYP + Jornada)
  let all = [...c, ...a, ...b, ...d, ...e];

  // Se a busca tem nome e número (ex: "Larvitar 114/108"), filtra candidatos
  if (q && number) {
    const aliases = getCardNameAliases(q);
    const validTerms = [q, ...aliases].map((t) => t.toLowerCase());
    all = all.filter((card) => {
      const cName = card.name.toLowerCase();
      return validTerms.some((t) => cName.includes(t) || t.includes(cName));
    });
  }

  // Busca por "número/total" (ex: "030/217") é uma busca precisa de UMA carta — mas fromPokemonTcg
  // e fromTcgdex só sabem filtrar por número (a API não aceita "total impresso" como parâmetro),
  // então a resposta vem com o card #30 de QUALQUER coleção, não só a de 217 cartas. Com o total
  // em mãos, filtra pros que batem os dois (em vez de só reordenar) — sem isso, "030/217" virava
  // uma lista de dezenas de Pokémon sem relação nenhuma.
  if (total) {
    const targetTotal = total.replace(/^0+(?=\d)/, '');
    const targetNum = number ? number.replace(/^0+(?=\d)/, '') : '';
    // Filtra sempre, mesmo que zere a lista: é uma busca precisa ("mostra só essa carta"), e
    // devolver dezenas de Pokémon sem relação (card #12 de QUALQUER coleção) quando o total não
    // bate com nenhum é pior que um "não encontrado" honesto — já confundiu usuário real.
    all = all.filter((card) => {
      const [cNum, cTotal] = card.number.split('/');
      return (cNum?.replace(/^0+(?=\d)/, '') ?? '') === targetNum && (cTotal?.replace(/^0+(?=\d)/, '') ?? '') === targetTotal;
    });
  }

  // Teto generoso (bem acima do que a página mostra de uma vez) só pra não deixar o cache e a
  // resposta crescerem sem limite num nome muito comum — a paginação (ver GET /cards/search)
  // é quem decide quanto entra em cada página a partir daqui.
  const value = dedupe(all)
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
    const headers: Record<string, string> = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};
    // A API devolve uma LISTA (não um erro) pra um id que não bate com nenhuma carta, em vez de
    // 404 — por isso o formato da resposta precisa ser conferido, não só se ela veio.
    const res = await getJson<{ data: PokemonTcgCard }>(`https://api.pokemontcg.io/v2/cards/${encodeURIComponent(raw)}`, headers);
    const c = res?.data;
    if (!c || Array.isArray(c) || !c.set || !c.images) return null;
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

  if (id.startsWith('tcgdex:')) {
    const raw = id.slice('tcgdex:'.length);
    if (!raw) return null;
    const d = await getJson<TcgdexFull>(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(raw)}`);
    if (!d || !d.image) return null;
    const mapped = mapTcgdexFull(d);
    return { ...mapped, rarity: mapRarity(mapped.rarity) };
  }

  if (id.startsWith('myp:')) return resolveMypById(id);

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
    const headers: Record<string, string> = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};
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
        id: `ptcg:${c.id}`, name: c.name, set: c.set.name,
        number: total ? `${c.number}/${total}` : c.number,
        rarity: mapRarity(c.rarity ?? ''), artist: c.artist ?? '',
        setRef: `ptcg:${c.set.id}`, imageUrl: c.images.small, imageLarge: c.images.large,
      };
    });
    // /v2/sets/:id e /v2/cards são duas chamadas separadas — se a 1ª falhar mesmo depois das
    // tentativas (API instável sem chave) mas a 2ª vier com cartas, o nome do set já está em
    // cada carta (c.set.name): não precisa jogar fora a página inteira por causa da outra.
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
    const hits = localJpCards.filter((c) => c.set === rawId);
    if (hits.length === 0) return null;
    const sorted = [...hits].sort((a, b) => {
      const an = parseInt(a.number.split('/')[0] ?? '0', 10) || 0;
      const bn = parseInt(b.number.split('/')[0] ?? '0', 10) || 0;
      return an - bn;
    });
    const start = (page - 1) * pageSize;
    const items: CardSearchResult[] = sorted.slice(start, start + pageSize).map((c) => ({
      id: c.id, name: c.name, set: c.set,
      number: localCardDisplayNumber(c), rarity: mapRarity(c.rarity), artist: c.artist,
      setRef: `local:${c.set}`, imageUrl: c.imageUrl, imageLarge: c.imageLarge,
    }));
    return { setName: rawId, items, total: sorted.length };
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
