import { MypArchivedItem, Product, Seller } from './models.js';
import type { GameId, MypSyncState } from './data.js';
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
const PAGE_DELAY_MS = 400;
const MAX_PAGES_PER_GAME = 100;
const MAX_TOTAL_ITEMS = 5000;
const MAX_REDIRECT_HOPS = 3;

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
}

export interface DiffInsertItem {
  item: ParsedMypSingle;
  customPrice: number;
  customStock: number;
  syncState: 'arquivado';
}

export interface DiffUpdateItem {
  id: string;
  item: ParsedMypSingle;
  customPrice: number;
  customStock: number;
  syncState: MypSyncState;
  clearPublishedRef?: boolean;
}

export interface DiffPlan {
  toInsert: DiffInsertItem[];
  toUpdate: DiffUpdateItem[];
  toMarkRemovedIds: string[];
  toDeleteIds: string[];
  counts: {
    novas: number;
    alteradas: number;
    iguais: number;
    removidas: number;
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
  skippedNonSingles: number;
  skippedNoImage: number;
  games: { game: GameId; count: number }[];
}

const sameNum = (a: number | null | undefined, b: number) =>
  typeof a === 'number' && Math.abs(a - b) < 0.005;

/**
 * Reconcilia o snapshot atual do arquivo com as cartas recém-lidas do MYP.
 * Regra inviolável: nunca publica nem altera `Product` na vitrine — apenas calcula
 * inserções/atualizações no staging (`MypArchivedItem`).
 */
export function computeArchiveDiff(
  existing: ExistingArchiveSnapshot[],
  scanned: ParsedMypSingle[],
  options: { allowEmptyRemoval: boolean },
): DiffPlan {
  const byKey = new Map<string, ExistingArchiveSnapshot>();
  for (const doc of existing) {
    byKey.set(doc.mypStockKey, doc);
  }

  const seenKeys = new Set<string>();
  const toInsert: DiffInsertItem[] = [];
  const toUpdate: DiffUpdateItem[] = [];
  const counts = { novas: 0, alteradas: 0, iguais: 0, removidas: 0 };

  for (const item of scanned) {
    if (seenKeys.has(item.mypStockKey)) continue;
    seenKeys.add(item.mypStockKey);

    const prev = byKey.get(item.mypStockKey);
    if (!prev) {
      toInsert.push({
        item,
        customPrice: item.mypPrice,
        customStock: item.mypStock,
        syncState: 'arquivado',
      });
      counts.novas++;
      continue;
    }

    if (!prev.publishedProductId) {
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

    // Já foi publicado na vitrine: compara MYP atual contra o que está publicado
    const priceChanged = !sameNum(prev.publishedPrice, item.mypPrice);
    const stockChanged = prev.publishedStock !== item.mypStock;

    if (priceChanged || stockChanged) {
      toUpdate.push({
        id: prev.id,
        item,
        customPrice: item.mypPrice,
        customStock: item.mypStock,
        syncState: 'alterado',
      });
      counts.alteradas++;
    } else {
      toUpdate.push({
        id: prev.id,
        item,
        customPrice: item.mypPrice,
        customStock: item.mypStock,
        syncState: 'publicado',
      });
      counts.iguais++;
    }
  }

  const toMarkRemovedIds: string[] = [];
  const toDeleteIds: string[] = [];

  if (scanned.length > 0 || options.allowEmptyRemoval) {
    for (const prev of existing) {
      if (seenKeys.has(prev.mypStockKey)) continue;
      if (prev.publishedProductId) {
        toMarkRemovedIds.push(prev.id);
        counts.removidas++;
      } else {
        toDeleteIds.push(prev.id);
      }
    }
  }

  return { toInsert, toUpdate, toMarkRemovedIds, toDeleteIds, counts };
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
  fetcher: typeof fetch = fetch,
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
  const fetcher = params.fetcher ?? fetch;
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

    // Carrega arquivo existente deste vendedor e confere se produtos publicados ainda existem
    const existingDocs = await MypArchivedItem.find({ seller: sellerId }).lean();
    const publishedIds = existingDocs
      .map((d) => d.publishedProductId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id));

    const aliveProducts =
      publishedIds.length > 0
        ? new Set(
            (await Product.find({ _id: { $in: publishedIds }, seller: sellerId }, '_id').lean()).map((p) =>
              String(p._id),
            ),
          )
        : new Set<string>();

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
      const isAlive = pubId ? aliveProducts.has(pubId) : false;
      return {
        id: String(d._id),
        mypStockKey: d.mypStockKey,
        mypPrice: d.mypPrice,
        mypStock: d.mypStock,
        customPrice: d.customPrice,
        customStock: d.customStock,
        syncState: isAlive ? (d.syncState as MypSyncState) : 'arquivado',
        publishedProductId: isAlive ? pubId : null,
        publishedPrice: isAlive ? (d.publishedPrice ?? null) : null,
        publishedStock: isAlive ? (d.publishedStock ?? null) : null,
      };
    });

    const diff = computeArchiveDiff(snapshots, allScanned, { allowEmptyRemoval: false });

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
            publishedProductId: null,
            publishedPrice: null,
            publishedStock: null,
            lastSeenAt: syncStartedAt,
          },
        },
      });
    }

    for (const upd of diff.toUpdate) {
      const prevAlive = snapshots.find((s) => s.id === upd.id)?.publishedProductId ?? null;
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
              ...(prevAlive ? {} : { publishedProductId: null, publishedPrice: null, publishedStock: null }),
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

    if (diff.toDeleteIds.length > 0) {
      // diff.toDeleteIds contém somente itens sem Product vivo na vitrine (seja nunca publicado ou
      // cujo Product foi excluído manualmente em Meus anúncios — ver aliveProducts acima).
      ops.push({
        deleteMany: {
          filter: { _id: { $in: diff.toDeleteIds }, seller: sellerId },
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

    if (ops.length > 0) {
      await MypArchivedItem.bulkWrite(ops, { ordered: false });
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
