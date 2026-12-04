import { Router, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { GAME_IDS, MYP_SYNC_STATES } from './data.js';
import { MypArchivedItem, Product, Seller } from './models.js';
import { abortSellerSync, isSellerSyncInProgress, syncMypStoreToArchive } from './mypStoreImporter.js';
import { parseMypUsername } from './mypStoreParser.js';

export const mypImportRouter = Router();

const SYNC_WINDOW_MS = 15 * 60_000;
const SYNC_MAX_PER_WINDOW = 5;
const PUBLISH_BATCH_LIMIT = 500;
const syncAttemptsBySeller = new Map<string, number[]>();

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round2 = (n: number) => Math.round(n * 100) / 100;

export function applyPercentAdjustment(basePrice: number, percent: number): number {
  const adjusted = round2(basePrice * (1 + percent / 100));
  return Math.max(0.1, adjusted);
}

export function resolvePublishAction(
  item: { syncState: string; publishedProductId: string | null },
  existingProductExists: boolean,
): 'create' | 'update' | 'skip' {
  if (!item.publishedProductId || !existingProductExists) {
    return 'create';
  }
  if (item.syncState === 'alterado') {
    return 'update';
  }
  return 'skip';
}

function checkSyncRateLimit(sellerId: string): boolean {
  const now = Date.now();
  const list = (syncAttemptsBySeller.get(sellerId) || []).filter((ts) => now - ts < SYNC_WINDOW_MS);
  if (list.length >= SYNC_MAX_PER_WINDOW) {
    syncAttemptsBySeller.set(sellerId, list);
    return false;
  }
  list.push(now);
  syncAttemptsBySeller.set(sellerId, list);
  return true;
}

const ownSeller = async (req: Request) => Seller.findOne({ userId: req.currentUser!._id as any });

const syncBodySchema = z.object({
  input: z.string().trim().max(300).optional(),
});

const itemPatchSchema = z.object({
  customPrice: z.number().min(0.1).max(1_000_000).optional(),
  customStock: z.number().int().min(0).max(9999).optional(),
});

const bulkPriceSchema = z.object({
  percent: z.number().min(-90).max(200),
  itemIds: z.array(z.string().trim().min(1)).max(2000).optional(),
  scope: z.enum(['all_arquivado', 'all_alterado', 'all']).optional(),
  game: z.enum(GAME_IDS).optional(),
});

const deleteItemsSchema = z.object({
  itemIds: z.array(z.string().trim().min(1)).min(1).max(2000),
});

const publishSchema = z.object({
  mode: z.enum(['selected', 'all_arquivado', 'all_alterado']).default('selected'),
  itemIds: z.array(z.string().trim().min(1)).max(2000).optional(),
  game: z.enum(GAME_IDS).optional(),
});

const pauseRemovedSchema = z.object({
  mode: z.enum(['selected', 'all_removido']).default('selected'),
  itemIds: z.array(z.string().trim().min(1)).max(2000).optional(),
});

function writeSse(res: Response, event: string, payload: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

/**
 * Conecta abort ao fechamento do socket de resposta (NÃO `req.on('close')`, porque no Node 26 +
 * Express 4 após `express.json()` consumir o body do POST, `req` emite 'close' imediatamente
 * enquanto a resposta SSE ainda está aberta).
 */
export function attachSseAbortListener(res: Response, controller: AbortController): void {
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
}

// POST /api/seller/myp-import/sync (SSE)
// Escaneia a vitrine pública do MYP e grava APENAS em MypArchivedItem (nunca publica automaticamente).
mypImportRouter.post('/sync', requireAuth, async (req, res) => {
  try {
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Cadastre sua loja antes de importar do MYP.' });

    const parsed = syncBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ message: 'Link ou usuário do MYP inválido.' });

    const sellerId = String(seller._id);
    if (isSellerSyncInProgress(sellerId)) {
      return res.status(409).json({ message: 'Já existe uma sincronização em andamento para sua loja.' });
    }

    const rawInput = parsed.data.input || seller.mypUsername || '';
    const mypUsername = parseMypUsername(rawInput);
    if (!mypUsername) {
      return res.status(400).json({
        message: 'Informe um usuário ou link válido do MYP Cards (ex: https://mypcards.com/SuaLoja).',
      });
    }

    if (seller.mypUsername && seller.mypUsername !== mypUsername) {
      return res.status(409).json({
        message: `Sua loja já está vinculada a "${seller.mypUsername}". Desvincule antes de conectar outra loja do MYP.`,
      });
    }

    const takenByOther = await Seller.findOne({ mypUsername, _id: { $ne: seller._id } }, '_id').lean();
    if (takenByOther) {
      return res.status(409).json({
        message: 'Esta loja do MYP já está vinculada a outro vendedor no ItacaréTCG. Fale com o suporte se ela for sua.',
      });
    }

    if (!checkSyncRateLimit(sellerId)) {
      return res.status(429).json({
        message: 'Muitas sincronizações seguidas. Aguarde alguns minutos antes de sincronizar novamente.',
      });
    }

    // Reserva atômica do vínculo 1-para-1 ANTES de iniciar o scan (elimina race condition entre
    // dois vendedores tentando vincular o mesmo usuário MYP simultaneamente).
    const wasUnlinked = !seller.mypUsername;
    if (wasUnlinked) {
      try {
        const reserved = await Seller.findOneAndUpdate(
          { _id: seller._id, $or: [{ mypUsername: { $exists: false } }, { mypUsername: null }] },
          { $set: { mypUsername } },
          { returnDocument: 'after' },
        );
        if (!reserved) {
          return res.status(409).json({
            message: 'Sua loja já foi vinculada a uma conta do MYP. Recarregue a página.',
          });
        }
      } catch (err: any) {
        if (err?.code === 11000) {
          return res.status(409).json({
            message: 'Esta loja do MYP já está vinculada a outro vendedor no ItacaréTCG. Fale com o suporte se ela for sua.',
          });
        }
        throw err;
      }
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const controller = new AbortController();
    attachSseAbortListener(res, controller);

    try {
      await syncMypStoreToArchive({
        sellerId,
        mypUsername,
        controller,
        signal: controller.signal,
        onEvent: (ev) => writeSse(res, ev.type, ev),
      });
    } catch (err: any) {
      // Se era o primeiro vínculo e falhou antes de encontrar/sincronizar qualquer coisa, libera o slot
      if (wasUnlinked) {
        const hasAnyArchived = await MypArchivedItem.exists({ seller: seller._id });
        if (!hasAnyArchived) {
          await Seller.updateOne({ _id: seller._id, mypUsername }, { $unset: { mypUsername: 1 } });
        }
      }
      if (!controller.signal.aborted) {
        writeSse(res, 'error', { type: 'error', message: err?.message || 'Erro ao sincronizar loja do MYP.' });
      }
    } finally {
      if (!res.writableEnded) res.end();
    }
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ message: err?.message || 'Erro interno ao iniciar sincronização.' });
    }
  }
});

