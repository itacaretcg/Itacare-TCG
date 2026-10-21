import { CARD_RARITY_MAP } from './data.js';
import { getCardNameAliases } from './cardNameAliases.js';

export type CardSearchResult = {
  id: string;
  name: string;
  set: string;
  number: string;
  rarity: string;
  artist: string;
  imageUrl: string;
  imageLarge: string;
};

type PokemonTcgCard = {
  id: string;
  name: string;
  number: string;
  rarity?: string;
  artist?: string;
  set: { name: string };
  images: { small: string; large: string };
};

type TcgdexBrief = { id: string; localId: string; name: string };
type TcgdexFull = {
  id: string;
  name: string;
  localId: string;
  rarity?: string;
  illustrator?: string;
  image?: string;
  set: { name: string };
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: CardSearchResult[] }>();

const NUMBER_RX = /^([A-Za-z]*\d+[A-Za-z]*)(?:\s*\/\s*[A-Za-z]*\d+[A-Za-z]*)?$/;

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch (err) {
    // Falha de terceiro não derruba a busca: a outra fonte segue valendo.
    console.warn('Falha ao consultar fonte de cartas:', (err as Error).message);
    return null;
  }
}

function escapeQuotes(s: string) {
  return s.replace(/"/g, '');
}

async function fromPokemonTcg(q: string, number: string | null): Promise<CardSearchResult[]> {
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
  if (number) queries.push(`number:"${number}"`);

  if (queries.length === 0) return [];

  const lists = await Promise.all(
    queries.map((query) =>
      getJson<{ data: PokemonTcgCard[] }>(
        `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(query)}&pageSize=40&select=${fields}`,
        headers,
      ),
    ),
  );
  return lists.flatMap((l) => l?.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    set: c.set.name,
    number: c.number,
    rarity: c.rarity ?? '',
    artist: c.artist ?? '',
    imageUrl: c.images.small,
    imageLarge: c.images.large,
  }));
}

/** Nomes em português e japonês (e ilustrador) vêm do tcgdex; o resultado sai com o texto em inglês. */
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

  const locales = ['en', 'pt', 'ja'];
  const briefLists = await Promise.all(
    locales.flatMap((loc) => paramSets.map((p) => getJson<TcgdexBrief[]>(`https://api.tcgdex.net/v2/${loc}/cards?${p}`))),
  );
  const seen = new Map<string, TcgdexBrief>();
  for (const list of briefLists) for (const c of list ?? []) seen.set(c.id, c);
  // Limita o detalhe: um nome muito comum (ex.: "Pikachu") traz centenas de cartas.
  const briefs = [...seen.values()].slice(0, 30);
  const details = await Promise.all(
    briefs.map(async (b) => {
      const en = await getJson<TcgdexFull>(`https://api.tcgdex.net/v2/en/cards/${b.id}`);
      if (en) return en;
      return getJson<TcgdexFull>(`https://api.tcgdex.net/v2/ja/cards/${b.id}`);
    })
  );

  return details.flatMap((d) => {
    if (!d || !d.image) return [];
    return [
      {
        id: d.id,
        name: d.name,
        set: d.set.name,
        number: d.localId,
        rarity: d.rarity ?? '',
        artist: d.illustrator ?? '',
        imageUrl: `${d.image}/low.webp`,
        imageLarge: `${d.image}/high.webp`,
      },
    ];
  });
}

/** Mesmo número pode existir em dezenas de coleções: a chave de deduplicação é nome + set + número. */
function dedupe(list: CardSearchResult[]) {
  const map = new Map<string, CardSearchResult>();
  for (const c of list) {
    const key = `${c.name.toLowerCase()}|${c.set.toLowerCase()}|${c.number.toLowerCase()}`;
    if (!map.has(key)) map.set(key, c);
  }
  return [...map.values()];
}

export async function searchCards(raw: string): Promise<CardSearchResult[]> {
  // Limpa emojis de bandeiras (ex: 🇯🇵, 🇧🇷, 🇺🇸) e caracteres de lista
  let cleaned = raw.replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '').trim();
  cleaned = cleaned.replace(/\s+\d+[\.,]\d{2}(?:\s*-[^\n]*)?$/i, '').trim();
  cleaned = cleaned.replace(/\s+(?:masterball|pokeball|reverse|holo)$/i, '').trim();

  const key = cleaned.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  // Detecta número isolado ("046/132", "046")
  const numberMatch = cleaned.match(NUMBER_RX);
  let number = numberMatch ? numberMatch[1]! : null;
  let q = numberMatch ? '' : cleaned;

  // Detecta formato misto: "Nome (001/193)" ou "Nome 001/193" ou "Nome 001"
  const mixed = cleaned.match(/^(.*?)\s*\(?\s*([A-Za-z]*\d+[A-Za-z]*(?:\/[A-Za-z]*\d+[A-Za-z]*)?)\s*\)?$/i);
  if (mixed && mixed[1] && mixed[1].trim().length >= 2 && mixed[2]) {
    q = mixed[1].trim();
    const numRaw = mixed[2].trim();
    const [num] = numRaw.split('/');
    number = num ?? numRaw;
  }

  const [a, b] = await Promise.all([fromPokemonTcg(q, number), fromTcgdex(q, number)]);
  const value = dedupe([...a, ...b])
    .slice(0, 40)
    .map((c) => ({ ...c, rarity: mapRarity(c.rarity) }));
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Converte a raridade textual da fonte para o enum usado no marketplace. */
export function mapRarity(source: string): string {
  const s = source.toLowerCase();
  for (const [needle, rarity] of CARD_RARITY_MAP) {
    if (s.includes(needle)) return rarity;
  }
  return 'common';
}
