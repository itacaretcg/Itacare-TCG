import { decodeHtmlEntities } from './mypStoreParser.js';

export type DeckSection = 'pokemon' | 'trainer' | 'energy' | 'other';

export interface ParsedDeckItem {
  name: string;
  qty: number;
  section: DeckSection;
  setCode: string;
  cardNumber: string;
  imageUrl: string;
  catalogRef: string;
  finish: string;
  isCover: boolean;
  refPrice: number;
}

export interface ParsedDeckResult {
  name: string;
  description: string;
  format: string;
  coverImageUrl: string;
  suggestedPrice: number;
  totalCards: number;
  sourceUrl: string;
  items: ParsedDeckItem[];
  warnings: string[];
}

const MAX_DECK_LINES = 150;
const MAX_DECK_QTY = 60;

const SECTION_HEADER_PATTERNS: Array<{ re: RegExp; section: DeckSection }> = [
  { re: /^(?:pok[eé]mon|b[aá]sico|basic|stage\s*[12]|est[aá]gio\s*[12]|mega|vstar|vmax|gx|ex)\b/i, section: 'pokemon' },
  { re: /^(?:trainer|treinador(?:es)?|apoiador(?:es)?|supporter|item|itens|est[aá]dio|stadium|ferramenta|tool|ace\s*spec)\b/i, section: 'trainer' },
  { re: /^(?:energy|energia(?:s)?)\b/i, section: 'energy' },
];

