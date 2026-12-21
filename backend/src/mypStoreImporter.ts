import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MypArchivedItem, Product, Seller } from './models.js';
import type { CardVariant, Condition, GameId, Language, MypSyncState } from './data.js';
import {
  extractSellerGames,
  hasSellerProfileHeader,
  parseMypStorePage,
  parseMypUsername,
  type ParsedMypSingle,
} from './mypStoreParser.js';

const MYP_BASE_URL = 'https://mypcards.com';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IMPERSONATE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const PAGE_DELAY_MS = 400;
const MAX_PAGES_PER_GAME = 100;
const MAX_TOTAL_ITEMS = 5000;
const MAX_REDIRECT_HOPS = 3;
const CURL_TIMEOUT_MS = 12_000;
const CURL_MAX_BUFFER = 15 * 1024 * 1024;

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const IMPERSONATE_BIN =
  [
    path.resolve(MODULE_DIR, '..', 'bin', 'curl-impersonate-chrome'),
    path.resolve(process.cwd(), 'bin', 'curl-impersonate-chrome'),
  ].find((p) => fs.existsSync(p)) ?? '';
const CURL_IMPERSONATE_AVAILABLE = Boolean(IMPERSONATE_BIN);
const MYP_CURL_BIN = CURL_IMPERSONATE_AVAILABLE
  ? IMPERSONATE_BIN
  : process.platform === 'win32'
    ? 'curl.exe'
    : 'curl';

function getMypProxyCurlArgs(): string[] {
  const host = process.env.MYP_PROXY_HOST?.trim() || '';
  const port = process.env.MYP_PROXY_PORT?.trim() || '';
  const user = process.env.MYP_PROXY_USER?.trim() || '';
  const pass = process.env.MYP_PROXY_PASS?.trim() || '';
  if (!host || !port || !user || !pass) return [];
  return ['-x', `${host}:${port}`, '-U', `${user}:${pass}`];
}

function getMypImpersonateArgs(): string[] {
  if (!CURL_IMPERSONATE_AVAILABLE) return [];
  return [
    '--ciphers',
    'TLS_AES_128_GCM_SHA256,TLS_AES_256_GCM_SHA384,TLS_CHACHA20_POLY1305_SHA256,ECDHE-ECDSA-AES128-GCM-SHA256,ECDHE-RSA-AES128-GCM-SHA256,ECDHE-ECDSA-AES256-GCM-SHA384,ECDHE-RSA-AES256-GCM-SHA384,ECDHE-ECDSA-CHACHA20_POLY1305,ECDHE-RSA-CHACHA20_POLY1305,ECDHE-RSA-AES128-SHA,ECDHE-RSA-AES256-SHA,AES128-GCM-SHA256,AES256-GCM-SHA384,AES128-SHA,AES256-SHA',
    '--http2',
    '--http2-no-server-push',
    '--tlsv1.2',
    '--alps',
    '--tls-permute-extensions',
    '--cert-compression',
    'brotli',
    '-H',
    'sec-ch-ua: "Chromium";v="116", "Not)A;Brand";v="24", "Google Chrome";v="116"',
    '-H',
    'sec-ch-ua-mobile: ?0',
    '-H',
    'sec-ch-ua-platform: "Windows"',
  ];
}

/**
 * Parseia saída bruta de `curl -i` (sem `-L`), ignorando blocos intermediários como
 * `HTTP/1.1 200 Connection established` (proxy CONNECT) ou `HTTP/1.1 100 Continue`.
 */
export function parseCurlHttpResponse(raw: string): {
  status: number;
  location: string | null;
  body: string;
} {
  let rest = raw;
  let status = 0;
  let location: string | null = null;

  while (rest.startsWith('HTTP/')) {
    const crlfIdx = rest.indexOf('\r\n\r\n');
    const lfIdx = rest.indexOf('\n\n');
    let sepIdx = -1;
    let sepLen = 0;
    if (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx < lfIdx)) {
      sepIdx = crlfIdx;
      sepLen = 4;
    } else if (lfIdx !== -1) {
      sepIdx = lfIdx;
      sepLen = 2;
    }
    if (sepIdx === -1) break;

    const headerBlock = rest.slice(0, sepIdx);
    const lines = headerBlock.split(/\r?\n/);
    const statusLine = lines[0] || '';
    const m = statusLine.match(/^HTTP\/[0-9.]+\s+(\d{3})(?:\s+(.*))?$/i);
    const parsedStatus = m ? Number.parseInt(m[1]!, 10) : 0;
    const statusText = (m?.[2] || '').toLowerCase();

    rest = rest.slice(sepIdx + sepLen);

    // Bloco intermediário de túnel proxy CONNECT ou 1xx Continue — segue pro bloco HTTP real
    const isProxyConnect = parsedStatus === 200 && statusText.includes('connection established');
    if (isProxyConnect || (parsedStatus >= 100 && parsedStatus < 200)) {
      continue;
    }

    status = parsedStatus;
    location = null;
    for (let i = 1; i < lines.length; i++) {
      const colon = lines[i]!.indexOf(':');
      if (colon === -1) continue;
      const name = lines[i]!.slice(0, colon).trim().toLowerCase();
      if (name === 'location') {
        location = lines[i]!.slice(colon + 1).trim();
      }
    }
    break;
  }

  return { status, location, body: rest };
}

