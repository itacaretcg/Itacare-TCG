import {
  GAME_IDS,
  type CardVariant,
  type Condition,
  type GameId,
  type Language,
} from './data.js';

export interface ParsedMypSingle {
  mypStockKey: string;
  mypProductId: string;
  mypCardCode: string;
  mypUrl: string;
  game: GameId;
  name: string;
  originalName: string;
  setName: string;
  editionCode: string;
  cardNumber: string;
  condition: Condition;
  cardLanguage: '' | Language;
  variant: CardVariant;
  imageUrl: string;
  imageZoomUrl: string;
  catalogRef: string;
  mypPrice: number;
  mypStock: number;
}

export interface ParsedMypStorePageResult {
  items: ParsedMypSingle[];
  skippedNonSingles: number;
  skippedNoImage: number;
  hasMore: boolean;
}

const VALID_GAME_SET = new Set<string>(GAME_IDS);

const RESERVED_SEGMENTS = new Set<string>([
  ...GAME_IDS,
  'api',
  'login',
  'logout',
  'cadastro',
  'acesso-api',
  'produto',
  'produtos',
  'carrinho',
  'checkout',
  'busca',
  'buscar',
  'colecoes',
  'edicoes',
  'usuario',
  'usuarios',
  'conta',
  'ajuda',
  'contato',
  'sobre',
  'termos',
  'privacidade',
  'avaliacao',
  'mensagem',
  'desejos',
  'cdn-cgi',
  'assets',
  'img',
  'js',
  'css',
  'flags',
]);

const USERNAME_RE = /^[a-zA-Z0-9._-]{2,50}$/;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(raw: string): string {
  if (!raw) return '';
  return raw.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (body.startsWith('#')) {
      const code = parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? full;
  });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Valida e extrai o username público de uma loja no MYP Cards.
 * Anti-SSRF estrito: aceita apenas username puro ou URL cujo hostname seja exatamente
 * mypcards.com ou www.mypcards.com.
 */
export function parseMypUsername(input: string): string | null {
  if (typeof input !== 'string') return null;
  let trimmed = input.trim();
  if (!trimmed) return null;

  // Rejeita path traversal, backslashes ou espaços internos
  if (trimmed.includes('..') || trimmed.includes('\\') || /\s/.test(trimmed)) return null;

  let candidate: string;
  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(?:www\.)?mypcards\.com(?:\/|$)/i.test(trimmed) ||
    trimmed.includes('/') ||
    trimmed.includes(':');

  if (looksLikeUrl) {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(withProtocol);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'mypcards.com' && host !== 'www.mypcards.com') return null;
    if (parsed.port) return null;

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;
    try {
      candidate = decodeURIComponent(segments[0]!).trim();
    } catch {
      return null;
    }
  } else {
    candidate = trimmed.replace(/^@+/, '');
  }

  if (!USERNAME_RE.test(candidate)) return null;
  const normalized = candidate.toLowerCase();
  if (RESERVED_SEGMENTS.has(normalized)) return null;
  return normalized;
}

export function hasSellerProfileHeader(html: string): boolean {
  if (!html) return false;
  return /class="[^"]*\bnome-vendedor\b[^"]*"/i.test(html);
}

function normalizeGameSlug(raw: string): GameId | null {
  const lower = raw.toLowerCase().trim();
  if (VALID_GAME_SET.has(lower)) return lower as GameId;
  if (lower === 'mtg') return 'magic';
  if (lower === 'ygo') return 'yugioh';
  if (lower === 'op') return 'onepiece';
  if (lower === 'dbs') return 'dbsfusion';
  if (lower === 'swu') return 'swunlimited';
  return null;
}