const BASIC_ENERGY_ALIASES: Array<{ re: RegExp; canonical: string }> = [
  { re: /^(?:basic\s*)?(?:\{p\}|psychic)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?ps[ií]quica(?:\s*b[aá]sica)?$/i, canonical: 'Energia Psíquica' },
  { re: /^(?:basic\s*)?(?:\{g\}|grass)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?(?:planta|grama)(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Grama' },
  { re: /^(?:basic\s*)?(?:\{d\}|darkness|dark)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?(?:escurid[aã]o|noturna|trevas)(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Escuridão' },
  { re: /^(?:basic\s*)?(?:\{r\}|fire)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?fogo(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Fogo' },
  { re: /^(?:basic\s*)?(?:\{w\}|water)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?[aá]gua(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Água' },
  { re: /^(?:basic\s*)?(?:\{l\}|lightning|electric)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?(?:raio|el[eé]trica|rel[aâ]mpago)(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Raio' },
  { re: /^(?:basic\s*)?(?:\{f\}|fighting)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?(?:luta|lutador)(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Luta' },
  { re: /^(?:basic\s*)?(?:\{m\}|metal|steel)\s*energy$|^energia\s*(?:b[aá]sica\s*)?(?:de\s*)?metal(?:\s*b[aá]sica)?$/i, canonical: 'Energia de Metal' },
];

const TRAINER_NAME_HINTS = [
  /\b(?:ultra|nest|great|master|level|heavy|quick|repeat|premier|dusk|luxury|timer|buddy-buddy)\s*ball\b/i,
  /\b(?:ultra|ninho|grande|mestra|pesada|r[aá]pida)\s*bola\b/i,
  /\b(?:transmissor|transceiver|f[aá]brica|factory|hipnotizador|hypnotizer|maca\s+noturna|night\s+stretcher)\b/i,
  /\b(?:substitui[cç][aã]o\s+de\s+energia|energy\s+switch|chave\s+de\s+embaralhamento|scramble\s+switch|switch|troca)\b/i,
  /\b(?:determina[cç][aã]o|determination|pok[eé]\s*(?:tablet|pad|gear|catcher)|rare\s+candy|doce\s+raro)\b/i,
  /\b(?:giovanni|athena|ariana|petrel|pr[oó]ton|proton|apollo|archer|urbano|urbain|taunie|l[ií]lian|lillie)\b/i,
  /\b(?:professor|pesquisa\s+de\s+professores|boss'?s?\s+orders|ordem\s+da\s+chefia|iono|kissera|arven|judge|juiz|jacq|penny|noêmia|nemona|crispin|carmine|kieran|briar|lana)\b/i,
  /\b(?:super\s+rod|super\s+vara|earthen\s+vessel|vaso\s+terrestre|counter\s+catcher|pegador\s+de\s+contra|prime\s+catcher|unfair\s+stamp|maximum\s+belt|hero'?s\s+cape|secret\s+box|sparkling\s+crystal|precious\s+trolley)\b/i,
  /\b(?:poffin|est[aá]dio|stadium|artazon|jamming\s+tower|torre\s+de\s+interfer[eê]ncia|mesagoza|beach\s+court|temple\s+of\s+sinnoh|area\s+zero)\b/i,
  /\b(?:technical\s+machine|m[aá]quina\s+t[eé]cnica|bravery\s+charm|forest\s+seal|rescue\s+board|defiance\s+band|vitality\s+band|exp\.?\s*share)\b/i,
];

const FINISH_TAG_RE = /(?:reverse\s*foil|reverse\s*holo|reverse|foil|holo|full\s*art|alt\s*art|sir|sar|ir|promo|ace\s*spec|master\s*ball|pok[eé]\s*ball|padr[aã]o\s*["']?r["']?)/i;

export function normalizeBasicEnergyName(name: string): { name: string; isBasicEnergy: boolean } {
  const clean = name.trim().replace(/\s+/g, ' ');
  for (const alias of BASIC_ENERGY_ALIASES) {
    if (alias.re.test(clean)) {
      return { name: alias.canonical, isBasicEnergy: true };
    }
  }
  return { name: clean, isBasicEnergy: false };
}

export function inferDeckSection(name: string, hintSection?: DeckSection | null): DeckSection {
  const clean = name.trim();
  const energyNorm = normalizeBasicEnergyName(clean);
  if (energyNorm.isBasicEnergy) return 'energy';
  if (/\b(?:energia|energy)\b/i.test(clean) && !/\b(?:switch|substitui[cç][aã]o|search|busca|retrieval|recupera[cç][aã]o|loto|lotto|sticker|turbo|recycler|reciclador|spinner)\b/i.test(clean)) {
    return 'energy';
  }
  // Se o hint for 'energy' mas o nome claramente NÃO é energia (bug clássico do MYP em cartas novas como Spidops ASC / Hipnotizador ASC), ignora o hint!
  const safeHint = hintSection === 'energy' ? null : hintSection;
  if (safeHint === 'trainer' || safeHint === 'pokemon') {
    // Ainda assim, se o hint veio de 'pokemon' mas o nome bate forte em treinador (ex: listas sem cabeçalho), corrige:
    if (safeHint === 'pokemon' && TRAINER_NAME_HINTS.some((re) => re.test(clean))) {
      return 'trainer';
    }
    return safeHint;
  }
  if (TRAINER_NAME_HINTS.some((re) => re.test(clean))) {
    return 'trainer';
  }
  return 'pokemon';
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePtNumber(raw: string): number {
  const cleaned = raw.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;
  // Formato PT-BR "1.234,56" ou "3,00"
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  const n = Number.parseFloat(normalized);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

/**
 * Parser universal de decklist em texto livre.
 * Aceita formato PTCGL/Limitless (com códigos de set e cabeçalhos), formato MYP (QTD Nome PT-BR),
 * marcadores "3x", tags de acabamento entre parênteses ou após "—"/"-", e todas as variações de Energias Básicas.
 */
export function parseDeckTextList(rawText: string): ParsedDeckResult {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedDeckItem[] = [];
  const warnings: string[] = [];
  let activeHeaderSection: DeckSection | null = null;

  for (const rawLine of lines.slice(0, MAX_DECK_LINES)) {
    // Ignora comentários e linhas decorativas/totais
    if (/^(?:#|\/\/|total\b|main\s*deck\b|sideboard\b|decklist\b)/i.test(rawLine)) continue;

    // Detecta cabeçalhos de seção (ex: "Pokémon: 19", "TREINADORES (28)", "Energy: 13")
    const headerCandidate = rawLine.replace(/[:(\d)\s•\-–—]+$/g, '').trim();
    const matchedHeader = SECTION_HEADER_PATTERNS.find((p) => p.re.test(headerCandidate) && !/^\d+/.test(rawLine));
    if (matchedHeader && rawLine.length <= 40 && !/^\d+\s*x?\s+/i.test(rawLine)) {
      activeHeaderSection = matchedHeader.section;
      continue;
    }

    // Remove marcadores de bullet no início ("• ", "- ", "* ")
    const strippedBullet = rawLine.replace(/^[•*\-–—]+\s*/, '').trim();

    // Extrai quantidade no início: "3x Nome", "3 Nome"
    const qtyMatch = strippedBullet.match(/^(\d{1,2})\s*x?\s+(.+)$/i);
    if (!qtyMatch) {
      warnings.push(`Linha ignorada (sem quantidade): "${rawLine.slice(0, 60)}"`);
      continue;
    }

    const qty = Math.min(MAX_DECK_QTY, Math.max(1, Number.parseInt(qtyMatch[1]!, 10)));
    let rest = qtyMatch[2]!.trim();
    let finish = '';

    // Extrai nota de acabamento após travessão " — ..." ou " - TODAS Reverse..."
    const dashNote = rest.match(/\s+[—–-]\s+(.+)$/);
    if (dashNote && FINISH_TAG_RE.test(dashNote[1]!)) {
      finish = dashNote[1]!.trim().slice(0, 60);
      rest = rest.slice(0, dashNote.index).trim();
    }

    // Extrai nota entre parênteses no final, ex: "(Reverse Foil)" ou "(ACE SPEC)" — preservando "(81/182)" como número
    const parenEnd = rest.match(/\s*\(([^)]+)\)\s*$/);
    if (parenEnd && !/^\d+(?:\/\d+)?$/.test(parenEnd[1]!.trim())) {
      const tagText = parenEnd[1]!.trim();
      if (FINISH_TAG_RE.test(tagText)) {
        finish = finish ? `${finish} · ${tagText}`.slice(0, 60) : tagText.slice(0, 60);
      }
      rest = rest.slice(0, parenEnd.index).trim();
    }

    // Extrai código de coleção + número no final:
    // Ex: "DRI 81", "DRI (81/182)", "ASC 018/217", "SV_Energy (9)", "SVE 5"
    let setCode = '';
    let cardNumber = '';
    const setNumMatch = rest.match(/\s+([A-Z]{2,5}(?:_[A-Za-z]+)?)\s+\(?(\d{1,3}(?:\/\d{1,3})?)\)?\s*$/);
    if (setNumMatch) {
      setCode = setNumMatch[1]!.trim();
      cardNumber = setNumMatch[2]!.trim();
      rest = rest.slice(0, setNumMatch.index).trim();
    }

    if (!rest) continue;

    const normEnergy = normalizeBasicEnergyName(rest);
    const finalName = normEnergy.isBasicEnergy ? normEnergy.name : rest;
    const section = inferDeckSection(finalName, activeHeaderSection);

    // Mescla duplicatas idênticas (mesmo nome + setCode + finish)
    const existing = items.find(
      (it) =>
        it.name.toLowerCase() === finalName.toLowerCase() &&
        it.setCode.toLowerCase() === setCode.toLowerCase() &&
        it.finish.toLowerCase() === finish.toLowerCase(),
    );
    if (existing) {
      existing.qty = Math.min(MAX_DECK_QTY, existing.qty + qty);
    } else {
      items.push({
        name: finalName.slice(0, 120),
        qty,
        section,
        setCode: setCode.slice(0, 20),
        cardNumber: cardNumber.slice(0, 20),
        imageUrl: '',
        catalogRef: '',
        finish,
        isCover: false,
        refPrice: 0,
      });
    }
  }

  // Define 1ª carta de Pokémon (ou 1ª carta geral) como capa sugerida
  const firstCover = items.find((i) => i.section === 'pokemon') ?? items[0];
  if (firstCover) firstCover.isCover = true;

  const totalCards = items.reduce((acc, it) => acc + it.qty, 0);

  return {
    name: '',
    description: '',
    format: 'Standard',
    coverImageUrl: '',
    suggestedPrice: 0,
    totalCards,
    sourceUrl: '',
    items,
    warnings,
  };
}

/**
 * Valida e normaliza uma URL pública de deck no MYP Cards (anti-SSRF estrito).
 * Aceita apenas https://mypcards.com/... ou https://www.mypcards.com/...
 */
export function parseMypDeckUrl(rawInput: string): string | null {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 400 || /\s/.test(trimmed) || trimmed.includes('..') || trimmed.includes('\\')) {
    return null;
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'mypcards.com' && host !== 'www.mypcards.com') return null;
  if (parsed.port) return null;

  // Aceita URLs de produto deck (/outros/produto/<id>/...) ou página de deck (/<game>/deck/...)
  const pathname = parsed.pathname.replace(/\/+$/, '');
  const validPath =
    /^\/outros\/produto\/\d+(?:\/[a-zA-Z0-9._-]+)?$/i.test(pathname) ||
    /^\/[a-z0-9-]+\/deck\/\d+(?:\/[a-zA-Z0-9._-]+)?$/i.test(pathname);
  if (!validPath) return null;

  return `https://mypcards.com${pathname}`;
}

function normalizeMypCardImage(rawUrl: string): string {
  const clean = decodeHtmlEntities(rawUrl || '').trim();
  if (!clean) return '';
  if (!clean.startsWith('https://img.mypcards.com/')) return '';
  // Usa a versão maior (sem _thumb) quando disponível — mesmo padrão do mypStoreParser
  return clean.replace(/_thumb(\.(?:jpg|jpeg|png|webp))$/i, '$1');
}

function parseMypCardLabel(rawText: string): { name: string; setCode: string; cardNumber: string } {
  const clean = rawText.replace(/\s+/g, ' ').trim();
  // Ex: "Mewtwo ex da Equipe Rocket DRI (81/182)" ou "Energia de Grama SV_Energy (9)"
  const m = clean.match(/^(.+?)\s+([A-Z0-9_]{2,14})\s+\((\d{1,4}(?:\/\d{1,4})?)\)\s*$/i);
  if (m) {
    return {
      name: m[1]!.trim(),
      setCode: m[2]!.trim(),
      cardNumber: m[3]!.trim(),
    };
  }
  return { name: clean, setCode: '', cardNumber: '' };
}

/**
 * Extrai todos os dados de um deck público do MYP Cards a partir do HTML da página.
 * Corrige automaticamente o bug de agrupamento do MYP (cartas novas jogadas em "Energia Básica").
 */
export function parseMypDeckHtml(html: string, sourceUrl = ''): ParsedDeckResult {
  const warnings: string[] = [];

  // Título (<h1 id="nome"> ou og:title)
  const h1Match = html.match(/<h1[^>]*id=["']nome["'][^>]*>([\s\S]*?)<\/h1>/i);
  const ogTitleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  let name = h1Match ? stripTags(h1Match[1]!) : ogTitleMatch ? decodeHtmlEntities(ogTitleMatch[1]!).split('|')[0]!.trim() : '';
  name = name.slice(0, 120);

  // Descrição (<dd class="article-editor">)
  const descMatch = html.match(/<dd[^>]*class=["'][^"']*article-editor[^"']*["'][^>]*>([\s\S]*?)<\/dd>/i);
  const description = descMatch ? stripTags(descMatch[1]!).slice(0, 2000) : '';

  // Capa oficial (<img id="imagem-principal"> ou og:image)
  const mainImgMatch =
    html.match(/<img[^>]*id=["']imagem-principal["'][^>]*src=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  const coverImageUrl = mainImgMatch ? normalizeMypCardImage(mainImgMatch[1]!) : '';

  // Preço sugerido no data-share ("por R$100,00") ou soma das cartas
  let suggestedPrice = 0;
  const sharePriceMatch = html.match(/por\s+R\$\s*([\d.,]+)/i);
  if (sharePriceMatch) {
    suggestedPrice = parsePtNumber(sharePriceMatch[1]!);
  }

  // Isola o bloco da decklist (<div class="deck-lista"> ... até o fechamento/seção seguinte)
  const deckListStart = html.indexOf('class="deck-lista"');
  const deckArea = deckListStart !== -1 ? html.slice(deckListStart, deckListStart + 120_000) : html;

  // Tokeniza em ordem: labels de grupo (<label>...</label>) e links de carta (<a ... class="deck-card-link-...">...</a>)
  const tokenRe = /<label>([\s\S]*?)<\/label>|<a\b([^>]*class=["'][^"']*deck-card-link-[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi;
  let currentGroupSection: DeckSection | null = null;
  const items: ParsedDeckItem[] = [];
  let sumRefPrice = 0;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(deckArea)) !== null) {
    if (match[1] !== undefined) {
      const labelText = stripTags(match[1]).replace(/\(.*?\)/g, '').trim();
      const matchedSection = SECTION_HEADER_PATTERNS.find((p) => p.re.test(labelText));
      currentGroupSection = matchedSection ? matchedSection.section : null;
      continue;
    }

    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';

    const qtyMatch = inner.match(/<span[^>]*class=["'][^"']*qtd-card[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const descCardMatch = inner.match(/<span[^>]*class=["'][^"']*descricao-card[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    if (!descCardMatch) continue;

    const qty = Math.min(MAX_DECK_QTY, Math.max(1, Number.parseInt(stripTags(qtyMatch?.[1] ?? '1'), 10) || 1));
    const parsedLabel = parseMypCardLabel(stripTags(descCardMatch[1]!));
    if (!parsedLabel.name) continue;

    const imgAttr = attrs.match(/data-imgproduto=["']([^"']+)["']/i);
    const medPriceAttr = attrs.match(/data-preco-mediana=["']([^"']+)["']/i);
    const minPriceAttr = attrs.match(/data-preco-menor=["']([^"']+)["']/i);

    const imageUrl = imgAttr ? normalizeMypCardImage(imgAttr[1]!) : '';
    const refPrice = parsePtNumber(medPriceAttr?.[1] ?? minPriceAttr?.[1] ?? '0');
    sumRefPrice += refPrice * qty;

    const section = inferDeckSection(parsedLabel.name, currentGroupSection);

    items.push({
      name: parsedLabel.name.slice(0, 120),
      qty,
      section,
      setCode: parsedLabel.setCode.slice(0, 20),
      cardNumber: parsedLabel.cardNumber.slice(0, 20),
      imageUrl,
      catalogRef: '',
      finish: '',
      isCover: false,
      refPrice,
    });
  }

  // Marca a carta de capa: tenta bater com coverImageUrl; senão, 1º Pokémon
  const coverFileName = coverImageUrl.split('/').pop()?.toLowerCase() ?? '';
  let matchedCover: ParsedDeckItem | undefined;
  if (coverFileName) {
    matchedCover = items.find((it) => it.imageUrl && it.imageUrl.toLowerCase().includes(coverFileName));
  }
  if (!matchedCover) {
    matchedCover = items.find((it) => it.section === 'pokemon') ?? items[0];
  }
  if (matchedCover) {
    matchedCover.isCover = true;
  }

  const totalCards = items.reduce((acc, it) => acc + it.qty, 0);
  if (!suggestedPrice && sumRefPrice > 0) {
    suggestedPrice = Math.round(sumRefPrice * 100) / 100;
  }

  if (items.length === 0) {
    warnings.push('Nenhuma carta encontrada nessa página do MYP. Confirme se o link é de um Deck público com decklist visível.');
  }

  return {
    name,
    description,
    format: 'Standard',
    coverImageUrl: coverImageUrl || matchedCover?.imageUrl || '',
    suggestedPrice,
    totalCards,
    sourceUrl,
    items,
    warnings,
  };
}