/**
 * O Cloudflare do MYP Cards bloqueia com 403 o fingerprint TLS/HTTP2 do `fetch` nativo do Node
 * (mesmo comportamento documentado no app irmão poke-folio). Usar `curl` via `execFile` (sem
 * shell, sem `-L` e com validação anti-SSRF prévia) passa com HTTP 200 preservando os redirects
 * manuais validados pelo `fetchMypHtml`.
 */
async function curlMypFetcher(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (!isAllowedMypUrl(url)) {
    throw new Error('URL de destino inválida para o MYP Cards.');
  }

  const signal = init?.signal ?? undefined;
  if (signal?.aborted) {
    throw new Error('Sincronização cancelada.');
  }

  const args: string[] = [
    '-sS',
    '-i',
    '--compressed',
    '--max-time',
    String(Math.ceil(CURL_TIMEOUT_MS / 1000)),
    ...getMypImpersonateArgs(),
    '-A',
    CURL_IMPERSONATE_AVAILABLE ? IMPERSONATE_UA : BROWSER_UA,
    '-H',
    'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    '-H',
    'Accept-Language: pt-BR,pt;q=0.9,en;q=0.8',
    '-H',
    'Referer: https://mypcards.com/',
    ...getMypProxyCurlArgs(),
    '--',
    url,
  ];

  const stdout = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const child = execFile(
      MYP_CURL_BIN,
      args,
      {
        encoding: 'utf8',
        maxBuffer: CURL_MAX_BUFFER,
        windowsHide: true,
      },
      (err, out, stderr) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        signal?.removeEventListener('abort', onAbort);
        if (err) {
          if (signal?.aborted) return reject(new Error('Sincronização cancelada.'));
          const detail = String(stderr || err.message || '').replace(/(-U\s+)\S+/g, '$1[REDACTED]');
          const isProxyQuotaOrAuth = /CONNECT tunnel failed,\s*response\s*(402|407)/i.test(detail);
          console.error(
            `[mypStoreImporter] Falha no curl ao acessar MYP (${isProxyQuotaOrAuth ? 'proxy 402/407' : 'rede/curl'}):`,
            detail.slice(0, 240),
          );
          return reject(
            new Error(
              isProxyQuotaOrAuth
                ? 'Serviço de importação do MYP Cards temporariamente indisponível. Tente novamente mais tarde ou acione o suporte.'
                : 'Falha ao conectar no MYP Cards. Tente novamente em instantes.',
            ),
          );
        }
        resolve(out);
      },
    );

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      try {
        child.kill();
      } catch {
        // ignore
      }
      reject(new Error('Sincronização cancelada.'));
    };

    const hardTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      try {
        child.kill();
      } catch {
        // ignore
      }
      reject(new Error('Tempo limite esgotado ao acessar o MYP Cards.'));
    }, CURL_TIMEOUT_MS + 2500);

    signal?.addEventListener('abort', onAbort, { once: true });
  });

  const parsed = parseCurlHttpResponse(stdout);
  if (!parsed.status) {
    throw new Error('Resposta inválida recebida do MYP Cards.');
  }

  const headers = new Headers();
  if (parsed.location) headers.set('location', parsed.location);
  const body = parsed.status === 204 || parsed.status === 304 ? null : parsed.body;
  return new Response(body, { status: parsed.status, headers });
}

const activeSyncControllers = new Map<string, AbortController>();

export function isSellerSyncInProgress(sellerId: string): boolean {
  return activeSyncControllers.has(sellerId);
}

export function abortSellerSync(sellerId: string): void {
  const ctrl = activeSyncControllers.get(sellerId);
  if (ctrl && !ctrl.signal.aborted) {
    ctrl.abort();
  }
}

export function isAllowedMypUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.port) return false;
  const host = parsed.hostname.toLowerCase();
  return host === 'mypcards.com' || host === 'www.mypcards.com';
}

export interface ExistingArchiveSnapshot {
  id: string;
  mypStockKey: string;
  mypPrice: number;
  mypStock: number;
  customPrice: number;
  customStock: number;
  syncState: MypSyncState;
  publishedProductId: string | null;
  publishedPrice: number | null;
  publishedStock: number | null;
  publishedStatus?: string | null;
  publishedSoldCount?: number | null;
}

export interface ExistingStoreProduct {
  id: string;
  name: string;
  game: GameId;
  setName?: string;
  cardNumber: string;
  condition: Condition;
  cardLanguage: '' | Language;
  variant: CardVariant;
  catalogRef: string;
  mypStockKey?: string | null;
  imageUrl?: string;
  imageZoomUrl?: string;
  price: number;
  stock: number;
  status: string;
  soldCount: number;
}

export interface DiffInsertItem {
  item: ParsedMypSingle;
  customPrice: number;
  customStock: number;
  syncState: MypSyncState;
  publishedProductId?: string | null;
  publishedPrice?: number | null;
  publishedStock?: number | null;
}

export interface DiffUpdateItem {
  id: string;
  item: ParsedMypSingle;
  customPrice: number;
  customStock: number;
  syncState: MypSyncState;
  clearPublishedRef?: boolean;
  publishedProductId?: string | null;
  publishedPrice?: number | null;
  publishedStock?: number | null;
}