export function extractSellerGames(html: string, username: string): GameId[] {
  const found: GameId[] = [];
  const seen = new Set<GameId>();
  const addGame = (g: GameId | null) => {
    if (g && !seen.has(g)) {
      seen.add(g);
      found.push(g);
    }
  };

  const escapedUser = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const linkRe = new RegExp(`href="\\/${escapedUser}\\/([a-z0-9_-]+)(?:[?"#]|")`, 'gi');
  for (const m of html.matchAll(linkRe)) {
    const seg = (m[1] || '').toLowerCase();
    if (seg === 'avaliacao' || seg === 'mensagem' || seg === 'desejos') continue;
    addGame(normalizeGameSlug(seg));
  }

  // Fallback: inferir jogo pelos cards já renderizados na página inicial
  if (found.length === 0) {
    for (const m of html.matchAll(/href="\/([a-z0-9_-]+)\/produto\/\d+\//gi)) {
      addGame(normalizeGameSlug(m[1] || ''));
    }
  }
  if (found.length === 0) {
    for (const m of html.matchAll(/data-ga-item-id="([a-z0-9-]+)_/gi)) {
      addGame(normalizeGameSlug(m[1] || ''));
    }
  }

  return found;
}

function parseBrlPrice(raw: string): number | null {
  const cleaned = decodeHtmlEntities(raw)
    .replace(/\u00a0/g, ' ')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

function mapCondition(qualHtml: string): Condition {
  const titles = [...qualHtml.matchAll(/title="([^"]+)"/gi)].map((m) => decodeHtmlEntities(m[1] || '').toUpperCase());
  const text = stripTags(qualHtml).toUpperCase();
  const haystack = `${titles.join(' ')} ${text}`;

  if (/\bDM\b|\bDMG\b|DANIFICADA|\bD\s*-/.test(haystack)) return 'DMG';
  if (/\bHP\b|MUITO JOGADA|HEAVILY/.test(haystack)) return 'HP';
  if (/\bMP\b|MODERADAMENTE|MODERATELY/.test(haystack)) return 'MP';
  if (/\bSP\b|\bLP\b|POUCO JOGADA|SLIGHTLY|LIGHTLY/.test(haystack)) return 'LP';
  return 'NM';
}

function mapLanguage(qualHtml: string): '' | Language {
  const lower = decodeHtmlEntities(qualHtml).toLowerCase();
  if (lower.includes('portugu') || lower.includes('/br.svg') || lower.includes('/pt.svg')) return 'pt';
  if (lower.includes('ingl') || lower.includes('english') || lower.includes('/us.svg') || lower.includes('/gb.svg')) return 'en';
  if (lower.includes('japon') || lower.includes('japan') || lower.includes('/jp.svg')) return 'jp';
  return '';
}

function mapVariant(qualHtml: string): CardVariant {
  const titles = [...qualHtml.matchAll(/title="([^"]+)"/gi)].map((m) => decodeHtmlEntities(m[1] || '').toLowerCase());
  const resumoVersions = [...qualHtml.matchAll(/"versao"\s*:\s*"([^"]+)"/gi)].map((m) =>
    decodeHtmlEntities(m[1] || '').toLowerCase(),
  );
  const text = stripTags(qualHtml).toLowerCase();
  const hay = `${resumoVersions.join(' ')} ${titles.join(' ')} ${text}`;

  if (hay.includes('master ball') || hay.includes('masterball')) return 'master_ball';
  if (hay.includes('poké ball') || hay.includes('poke ball') || hay.includes('pokeball') || hay.includes('pokébola') || hay.includes('pokebola')) return 'poke_ball';
  if (hay.includes('dusk ball') || hay.includes('duskball')) return 'dusk_ball';
  if (hay.includes('friend ball') || hay.includes('friendball')) return 'friend_ball';
  if (hay.includes('energy symbol')) return 'energy_symbol';
  if (hay.includes('reverse foil') || hay.includes('reverse holo') || /\breverse\b/.test(hay)) return 'reverse_holo';
  if (/\bfoil\b|\bholo\b|hologr[aá]fic/.test(hay)) return 'foil';
  return 'normal';
}

function toMypSlug(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(?:mega|dark|light|shadow)\s+/i, '')
    .replace(/\s+(ex|gx|v|vmax|vstar|v-astro|prime|break|gl)\s*$/i, '')
    .trim();
  const firstWord = (normalized.split(/\s+/)[0] || normalized)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  return firstWord || 'card';
}

function buildCatalogRef(game: GameId, mypProductId: string, mypCardCode: string, slugBase: string): string {
  if (!mypProductId) {
    return mypCardCode ? `card:myp:${game}__${mypCardCode}` : '';
  }
  const slug = toMypSlug(slugBase);
  if (game === 'pokemon') return `card:myp:${slug}__${mypProductId}`;
  return `card:myp:${game}__${encodeURIComponent(slug)}__${mypProductId}`;
}

function extractCardNumber(rawTitle: string, mypCardCode: string): string {
  if (mypCardCode) {
    const parts = mypCardCode.split('_');
    if (parts.length >= 3) {
      const tail = parts.slice(2).join('_').trim();
      if (tail) return tail;
    }
  }
  const paren = rawTitle.match(/\(([^()]{1,25})\)\s*$/);
  return paren ? paren[1]!.trim() : '';
}

function cleanCardName(rawTitle: string): string {
  return rawTitle
    .replace(/\s*\([^()]{1,25}\)\s*$/, '')
    .replace(/\s+-\s+\d+\/\d+\s*$/, '')
    .trim();
}

function upgradeThumbUrl(imageUrl: string): string {
  if (!imageUrl) return '';
  if (/_thumb(\.[a-z0-9]+)$/i.test(imageUrl)) {
    return imageUrl.replace(/_thumb(\.[a-z0-9]+)$/i, '$1');
  }
  return imageUrl;
}

export function parseMypStorePage(html: string, fallbackGame: GameId): ParsedMypStorePageResult {
  const items: ParsedMypSingle[] = [];
  let skippedNonSingles = 0;
  let skippedNoImage = 0;

  if (!html) {
    return { items, skippedNonSingles, skippedNoImage, hasMore: false };
  }

  const blocks = html.split(/<li\s+class="[^"]*\bstream-item\b[^"]*"/i).slice(1);
  const totalRawBlocks = blocks.length;

  for (const rawBlock of blocks) {
    const endIdx = rawBlock.indexOf('</li>');
    const block = endIdx > -1 ? rawBlock.slice(0, endIdx) : rawBlock;

    const mypStockKey = (block.match(/data-key="([^"]+)"/i) || [])[1]?.trim() || '';
    if (!mypStockKey) continue;

    const mypCardCode = (block.match(/data-ga-item-id="([^"]+)"/i) || [])[1]?.trim() || '';
    const mypProductId =
      (block.match(/data-id="(\d+)"/i) || [])[1]?.trim() ||
      (block.match(/\/produto\/(\d+)\//i) || [])[1]?.trim() ||
      '';
    const mypUrl = (block.match(/class="card-img-link"[^>]*href="([^"]+)"/i) || [])[1]?.trim() || '';

    const hasEdition = /class="[^"]*\bcard-edicao\b[^"]*"/i.test(block);
    const qualMatch = block.match(/<div\s+class="[^"]*\bcard-qualidade\b[^"]*"[^>]*>([\s\S]*?)<div\s+class="[^"]*\bcard-estatistica\b/i);
    const hasQuality = Boolean(qualMatch);

    // Filtro de single card: selados/acessórios no MYP não possuem edição + qualidade de carta
    if (!hasEdition && !hasQuality) {
      skippedNonSingles++;
      continue;
    }

    const imgSrc = (block.match(/class="[^"]*\bcard-thumb\b[^"]*"[^>]*src="([^"]+)"/i) ||
      block.match(/src="([^"]+)"[^>]*class="[^"]*\bcard-thumb\b[^"]*"/i) ||
      [])[1]?.trim() || '';

    if (!imgSrc || imgSrc.includes('carta-nao-encontrada')) {
      skippedNoImage++;
      continue;
    }

    const h3Raw = stripTags((block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || '');
    if (!h3Raw) {
      skippedNonSingles++;
      continue;
    }

    const originalName = stripTags((block.match(/class="[^"]*\bnome-original\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '');
    const edMatch = block.match(/<span\s+class="[^"]*\bcard-edicao\b[^"]*"([^>]*)>([\s\S]*?)<\/span>/i);
    const editionCode = edMatch ? stripTags(edMatch[2] || '') : '';
    const edTitleAttr = edMatch ? (edMatch[1]!.match(/title="([^"]*)"/i) || [])[1] || '' : '';
    const setName = decodeHtmlEntities(edTitleAttr).trim() || editionCode;

    const qualHtml = qualMatch ? qualMatch[1]! : '';
    const condition = mapCondition(qualHtml);
    const cardLanguage = mapLanguage(qualHtml);
    const variant = mapVariant(qualHtml);

    const qtyRaw = (block.match(/class="[^"]*\bquantidade-num\b[^"]*"[^>]*>(\d+)<\/span>/i) || [])[1];
    const mypStock = qtyRaw ? Math.max(0, Number.parseInt(qtyRaw, 10)) : 1;

    const priceRaw = (block.match(/class="[^"]*\bcard-preco\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '';
    const mypPrice = parseBrlPrice(priceRaw);
    if (mypPrice === null) continue;

    // Inferir game pelo link/code se disponível, senão fallbackGame
    const gameFromUrl = normalizeGameSlug((mypUrl.match(/^\/([a-z0-9_-]+)\/produto\//i) || [])[1] || '');
    const gameFromCode = normalizeGameSlug(mypCardCode.split('_')[0] || '');
    const game: GameId = gameFromUrl || gameFromCode || fallbackGame;

    const name = cleanCardName(h3Raw) || h3Raw;
    const cardNumber = extractCardNumber(h3Raw, mypCardCode);
    const imageZoomUrl = upgradeThumbUrl(imgSrc);
    const catalogRef = buildCatalogRef(game, mypProductId, mypCardCode, originalName || name);

    items.push({
      mypStockKey,
      mypProductId,
      mypCardCode,
      mypUrl,
      game,
      name,
      originalName,
      setName,
      editionCode,
      cardNumber,
      condition,
      cardLanguage,
      variant,
      imageUrl: imgSrc,
      imageZoomUrl,
      catalogRef,
      mypPrice,
      mypStock,
    });
  }

  const hasLoadMoreBtn = /id=["']btn-carregar-mais-itens["']/i.test(html);
  const hasMore = hasLoadMoreBtn && totalRawBlocks >= 20;

  return { items, skippedNonSingles, skippedNoImage, hasMore };
}