// GET /api/seller/myp-import/archive
mypImportRouter.get('/archive', requireAuth, async (req, res) => {
  try {
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Cadastre sua loja antes.' });

    const q = req.query as Record<string, string | undefined>;
    const isBaixarMypTab = q.syncState === 'baixar_myp';
    const syncState = !isBaixarMypTab && q.syncState && (MYP_SYNC_STATES as readonly string[]).includes(q.syncState)
      ? q.syncState
      : undefined;
    const game = q.game && (GAME_IDS as readonly string[]).includes(q.game) ? q.game : undefined;
    const search = (q.q || '').trim();
    const page = Math.max(1, Number.parseInt(q.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(q.limit || '50', 10) || 50));

    // Identifica cartas publicadas que ainda estão no MYP, mas já venderam (total/parcial) ou foram
    // pausadas/zeradas na loja Itacaré — lista exata do que falta o vendedor dar baixa lá no MYP.
    const publishedMeta = await MypArchivedItem.find(
      { seller: seller._id, syncState: 'publicado', publishedProductId: { $ne: null } },
      '_id publishedProductId mypStock',
    ).lean();

    const allPubIds = publishedMeta
      .map((it) => it.publishedProductId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id));

    const liveById = new Map<string, { stock: number; status: string; soldCount: number; price: number }>();
    if (allPubIds.length > 0) {
      const liveDocs = await Product.find(
        { _id: { $in: allPubIds }, seller: seller._id },
        '_id stock status soldCount price',
      ).lean();
      for (const p of liveDocs) {
        liveById.set(String(p._id), {
          stock: Number(p.stock ?? 0),
          status: p.status || 'ativo',
          soldCount: Number(p.soldCount ?? 0),
          price: Number(p.price ?? 0),
        });
      }
    }

    const baixarMypIds: mongoose.Types.ObjectId[] = [];
    const inactivePublishedIds: mongoose.Types.ObjectId[] = [];
    for (const meta of publishedMeta) {
      const pubId = meta.publishedProductId ? String(meta.publishedProductId) : null;
      const live = pubId ? liveById.get(pubId) : undefined;
      const mypStock = Number(meta.mypStock ?? 0);
      const isInactiveInStore = !live || live.status !== 'ativo' || live.stock === 0;
      const needsMypDeduction =
        isInactiveInStore ||
        (live.soldCount > 0 && mypStock > live.stock);
      if (isInactiveInStore) {
        inactivePublishedIds.push(meta._id as mongoose.Types.ObjectId);
      }
      if (needsMypDeduction) {
        baixarMypIds.push(meta._id as mongoose.Types.ObjectId);
      }
    }

    const filter: Record<string, unknown> = { seller: seller._id };
    if (isBaixarMypTab) {
      filter._id = { $in: baixarMypIds };
    } else if (syncState) {
      filter.syncState = syncState;
      // Aba "Ativas no Itacaré" mostra somente cartas ativas na vitrine (batendo com o Dashboard);
      // cartas vendidas/pausadas que ainda estão no MYP ficam na aba "Baixar no MYP".
      if (syncState === 'publicado' && inactivePublishedIds.length > 0) {
        filter._id = { $nin: inactivePublishedIds };
      }
    }
    if (game) filter.game = game;
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: rx }, { originalName: rx }, { setName: rx }, { editionCode: rx }, { cardNumber: rx }];
    }

    const [items, filteredTotal, stateAgg, gameAgg] = await Promise.all([
      MypArchivedItem.find(filter)
        .sort({ syncState: 1, customPrice: -1, name: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      MypArchivedItem.countDocuments(filter),
      MypArchivedItem.aggregate<{ _id: string; count: number; value: number }>([
        { $match: { seller: seller._id } },
        {
          $group: {
            _id: '$syncState',
            count: { $sum: 1 },
            value: { $sum: { $multiply: ['$customPrice', '$customStock'] } },
          },
        },
      ]),
      MypArchivedItem.aggregate<{ _id: string; count: number }>([
        { $match: { seller: seller._id } },
        { $group: { _id: '$game', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    const counts: Record<string, number> = { arquivado: 0, publicado: 0, alterado: 0, removido_myp: 0 };
    let total = 0;
    let totalValue = 0;
    for (const row of stateAgg) {
      counts[row._id] = row.count;
      total += row.count;
      if (row._id !== 'removido_myp') {
        totalValue += row.value;
      }
    }

    // Garante dados ao vivo também para itens de outras abas (ex.: 'alterado', 'removido_myp')
    const missingPubIds = items
      .map((it) => it.publishedProductId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id) && !liveById.has(String(id)));
    if (missingPubIds.length > 0) {
      const extraDocs = await Product.find(
        { _id: { $in: missingPubIds }, seller: seller._id },
        '_id stock status soldCount price',
      ).lean();
      for (const p of extraDocs) {
        liveById.set(String(p._id), {
          stock: Number(p.stock ?? 0),
          status: p.status || 'ativo',
          soldCount: Number(p.soldCount ?? 0),
          price: Number(p.price ?? 0),
        });
      }
    }

    const enrichedItems = items.map((doc) => {
      const json = doc.toJSON() as Record<string, unknown>;
      const pubId = doc.publishedProductId ? String(doc.publishedProductId) : null;
      const live = pubId ? liveById.get(pubId) : undefined;
      return {
        ...json,
        ...(live
          ? {
              publishedStock: live.stock,
              publishedPrice: live.price,
              soldOutInStore: live.stock === 0 && live.soldCount > 0,
              inactiveInStore: (live.status !== 'ativo' || live.stock === 0) && live.soldCount === 0,
              soldPendingMypQty:
                live.soldCount > 0 && Number(doc.mypStock ?? 0) > live.stock
                  ? Math.max(0, Number(doc.mypStock ?? 0) - live.stock)
                  : 0,
            }
          : { soldOutInStore: false, inactiveInStore: false, soldPendingMypQty: 0 }),
      };
    });

    const totalOnMyp = counts.arquivado + counts.publicado + counts.alterado;
    const activePublished = Math.max(0, counts.publicado - inactivePublishedIds.length);
    const inStore = activePublished + counts.alterado;

    res.json({
      mypUsername: seller.mypUsername ?? null,
      lastSyncedAt: seller.mypLastSyncedAt ?? null,
      summary: {
        total,
        totalOnMyp,
        inStore,
        baixarMyp: baixarMypIds.length,
        arquivado: counts.arquivado,
        publicado: activePublished,
        alterado: counts.alterado,
        removido_myp: counts.removido_myp,
        totalValue: round2(totalValue),
        games: gameAgg.map((g) => ({ game: g._id, count: g.count })),
      },
      items: enrichedItems,
      pagination: {
        page,
        limit,
        total: filteredTotal,
        totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
      },
    });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao carregar arquivo do MYP.' });
  }
});

// PATCH /api/seller/myp-import/archive/item/:id
mypImportRouter.patch('/archive/item/:id', requireAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Item não encontrado.' });

    const parsed = itemPatchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Preço ou estoque inválido.' });

    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada.' });

    const update: Record<string, unknown> = {};
    if (parsed.data.customPrice !== undefined) update.customPrice = round2(parsed.data.customPrice);
    if (parsed.data.customStock !== undefined) update.customStock = parsed.data.customStock;
    if (Object.keys(update).length === 0) return res.status(400).json({ message: 'Nenhuma alteração enviada.' });

    const updated = await MypArchivedItem.findOneAndUpdate(
      { _id: id, seller: seller._id },
      { $set: update },
      { returnDocument: 'after' },
    );
    if (!updated) return res.status(404).json({ message: 'Item não encontrado no seu arquivo.' });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao atualizar item arquivado.' });
  }
});

// PATCH /api/seller/myp-import/archive/bulk-price
mypImportRouter.patch('/archive/bulk-price', requireAuth, async (req, res) => {
  try {
    const parsed = bulkPriceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Parâmetros de ajuste de preço inválidos.' });

    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada.' });

    const filter: Record<string, unknown> = { seller: seller._id };
    if (parsed.data.itemIds && parsed.data.itemIds.length > 0) {
      const validIds = parsed.data.itemIds.filter((id) => mongoose.isValidObjectId(id));
      if (validIds.length === 0) return res.status(400).json({ message: 'Nenhum item válido selecionado.' });
      filter._id = { $in: validIds };
    } else if (parsed.data.scope === 'all_arquivado') {
      filter.syncState = 'arquivado';
    } else if (parsed.data.scope === 'all_alterado') {
      filter.syncState = 'alterado';
    } else if (parsed.data.scope === 'all') {
      filter.syncState = { $in: ['arquivado', 'alterado'] };
    } else {
      return res.status(400).json({ message: 'Selecione itens ou um escopo para ajustar.' });
    }
    if (parsed.data.game) filter.game = parsed.data.game;

    const docs = await MypArchivedItem.find(filter, '_id mypPrice').lean();
    if (docs.length === 0) return res.json({ updatedCount: 0 });

    const ops = docs.map((d) => ({
      updateOne: {
        filter: { _id: d._id, seller: seller._id },
        update: { $set: { customPrice: applyPercentAdjustment(d.mypPrice, parsed.data.percent) } },
      },
    }));
    await MypArchivedItem.bulkWrite(ops, { ordered: false });

    res.json({ updatedCount: docs.length });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao aplicar ajuste de preço em lote.' });
  }
});

// DELETE /api/seller/myp-import/archive/items
mypImportRouter.delete('/archive/items', requireAuth, async (req, res) => {
  try {
    const parsed = deleteItemsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Selecione ao menos um item.' });

    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada.' });

    const validIds = parsed.data.itemIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) return res.status(400).json({ message: 'Nenhum item válido.' });

    // Remove apenas do arquivo MYP; nunca apaga Product já publicado na vitrine.
    const result = await MypArchivedItem.deleteMany({ _id: { $in: validIds }, seller: seller._id });
    res.json({ deletedCount: result.deletedCount ?? 0 });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao remover itens do arquivo.' });
  }
});

// POST /api/seller/myp-import/publish
// Única rota que cria ou atualiza Product na vitrine — sempre acionada manualmente pelo lojista.
mypImportRouter.post('/publish', requireAuth, async (req, res) => {
  try {
    const parsed = publishSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Parâmetros de publicação inválidos.' });

    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada.' });
    if (!seller.mypUsername) {
      return res.status(400).json({ message: 'Nenhuma loja MYP vinculada no momento.' });
    }

    const filter: Record<string, unknown> = { seller: seller._id };
    if (parsed.data.mode === 'selected') {
      const validIds = (parsed.data.itemIds || []).filter((id) => mongoose.isValidObjectId(id));
      if (validIds.length === 0) return res.status(400).json({ message: 'Selecione ao menos uma carta para publicar.' });
      filter._id = { $in: validIds };
    } else if (parsed.data.mode === 'all_arquivado') {
      filter.syncState = 'arquivado';
    } else if (parsed.data.mode === 'all_alterado') {
      filter.syncState = 'alterado';
    }
    if (parsed.data.game) filter.game = parsed.data.game;

    const totalMatching = await MypArchivedItem.countDocuments(filter);
    if (totalMatching === 0) {
      return res.json({ publishedCount: 0, updatedCount: 0, skippedCount: 0, remainingCount: 0, errors: [] });
    }

    const batch = await MypArchivedItem.find(filter).limit(PUBLISH_BATCH_LIMIT);
    const pubIds = batch
      .map((item) => item.publishedProductId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id));

    const existingProductsMap = new Map<string, any>();
    if (pubIds.length > 0) {
      const found = await Product.find({ _id: { $in: pubIds }, seller: seller._id });
      for (const p of found) existingProductsMap.set(String(p._id), p);
    }

    let publishedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: { itemId: string; name: string; message: string }[] = [];

    for (const item of batch) {
      try {
        const pubIdStr = item.publishedProductId ? String(item.publishedProductId) : null;
        const existingProd = pubIdStr ? existingProductsMap.get(pubIdStr) ?? null : null;
        const action = resolvePublishAction(
          { syncState: item.syncState, publishedProductId: pubIdStr },
          Boolean(existingProd),
        );

        if (action === 'skip') {
          skippedCount++;
          continue;
        }

        const price = round2(Math.max(0.1, item.customPrice));
        const stock = Math.max(0, Math.floor(item.customStock));
        const status = stock > 0 ? 'ativo' : 'inativo';

        if (action === 'update' && existingProd) {
          existingProd.price = price;
          existingProd.stock = stock;
          if (stock === 0 && existingProd.status === 'ativo') existingProd.status = 'inativo';
          else if (stock > 0 && existingProd.status === 'inativo') existingProd.status = 'ativo';
          await existingProd.save();

          item.syncState = 'publicado';
          item.publishedPrice = price;
          item.publishedStock = stock;
          await item.save();
          updatedCount++;
          continue;
        }

        // action === 'create' (também cobre idempotência se já houver Product com mesmo mypStockKey)
        let product = await Product.findOne({ seller: seller._id, mypStockKey: item.mypStockKey });
        if (product) {
          product.price = price;
          product.stock = stock;
          product.status = status;
          await product.save();
          updatedCount++;
        } else {
          product = await Product.create({
            name: item.name,
            description: item.originalName ? `${item.originalName} · ${item.setName}`.trim() : item.setName,
            price,
            game: item.game,
            category: 'single',
            type: 'colorless',
            condition: item.condition,
            rarity: 'common',
            setName: item.setName,
            cardNumber: item.cardNumber,
            seller: seller._id,
            stock,
            status,
            imageUrl: item.imageUrl,
            imageZoomUrl: item.imageZoomUrl || item.imageUrl,
            catalogRef: item.catalogRef,
            cardLanguage: item.cardLanguage,
            variant: item.variant,
            mypStockKey: item.mypStockKey,
          });
          publishedCount++;
        }

        item.publishedProductId = product._id;
        item.publishedPrice = price;
        item.publishedStock = stock;
        item.syncState = 'publicado';
        await item.save();
      } catch (err: any) {
        errors.push({
          itemId: String(item._id),
          name: item.name,
          message: err?.message || 'Erro ao publicar carta.',
        });
      }
    }

    const remainingCount = Math.max(0, totalMatching - batch.length);
    res.json({ publishedCount, updatedCount, skippedCount, remainingCount, errors });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao publicar cartas na vitrine.' });
  }
});