export interface DiffPlan {
  toInsert: DiffInsertItem[];
  toUpdate: DiffUpdateItem[];
  toMarkRemovedIds: string[];
  toDeleteIds: string[];
  newlyLinkedProducts: { productId: string; mypStockKey: string; hadMypStockKey: boolean }[];
  counts: {
    novas: number;
    alteradas: number;
    iguais: number;
    removidas: number;
    jaNaLoja: number;
    newStockUnits: number;
  };
}

export type SyncProgressEvent =
  | { type: 'start'; mypUsername: string; games: GameId[] }
  | { type: 'progress'; game: GameId; page: number; foundCount: number }
  | { type: 'game_done'; game: GameId; count: number }
  | { type: 'done'; summary: SyncSummary }
  | { type: 'error'; message: string };

export interface SyncSummary {
  mypUsername: string;
  totalFound: number;
  novas: number;
  alteradas: number;
  iguais: number;
  removidas: number;
  jaNaLoja: number;
  newStockUnits: number;
  skippedNonSingles: number;
  skippedNoImage: number;
  games: { game: GameId; count: number }[];
}

const sameNum = (a: number | null | undefined, b: number) =>
  typeof a === 'number' && Math.abs(a - b) < 0.005;

/**
 * Detecta quando a diferença (mypStock > storeStock) NÃO é adição de estoque no MYP,
 * mas sim venda (parcial ou total) no Itacaré que o vendedor ainda não baixou lá no MYP.
 */
function isPendingMypDeductionFromItacareSale(params: {
  storeStock: number;
  storeSoldCount: number;
  mypStock: number;
  prevMypStock?: number;
}): boolean {
  const { storeStock, storeSoldCount, mypStock, prevMypStock } = params;
  if (storeSoldCount <= 0) return false;
  if (mypStock <= storeStock) return false;
  if (typeof prevMypStock === 'number' && mypStock <= prevMypStock) return true;
  return storeStock + storeSoldCount >= mypStock;
}

function isMypOriginatedProduct(prod: ExistingStoreProduct): boolean {
  return Boolean(prod.mypStockKey?.trim()) || (prod.catalogRef || '').startsWith('card:myp:');
}

function normCardText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normCardNumber(raw: string): { full: string; num: string; hasSlash: boolean } {
  const cleaned = (raw || '').trim().toLowerCase().replace(/^#/, '');
  if (!cleaned) return { full: '', num: '', hasSlash: false };
  const slashIdx = cleaned.indexOf('/');
  if (slashIdx > -1) {
    const left = cleaned.slice(0, slashIdx).replace(/^0+(?=\d)/, '').trim();
    const right = cleaned.slice(slashIdx + 1).replace(/^0+(?=\d)/, '').trim();
    return { full: `${left}/${right}`, num: left, hasSlash: true };
  }
  const num = cleaned.replace(/^0+(?=\d)/, '').trim();
  return { full: num, num, hasSlash: false };
}

function pickBestCandidate(candidates: ExistingStoreProduct[]): ExistingStoreProduct | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    const aLive = a.status === 'ativo' && a.stock > 0 ? 2 : a.stock > 0 ? 1 : 0;
    const bLive = b.status === 'ativo' && b.stock > 0 ? 2 : b.stock > 0 ? 1 : 0;
    return bLive - aLive;
  });
  return sorted[0]!;
}

/**
 * Tenta reconhecer se uma carta lida no MYP já existe na loja do vendedor no Itacaré TCG
 * (mesmo que tenha sido importada antes deste arquivo existir ou após desvincular/revincular).
 */
export function matchMypItemToProduct(
  item: ParsedMypSingle,
  products: ExistingStoreProduct[],
  claimedIds: Set<string>,
): ExistingStoreProduct | null {
  const available = products.filter((p) => !claimedIds.has(p.id));
  if (available.length === 0) return null;

  // 1. Chave única exata do MYP
  const byKey = available.filter((p) => p.mypStockKey && p.mypStockKey === item.mypStockKey);
  if (byKey.length > 0) return pickBestCandidate(byKey);

  const langOk = (pLang: string, iLang: string) => !pLang || !iLang || pLang === iLang;

  // 2. Mesmo catalogRef + condição + variante + idioma compatível
  if (item.catalogRef) {
    const byRef = available.filter(
      (p) =>
        p.catalogRef === item.catalogRef &&
        p.condition === item.condition &&
        (p.variant || 'normal') === item.variant &&
        langOk(p.cardLanguage || '', item.cardLanguage || ''),
    );
    if (byRef.length > 0) return pickBestCandidate(byRef);
  }

  // 3. Fallback por identidade da carta (jogo + nome + número + condição + variante)
  const iName = normCardText(item.name);
  const iOrig = normCardText(item.originalName);
  const iNum = normCardNumber(item.cardNumber);
  const iSet = normCardText(item.setName);
  const iEd = normCardText(item.editionCode);

  if (!iName || !iNum.num) return null;

  const byIdentity = available.filter((p) => {
    if (p.game !== item.game) return false;
    if (p.condition !== item.condition) return false;
    if ((p.variant || 'normal') !== item.variant) return false;
    if (!langOk(p.cardLanguage || '', item.cardLanguage || '')) return false;

    const pName = normCardText(p.name);
    if (pName !== iName && (!iOrig || pName !== iOrig)) return false;

    const pNum = normCardNumber(p.cardNumber);
    if (!pNum.num) return false;
    if (pNum.hasSlash && iNum.hasSlash) {
      return pNum.full === iNum.full;
    }
    if (pNum.num !== iNum.num) return false;
    const pSet = normCardText(p.setName || '');
    if (!pSet || (!iSet && !iEd)) return true;
    return (
      (Boolean(iSet) && (pSet === iSet || pSet.includes(iSet) || iSet.includes(pSet))) ||
      (Boolean(iEd) && (pSet === iEd || pSet.includes(iEd)))
    );
  });

  return pickBestCandidate(byIdentity);
}

/**
 * Reconcilia o snapshot atual do arquivo com as cartas recém-lidas do MYP e com os anúncios já
 * existentes na loja do vendedor no Itacaré TCG.
 * Regra inviolável: nunca publica nem altera `Product` na vitrine — apenas calcula
 * inserções/atualizações no staging (`MypArchivedItem`).
 */
export function computeArchiveDiff(
  existing: ExistingArchiveSnapshot[],
  scanned: ParsedMypSingle[],
  options: { allowEmptyRemoval: boolean; storeProducts?: ExistingStoreProduct[] },
): DiffPlan {
  const byKey = new Map<string, ExistingArchiveSnapshot>();
  const claimedProductIds = new Set<string>();
  const storeById = new Map<string, ExistingStoreProduct>();
  for (const prod of options.storeProducts ?? []) {
    storeById.set(prod.id, prod);
  }
  for (const doc of existing) {
    byKey.set(doc.mypStockKey, doc);
    if (doc.publishedProductId) claimedProductIds.add(doc.publishedProductId);
  }

  const seenKeys = new Set<string>();
  const toInsert: DiffInsertItem[] = [];
  const toUpdate: DiffUpdateItem[] = [];
  const newlyLinkedProducts: { productId: string; mypStockKey: string; hadMypStockKey: boolean }[] = [];
  const counts = { novas: 0, alteradas: 0, iguais: 0, removidas: 0, jaNaLoja: 0, newStockUnits: 0 };

  for (const item of scanned) {
    if (seenKeys.has(item.mypStockKey)) continue;
    seenKeys.add(item.mypStockKey);

    const prev = byKey.get(item.mypStockKey);
    if (!prev) {
      const matched = options.storeProducts
        ? matchMypItemToProduct(item, options.storeProducts, claimedProductIds)
        : null;
      if (matched) {
        claimedProductIds.add(matched.id);
        newlyLinkedProducts.push({
          productId: matched.id,
          mypStockKey: item.mypStockKey,
          hadMypStockKey: Boolean(matched.mypStockKey),
        });
        counts.jaNaLoja++;
        const pendingMypDeduction = isPendingMypDeductionFromItacareSale({
          storeStock: matched.stock,
          storeSoldCount: matched.soldCount,
          mypStock: item.mypStock,
        });
        const stockChanged = !pendingMypDeduction && matched.stock !== item.mypStock;
        if (stockChanged) {
          if (item.mypStock > matched.stock) counts.newStockUnits += item.mypStock - matched.stock;
          toInsert.push({
            item,
            customPrice: matched.price,
            customStock: item.mypStock,
            syncState: 'alterado',
            publishedProductId: matched.id,
            publishedPrice: matched.price,
            publishedStock: matched.stock,
          });
          counts.alteradas++;
        } else {
          toInsert.push({
            item,
            customPrice: matched.price,
            customStock: matched.stock,
            syncState: 'publicado',
            publishedProductId: matched.id,
            publishedPrice: matched.price,
            publishedStock: matched.stock,
          });
          counts.iguais++;
        }
        continue;
      }

      toInsert.push({
        item,
        customPrice: item.mypPrice,
        customStock: item.mypStock,
        syncState: 'arquivado',
      });
      counts.novas++;
      continue;
    }

    let linkedProdId = prev.publishedProductId;
    let linkedPrice = prev.publishedPrice;
    let linkedStock = prev.publishedStock;
    let linkedSoldCount = prev.publishedSoldCount ?? storeById.get(linkedProdId ?? '')?.soldCount ?? 0;
    let justLinked = false;

    if (!linkedProdId && options.storeProducts) {
      const matched = matchMypItemToProduct(item, options.storeProducts, claimedProductIds);
      if (matched) {
        claimedProductIds.add(matched.id);
        newlyLinkedProducts.push({
          productId: matched.id,
          mypStockKey: item.mypStockKey,
          hadMypStockKey: Boolean(matched.mypStockKey),
        });
        linkedProdId = matched.id;
        linkedPrice = matched.price;
        linkedStock = matched.stock;
        linkedSoldCount = matched.soldCount;
        justLinked = true;
      }
    }

    if (!linkedProdId) {
      // Ainda no rascunho: preserva edição manual do lojista quando ele já alterou preço/estoque
      const userEditedPrice = !sameNum(prev.customPrice, prev.mypPrice);
      const userEditedStock = prev.customStock !== prev.mypStock;
      toUpdate.push({
        id: prev.id,
        item,
        customPrice: userEditedPrice ? prev.customPrice : item.mypPrice,
        customStock: userEditedStock ? prev.customStock : item.mypStock,
        syncState: 'arquivado',
      });
      counts.iguais++;
      continue;
    }

    counts.jaNaLoja++;
    const effectiveStoreStock = linkedStock ?? 0;
    const pendingMypDeduction = isPendingMypDeductionFromItacareSale({
      storeStock: effectiveStoreStock,
      storeSoldCount: linkedSoldCount,
      mypStock: item.mypStock,
      prevMypStock: prev.mypStock,
    });

    // Carta já vendida (total ou parcialmente) no Itacaré, mas ainda com quantidade maior no MYP
    // porque falta baixar lá: não marca como "alterado" nem inventa "+X novas".
    if (pendingMypDeduction) {
      toUpdate.push({
        id: prev.id,
        item,
        customPrice: linkedPrice ?? item.mypPrice,
        customStock: effectiveStoreStock,
        syncState: 'publicado',
        publishedProductId: linkedProdId,
        publishedPrice: linkedPrice,
        publishedStock: linkedStock,
      });
      counts.iguais++;
      continue;
    }

    // Recém-vinculada a anúncio que já estava vivo no Itacaré: preserva preço da loja e só
    // sinaliza alteração se a quantidade divergir.
    if (justLinked) {
      const stockChanged = linkedStock !== item.mypStock;
      if (stockChanged) {
        if (typeof linkedStock === 'number' && item.mypStock > linkedStock) {
          counts.newStockUnits += item.mypStock - linkedStock;
        }
        toUpdate.push({
          id: prev.id,
          item,
          customPrice: linkedPrice ?? item.mypPrice,
          customStock: item.mypStock,
          syncState: 'alterado',
          publishedProductId: linkedProdId,
          publishedPrice: linkedPrice,
          publishedStock: linkedStock,
        });
        counts.alteradas++;
      } else {
        toUpdate.push({
          id: prev.id,
          item,
          customPrice: linkedPrice ?? item.mypPrice,
          customStock: linkedStock ?? item.mypStock,
          syncState: 'publicado',
          publishedProductId: linkedProdId,
          publishedPrice: linkedPrice,
          publishedStock: linkedStock,
        });
        counts.iguais++;
      }
      continue;
    }

    // Já foi publicado na vitrine: compara MYP atual contra o que está publicado.
    // Se o preço NO MYP não mudou (ex.: lojista aplicou -5% ou -10% intencional na vitrine),
    // não gera falso positivo e preserva o preço customizado da vitrine quando só o estoque muda.
    const mypPriceChanged = !sameNum(prev.mypPrice, item.mypPrice);
    const priceChanged = mypPriceChanged && !sameNum(linkedPrice, item.mypPrice);
    const stockChanged = linkedStock !== item.mypStock;

    if (priceChanged || stockChanged) {
      if (typeof linkedStock === 'number' && item.mypStock > linkedStock) {
        counts.newStockUnits += item.mypStock - linkedStock;
      }
      const nextPrice = mypPriceChanged ? item.mypPrice : (linkedPrice ?? item.mypPrice);
      toUpdate.push({
        id: prev.id,
        item,
        customPrice: nextPrice,
        customStock: item.mypStock,
        syncState: 'alterado',
        publishedProductId: linkedProdId,
        publishedPrice: linkedPrice,
        publishedStock: linkedStock,
      });
      counts.alteradas++;
    } else {
      toUpdate.push({
        id: prev.id,
        item,
        customPrice: linkedPrice ?? item.mypPrice,
        customStock: linkedStock ?? item.mypStock,
        syncState: 'publicado',
        publishedProductId: linkedProdId,
        publishedPrice: linkedPrice,
        publishedStock: linkedStock,
      });
      counts.iguais++;
    }
  }

  const toMarkRemovedIds: string[] = [];
  const toDeleteIds: string[] = [];
  const deletedIdSet = new Set<string>();

  if (scanned.length > 0 || options.allowEmptyRemoval) {
    for (const prev of existing) {
      if (seenKeys.has(prev.mypStockKey)) continue;
      if (prev.publishedProductId) {
        const alreadyPausedInItacare =
          prev.publishedStatus !== undefined &&
          prev.publishedStatus !== null &&
          prev.publishedStatus !== 'ativo' &&
          (prev.publishedStock ?? 0) === 0;
        if (alreadyPausedInItacare) {
          toDeleteIds.push(prev.id);
          deletedIdSet.add(prev.id);
        } else {
          toMarkRemovedIds.push(prev.id);
          counts.removidas++;
        }
      } else {
        toDeleteIds.push(prev.id);
        deletedIdSet.add(prev.id);
      }
    }

    // Detecta anúncios ativos na loja do Itacaré que vieram do MYP (possuem mypStockKey ou
    // catalogRef 'card:myp:'), não apareceram mais no scan do MYP e não tinham registro ativo
    // em MypArchivedItem (ex.: foram desvinculados ou limpos num sync anterior).
    if (options.storeProducts && options.storeProducts.length > 0) {
      const reservedArchiveKeys = new Set<string>(seenKeys);
      for (const prev of existing) {
        if (!deletedIdSet.has(prev.id)) reservedArchiveKeys.add(prev.mypStockKey);
      }

      for (const prod of options.storeProducts) {
        if (claimedProductIds.has(prod.id)) continue;
        if (prod.status !== 'ativo' || prod.stock <= 0) continue;
        if (!isMypOriginatedProduct(prod)) continue;

        claimedProductIds.add(prod.id);
        const preferredKey = prod.mypStockKey?.trim() || '';
        const archiveKey = preferredKey && !reservedArchiveKeys.has(preferredKey) ? preferredKey : `orphan:${prod.id}`;
        reservedArchiveKeys.add(archiveKey);

        toInsert.push({
          item: {
            mypStockKey: archiveKey,
            mypProductId: '',
            mypCardCode: '',
            mypUrl: '',
            game: prod.game,
            name: prod.name,
            originalName: prod.name,
            setName: prod.setName || '',
            editionCode: '',
            cardNumber: prod.cardNumber || '',
            condition: prod.condition,
            cardLanguage: prod.cardLanguage,
            variant: prod.variant,
            imageUrl: prod.imageUrl || 'https://itacaretcg.com.br/placeholder.png',
            imageZoomUrl: prod.imageZoomUrl || prod.imageUrl || '',
            catalogRef: prod.catalogRef || '',
            mypPrice: prod.price,
            mypStock: 0,
          },
          customPrice: prod.price,
          customStock: 0,
          syncState: 'removido_myp',
          publishedProductId: prod.id,
          publishedPrice: prod.price,
          publishedStock: prod.stock,
        });
        counts.removidas++;
      }
    }
  }

  return { toInsert, toUpdate, toMarkRemovedIds, toDeleteIds, newlyLinkedProducts, counts };
}