// POST /api/seller/myp-import/pause-removed
// Ação manual do lojista para pausar (stock=0, inativo) na vitrine cartas que sumiram do MYP.
mypImportRouter.post('/pause-removed', requireAuth, async (req, res) => {
  try {
    const parsed = pauseRemovedSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Parâmetros inválidos.' });

    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada.' });

    const filter: Record<string, unknown> = { seller: seller._id, syncState: 'removido_myp' };
    if (parsed.data.mode === 'selected') {
      const validIds = (parsed.data.itemIds || []).filter((id) => mongoose.isValidObjectId(id));
      if (validIds.length === 0) return res.status(400).json({ message: 'Selecione ao menos uma carta.' });
      filter._id = { $in: validIds };
    }

    const docs = await MypArchivedItem.find(filter).lean();
    if (docs.length === 0) return res.json({ pausedCount: 0 });

    const productIds = docs
      .map((d) => d.publishedProductId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id));

    if (productIds.length > 0) {
      await Product.updateMany(
        { _id: { $in: productIds }, seller: seller._id },
        { $set: { stock: 0, status: 'inativo' } },
      );
    }

    await MypArchivedItem.deleteMany({ _id: { $in: docs.map((d) => d._id) }, seller: seller._id });
    res.json({ pausedCount: productIds.length, clearedArchiveCount: docs.length });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao pausar cartas removidas.' });
  }
});

// DELETE /api/seller/myp-import/unlink
mypImportRouter.delete('/unlink', requireAuth, async (req, res) => {
  try {
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada.' });

    abortSellerSync(String(seller._id));
    await Promise.all([
      Seller.updateOne({ _id: seller._id }, { $unset: { mypUsername: 1, mypLastSyncedAt: 1 } }),
      MypArchivedItem.deleteMany({ seller: seller._id }),
    ]);

    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Erro ao desvincular loja MYP.' });
  }
});