async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new Error('Sincronização cancelada.');
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Sincronização cancelada.'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchMypHtml(
  url: string,
  signal: AbortSignal,
  fetcher: typeof fetch = curlMypFetcher,
): Promise<{ status: number; html: string }> {
  if (!isAllowedMypUrl(url)) {
    throw new Error('URL de destino inválida para o MYP Cards.');
  }

  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw new Error('Sincronização cancelada.');

    let currentUrl = url;
    let res: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const combinedSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
      res = await fetcher(currentUrl, {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
        redirect: 'manual',
        signal: combinedSignal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          throw new Error('O MYP Cards retornou um redirecionamento inválido.');
        }
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          throw new Error('O MYP Cards retornou um redirecionamento inválido.');
        }
        if (!isAllowedMypUrl(nextUrl)) {
          throw new Error('O MYP Cards retornou um redirecionamento inválido.');
        }
        if (hop === MAX_REDIRECT_HOPS) {
          throw new Error('Muitos redirecionamentos ao acessar o MYP Cards.');
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!res) throw new Error('Falha ao acessar o MYP Cards.');
    lastStatus = res.status;
    if (res.ok) {
      return { status: res.status, html: await res.text() };
    }
    if (res.status === 404) {
      return { status: 404, html: '' };
    }
    if ((res.status === 429 || res.status >= 500) && attempt === 0) {
      await sleepWithAbort(1500, signal);
      continue;
    }
    console.warn(
      `[mypStoreImporter] HTTP ${res.status} em ${currentUrl} (impersonate=${CURL_IMPERSONATE_AVAILABLE}, proxy=${Boolean(process.env.MYP_PROXY_HOST?.trim())})`,
    );
    throw new Error(`O MYP Cards respondeu com status ${res.status}. Tente novamente em alguns instantes.`);
  }
  throw new Error(`Falha ao acessar o MYP Cards (status ${lastStatus}).`);
}

export async function syncMypStoreToArchive(params: {
  sellerId: string;
  mypUsername: string;
  controller?: AbortController;
  signal: AbortSignal;
  onEvent: (ev: SyncProgressEvent) => void;
  fetcher?: typeof fetch;
}): Promise<SyncSummary> {
  const { sellerId, signal, onEvent } = params;
  const fetcher = params.fetcher ?? curlMypFetcher;
  const normalizedUser = parseMypUsername(params.mypUsername);
  if (!normalizedUser) {
    throw new Error('Link ou usuário do MYP Cards inválido.');
  }

  if (activeSyncControllers.has(sellerId)) {
    throw new Error('Já existe uma sincronização em andamento para sua loja.');
  }

  const ownedController = params.controller ?? new AbortController();
  activeSyncControllers.set(sellerId, ownedController);
  try {
    const syncStartedAt = new Date();
    const profileUrl = `${MYP_BASE_URL}/${encodeURIComponent(normalizedUser)}`;
    const firstRes = await fetchMypHtml(profileUrl, signal, fetcher);
    if (firstRes.status === 404 || !hasSellerProfileHeader(firstRes.html)) {
      throw new Error(`Loja "${normalizedUser}" não encontrada no MYP Cards.`);
    }

    const detectedGames = extractSellerGames(firstRes.html, normalizedUser);
    const gamesToScan: GameId[] = detectedGames.length > 0 ? detectedGames : ['pokemon'];

    onEvent({ type: 'start', mypUsername: normalizedUser, games: gamesToScan });

    const allScanned: ParsedMypSingle[] = [];
    const globalSeenKeys = new Set<string>();
    const gameCounts = new Map<GameId, number>();
    let skippedNonSingles = 0;
    let skippedNoImage = 0;
    let sawRawListContainer = /id=["']produtos-lista-principal["']/i.test(firstRes.html);

    for (let gIdx = 0; gIdx < gamesToScan.length; gIdx++) {
      const game = gamesToScan[gIdx]!;
      let gameFound = 0;

      for (let page = 1; page <= MAX_PAGES_PER_GAME; page++) {
        if (signal.aborted) throw new Error('Sincronização cancelada.');
        if (allScanned.length >= MAX_TOTAL_ITEMS) break;

        let html: string;
        if (gIdx === 0 && page === 1 && gamesToScan.length === 1) {
          // Reaproveita o HTML já baixado na página inicial quando só há 1 jogo
          html = firstRes.html;
        } else {
          if (!(gIdx === 0 && page === 1)) {
            await sleepWithAbort(PAGE_DELAY_MS, signal);
          }
          const pageUrl = `${MYP_BASE_URL}/${encodeURIComponent(normalizedUser)}/${game}?page=${page}`;
          const res = await fetchMypHtml(pageUrl, signal, fetcher);
          if (res.status === 404) break;
          html = res.html;
        }

        if (/id=["']produtos-lista-principal["']/i.test(html)) sawRawListContainer = true;

        const parsed = parseMypStorePage(html, game);
        skippedNonSingles += parsed.skippedNonSingles;
        skippedNoImage += parsed.skippedNoImage;

        let newInPage = 0;
        for (const item of parsed.items) {
          if (allScanned.length >= MAX_TOTAL_ITEMS) break;
          if (globalSeenKeys.has(item.mypStockKey)) continue;
          globalSeenKeys.add(item.mypStockKey);
          allScanned.push(item);
          gameFound++;
          newInPage++;
        }

        onEvent({ type: 'progress', game, page, foundCount: allScanned.length });

        // Encerra paginação se não há mais páginas ou se a página só repetiu itens já vistos
        if (!parsed.hasMore || (newInPage === 0 && parsed.skippedNonSingles === 0 && parsed.skippedNoImage === 0)) {
          break;
        }
      }

      if (gameFound > 0) gameCounts.set(game, gameFound);
      onEvent({ type: 'game_done', game, count: gameFound });
    }

    // Carrega arquivo existente deste vendedor e TODOS os anúncios singles da loja no Itacaré
    // para reconhecer automaticamente cartas que já foram importadas/cadastradas aqui antes.
    const [existingDocs, sellerSingleProducts] = await Promise.all([
      MypArchivedItem.find({ seller: sellerId }).lean(),
      Product.find(
        { seller: sellerId, category: 'single' },
        '_id name game setName cardNumber condition cardLanguage variant catalogRef mypStockKey imageUrl imageZoomUrl price stock status soldCount',
      ).lean(),
    ]);

    const storeProducts: ExistingStoreProduct[] = sellerSingleProducts.map((p) => ({
      id: String(p._id),
      name: p.name,
      game: (p.game || 'pokemon') as GameId,
      setName: p.setName || '',
      cardNumber: p.cardNumber || '',
      condition: (p.condition || 'NM') as Condition,
      cardLanguage: (p.cardLanguage || '') as '' | Language,
      variant: (p.variant || 'normal') as CardVariant,
      catalogRef: p.catalogRef || '',
      mypStockKey: p.mypStockKey,
      imageUrl: p.imageUrl || '',
      imageZoomUrl: p.imageZoomUrl || '',
      price: Number(p.price ?? 0),
      stock: Number(p.stock ?? 0),
      status: p.status || 'ativo',
      soldCount: Number(p.soldCount ?? 0),
    }));

    const aliveProducts = new Map<string, ExistingStoreProduct>(storeProducts.map((p) => [p.id, p]));

    // Proteção contra falso-positivo: se havia container de produtos no HTML mas 0 cartas/ignorados
    // foram lidos enquanto o vendedor já tinha estoque arquivado, aborta sem destruir o arquivo.
    if (
      allScanned.length === 0 &&
      skippedNonSingles === 0 &&
      skippedNoImage === 0 &&
      sawRawListContainer &&
      existingDocs.length > 0
    ) {
      throw new Error(
        'Não foi possível ler as cartas da vitrine do MYP neste momento. Seu arquivo anterior foi mantido intacto.',
      );
    }

    const snapshots: ExistingArchiveSnapshot[] = existingDocs.map((d) => {
      const pubId = d.publishedProductId ? String(d.publishedProductId) : null;
      const live = pubId ? aliveProducts.get(pubId) : undefined;
      return {
        id: String(d._id),
        mypStockKey: d.mypStockKey,
        mypPrice: d.mypPrice,
        mypStock: d.mypStock,
        customPrice: d.customPrice,
        customStock: d.customStock,
        syncState: live ? (d.syncState as MypSyncState) : 'arquivado',
        publishedProductId: live ? pubId : null,
        publishedPrice: live ? live.price : null,
        publishedStock: live ? live.stock : null,
        publishedStatus: live ? live.status : null,
        publishedSoldCount: live ? live.soldCount : null,
      };
    });

    const diff = computeArchiveDiff(snapshots, allScanned, { allowEmptyRemoval: false, storeProducts });

    const ops: any[] = [];
    for (const ins of diff.toInsert) {
      ops.push({
        insertOne: {
          document: {
            seller: sellerId,
            mypUsername: normalizedUser,
            ...ins.item,
            customPrice: ins.customPrice,
            customStock: ins.customStock,
            syncState: ins.syncState,
            publishedProductId: ins.publishedProductId ?? null,
            publishedPrice: ins.publishedPrice ?? null,
            publishedStock: ins.publishedStock ?? null,
            lastSeenAt: syncStartedAt,
          },
        },
      });
    }

    for (const upd of diff.toUpdate) {
      const prevSnap = snapshots.find((s) => s.id === upd.id);
      const nextPubId = upd.publishedProductId !== undefined ? upd.publishedProductId : (prevSnap?.publishedProductId ?? null);
      const nextPubPrice = upd.publishedPrice !== undefined ? upd.publishedPrice : (prevSnap?.publishedPrice ?? null);
      const nextPubStock = upd.publishedStock !== undefined ? upd.publishedStock : (prevSnap?.publishedStock ?? null);
      ops.push({
        updateOne: {
          filter: { _id: upd.id, seller: sellerId },
          update: {
            $set: {
              mypUsername: normalizedUser,
              ...upd.item,
              customPrice: upd.customPrice,
              customStock: upd.customStock,
              syncState: upd.syncState,
              ...(nextPubId
                ? { publishedProductId: nextPubId, publishedPrice: nextPubPrice, publishedStock: nextPubStock }
                : { publishedProductId: null, publishedPrice: null, publishedStock: null }),
              lastSeenAt: syncStartedAt,
            },
          },
        },
      });
    }

    if (diff.toMarkRemovedIds.length > 0) {
      ops.push({
        updateMany: {
          filter: { _id: { $in: diff.toMarkRemovedIds }, seller: sellerId },
          update: { $set: { syncState: 'removido_myp' } },
        },
      });
    }

    // Re-verifica antes de gravar: impede ressurreição se a loja foi desvinculada durante o scan.
    if (signal.aborted) {
      throw new Error('Sincronização cancelada.');
    }
    const stillLinked = await Seller.findOne({ _id: sellerId, mypUsername: normalizedUser }, '_id').lean();
    if (!stillLinked) {
      throw new Error('Vínculo com a loja MYP foi alterado durante a sincronização.');
    }

    // Executa deleções antes dos inserts/updates para evitar colisão de índice único { seller, mypStockKey }
    // quando um item desvinculado removido é recriado como `removido_myp` vinculado ao Product ativo.
    if (diff.toDeleteIds.length > 0) {
      await MypArchivedItem.deleteMany({ _id: { $in: diff.toDeleteIds }, seller: sellerId });
    }

    if (ops.length > 0) {
      await MypArchivedItem.bulkWrite(ops, { ordered: false });
    }

    // Grava mypStockKey nos anúncios pré-existentes recém-vinculados (sem duplicar índice sparse).
    const usedKeys = new Set(storeProducts.map((p) => p.mypStockKey).filter(Boolean));
    const keyOps = diff.newlyLinkedProducts
      .filter((l) => !l.hadMypStockKey && !usedKeys.has(l.mypStockKey))
      .map((l) => {
        usedKeys.add(l.mypStockKey);
        return {
          updateOne: {
            filter: { _id: l.productId, seller: sellerId, mypStockKey: { $exists: false } },
            update: { $set: { mypStockKey: l.mypStockKey } },
          },
        };
      });
    if (keyOps.length > 0) {
      await Product.bulkWrite(keyOps, { ordered: false }).catch(() => undefined);
    }

    // Backfill seguro de metadados visuais (variant/cardLanguage) quando o anúncio no Itacaré
    // estava como 'normal'/vazio mas o MYP informou Foil, Reverse Holo, Poké Ball, etc.
    const metaOps: any[] = [];
    const seenMetaProdIds = new Set<string>();
    const considerMetaBackfill = (prodId: string | null | undefined, item: ParsedMypSingle) => {
      if (!prodId || seenMetaProdIds.has(prodId)) return;
      const live = aliveProducts.get(prodId);
      if (!live) return;
      const patch: Record<string, string> = {};
      if (live.variant === 'normal' && item.variant && item.variant !== 'normal') {
        patch.variant = item.variant;
      }
      if (!live.cardLanguage && item.cardLanguage) {
        patch.cardLanguage = item.cardLanguage;
      }
      if (Object.keys(patch).length > 0) {
        seenMetaProdIds.add(prodId);
        metaOps.push({
          updateOne: {
            filter: { _id: prodId, seller: sellerId },
            update: { $set: patch },
          },
        });
      }
    };
    for (const ins of diff.toInsert) {
      if (ins.syncState !== 'removido_myp') considerMetaBackfill(ins.publishedProductId, ins.item);
    }
    for (const upd of diff.toUpdate) {
      const prevSnap = snapshots.find((s) => s.id === upd.id);
      const prodId = upd.publishedProductId !== undefined ? upd.publishedProductId : prevSnap?.publishedProductId;
      considerMetaBackfill(prodId, upd.item);
    }
    if (metaOps.length > 0) {
      await Product.bulkWrite(metaOps, { ordered: false }).catch(() => undefined);
    }

    await Seller.updateOne(
      { _id: sellerId, mypUsername: normalizedUser },
      { $set: { mypLastSyncedAt: syncStartedAt } },
    );

    const summary: SyncSummary = {
      mypUsername: normalizedUser,
      totalFound: allScanned.length,
      novas: diff.counts.novas,
      alteradas: diff.counts.alteradas,
      iguais: diff.counts.iguais,
      removidas: diff.counts.removidas,
      jaNaLoja: diff.counts.jaNaLoja,
      newStockUnits: diff.counts.newStockUnits,
      skippedNonSingles,
      skippedNoImage,
      games: [...gameCounts.entries()].map(([game, count]) => ({ game, count })),
    };

    onEvent({ type: 'done', summary });
    return summary;
  } finally {
    activeSyncControllers.delete(sellerId);
  }
}
