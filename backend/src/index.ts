import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import QRCode from 'qrcode';
import { installErrorAlerts, recordCorsBlocked } from './devAlert.js';

installErrorAlerts();
import {
  authRouter,
  bulkCreateLimiter,
  limiter,
  loadUser,
  orderLimiter,
  productLimiter,
  quoteLimiter,
  requireAdmin,
  requireAuth,
  searchLimiter,
  uploadLimiter,
} from './auth.js';
import { executeAutoQuarantine } from './securitySentinel.js';
import { cloudinaryEnabled, uploadImage } from './cloudinary.js';
import { resolveCardById, searchCards, searchCardsBySet } from './cardSearch.js';
import { searchSets, getSetMarketEstimate, getSetsForGame } from './setCatalog.js';
import { resolveTcgCardById, searchTcgCards } from './tcg/registry.js';
import { resolveSealedById, searchSealedCatalog } from './sealedCatalog.js';
import {
  autoConfirmOverdueDeliveries,
  isFeeCategory,
  maybeConfirmOrder,
  maybeShipOrder,
  releaseDeliveredOrderGroups,
  releaseOverdueOrders,
  resolveSellerCommission,
} from './commission.js';
import {
  deductOrderStockIfNeeded,
  restoreOrderStockIfDeducted,
  stockRestorePipeline,
  stockSalePipeline,
} from './orderStock.js';
import { config } from './config.js';
import { buildOffersFilter } from './offersFilter.js';
import { groupEditionsByNormalizedSetName } from './sellerEditions.js';
import {
  CARD_TYPES,
  CARD_VARIANTS,
  CATEGORIES,
  CONDITIONS,
  COUPON_TYPES,
  EXTENDED_GAMES,
  GAME_CARD_ATTRIBUTES,
  GAME_IDS,
  LANGUAGES,
  ORDER_STATUSES,
  type PixKeyType,
  PIX_KEY_TYPES,
  PRODUCT_STATUSES,
  RARITIES,
  TOP_GAMES,
  buildOffersStructuredData,
  buildProductStructuredData,
  deliveryOptions,
  inferGameFromProduct,
  type Category,
} from './data.js';
import { brl, mails } from './mail.js';
import { Auction, CommissionLedgerEntry, Coupon, MypArchivedItem, Notification, Order, type OrderDoc, Product, type ProductDoc, Review, Seller, Settings, User, WithdrawalRequest } from './models.js';
import { checkCoupon, normalizeCouponCode, resolveCouponDiscount, splitProportionally } from './coupons.js';
import { onlyDigits } from './cpf.js';
import { hasOpenOrApprovedPayment, mpEnabled } from './mercadopago.js';
import { sentKeysOnly } from './patch.js';
import { notificationsRouter } from './notifications.js';
import { notify } from './notify.js';
import { paymentsRouter } from './payments.js';
import { buildPixPayload, isValidPixKey, normalizePixKey, pixKeyValidationMessage } from './pix.js';
import { buyShippingLabel, checkShipmentStatus, quoteCorreios } from './melhorEnvio.js';
import { computeOverallStars, recomputeSellerRating } from './reviews.js';
import { backfillProductDefaults, seedIfEmpty } from './seed.js';
import { recordHit, getAnalyticsSummary, seedDemoAnalytics, clearDemoAnalytics } from './analyticsController.js';
import { auctionRouter, adminAuctionRouter, sellerAuctionRouter } from './auctionRoutes.js';
import { mypImportRouter } from './mypImportRoutes.js';
import { deckRouter } from './deckRoutes.js';
import { abortSellerSync } from './mypStoreImporter.js';
import { startAuctionWorker } from './auctionWorker.js';

const app = express();
// Atrás de um proxy reverso (Render, nginx etc.), sem isso o Express vê o IP do proxy em vez do
// cliente, e o rate-limiter por IP de auth.ts passaria a tratar todo mundo como o mesmo IP.
if (config.isProd) app.set('trust proxy', 1);

// Compressão gzip nativa (zero-deps via node:zlib) para respostas JSON/HTML/XML >= 1KB.
// Nunca toca em SSE (text/event-stream) nem em binários já comprimidos.
app.use((req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept.includes('gzip')) return next();
  const origSend = res.send.bind(res);
  res.send = ((body?: any) => {
    if (res.headersSent || res.getHeader('Content-Encoding')) return origSend(body);
    const ct = String(res.getHeader('Content-Type') || '');
    if (ct.includes('text/event-stream')) return origSend(body);
    const isCompressible =
      !ct ||
      ct.includes('application/json') ||
      ct.includes('text/') ||
      ct.includes('javascript') ||
      ct.includes('xml') ||
      ct.includes('svg');
    if (!isCompressible || body == null) return origSend(body);
    const buf = Buffer.isBuffer(body)
      ? body
      : typeof body === 'string'
        ? Buffer.from(body)
        : Buffer.from(JSON.stringify(body));
    if (buf.length < 1024) return origSend(body);
    if (!ct && !Buffer.isBuffer(body) && typeof body !== 'string') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    const gz = zlib.gzipSync(buf, { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Length', String(gz.length));
    return origSend(gz);
  }) as typeof res.send;
  next();
});

// Redirecionamento canônico de itacaretcg.com para itacaretcg.com.br
app.use((req, res, next) => {
  if (req.path.startsWith('/.well-known')) return next();
  const host = ((req.headers['x-forwarded-host'] as string) || req.headers.host || '').split(':')[0]?.toLowerCase();
  if (host === 'itacaretcg.com' || host === 'www.itacaretcg.com') {
    return res.redirect(301, `https://itacaretcg.com.br${req.originalUrl}`);
  }
  next();
});

// Security Headers HTTP (HSTS, No-Sniff, X-Frame-Options) com liberação para recursos cruzados
app.use(
  helmet({
    // O próprio Express abaixo serve o SPA (express.static + catch-all de index.html) - essa
    // CSP vale pra página de verdade, não só pra respostas de API. Vai apertada em script/object/
    // frame (onde um XSS ou dependência comprometida realmente executaria código) e larga em
    // img-src: as cartas vêm de vários CDNs externos por TCG (Cloudinary, pokemontcg.io, mypcards,
    // tcgdex, digimoncard.io, ygoprodeck, scrydex...) e travar numa allowlist exaustiva arrisca
    // quebrar imagem de carta de verdade se esquecer um domínio - "https:" genérico ainda bloqueia
    // http sem criptografia e golpes via data:/javascript: em atributo de imagem.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https:'],
        // viacep.com.br: único fetch externo feito pelo frontend (autocomplete de CEP na
        // configuração de frete do admin) — tudo o mais já é relativo (API_BASE), cai em 'self'.
        connectSrc: ["'self'", 'https://viacep.com.br'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }),
);

app.use(
  '/api',
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (
        origin === config.siteUrl ||
        origin === config.apiUrl ||
        origin === 'https://itacaretcg.com.br' ||
        origin === 'https://www.itacaretcg.com.br' ||
        origin.endsWith('.onrender.com') ||
        /^http:\/\/localhost:\d+$/.test(origin)
      ) {
        return cb(null, true);
      }
      recordCorsBlocked(origin);
      return cb(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json());
app.use(loadUser);
app.use('/api/auth', authRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/auctions', auctionRouter);
app.use('/api/admin/auctions', adminAuctionRouter);
app.use('/api/seller/auctions', sellerAuctionRouter);
app.use('/api/seller/myp-import', mypImportRouter);
app.use('/api/decks', deckRouter);

app.post('/api/internal/security/quarantine', async (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  // Segredo dedicado só pra esse canal — nunca cai pro token de telemetria de saída nem pro
  // JWT_SECRET de sessão de usuário, pra não virar uma segunda porta de entrada pra quem
  // descobrir qualquer um desses outros valores.
  const expectedToken = process.env.INTERNAL_SECURITY_TOKEN || '';

  if (!token || !expectedToken || token !== expectedToken) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  try {
    const result = await executeAutoQuarantine(req.body || {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || 'internal_error' });
  }
});

// Encaminha erros de handlers async para o middleware de erro.
const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

app.post('/api/analytics/hit', wrap(recordHit));

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round2 = (n: number) => Math.round(n * 100) / 100;

// Devolve o produto com `seller` como {id, name} (o que o frontend espera). Suporta tanto Documents quanto objetos planos (.lean())
const presentProduct = (doc: any) => {
  const plain = typeof doc?.toJSON === 'function' ? doc.toJSON() : doc;
  const { seller, ...rest } = plain || {};
  const isPopulated = seller && typeof seller === 'object' && 'name' in seller;
  return {
    ...rest,
    id: String(rest.id || rest._id),
    seller: isPopulated ? seller.name : 'Vendedor',
    sellerId: isPopulated ? String(seller._id ?? seller.id) : String(seller),
    sellerIsOfficial: isPopulated ? Boolean(seller.isOfficial) : false,
    ...(isPopulated && Number(seller.ratingAvg) > 0 && Number(seller.ratingCount) > 0
      ? { sellerRatingAvg: Number(seller.ratingAvg), sellerRatingCount: Number(seller.ratingCount) }
      : {}),
  };
};

// Quantos anúncios ativos (de qualquer vendedor) têm o mesmo catalogRef — "mesma carta/produto,
// vários vendedores" (MyPcards chama isso de "Ver ofertas"). Anúncio preenchido à mão
// (catalogRef vazio) nunca agrupa: offersCount sempre 1, fromPrice é o próprio preço.
async function attachOffers<T extends { catalogRef: string; price: number }>(items: T[]) {
  const refs = [...new Set(items.map((i) => i.catalogRef).filter(Boolean))];
  const byRef = refs.length
    ? new Map(
        (
          await Product.aggregate<{ _id: string; n: number; minPrice: number }>([
            { $match: { status: 'ativo', catalogRef: { $in: refs } } },
            { $group: { _id: '$catalogRef', n: { $sum: 1 }, minPrice: { $min: '$price' } } },
          ])
        ).map((r) => [r._id, r]),
      )
    : new Map<string, { n: number; minPrice: number }>();
  return items.map((i) => {
    const agg = i.catalogRef ? byRef.get(i.catalogRef) : undefined;
    return { ...i, offersCount: agg?.n ?? 1, fromPrice: agg?.minPrice ?? i.price };
  });
}

async function enrichOrderItems<T extends Record<string, any>>(items: T[]): Promise<T[]> {
  const missingProductIds = items
    .filter((it) => !it.imageUrl || !it.cardNumber)
    .map((it) => String(it.product))
    .filter((id) => mongoose.isValidObjectId(id));

  if (missingProductIds.length === 0) return items;

  const products = await Product.find(
    { _id: { $in: missingProductIds } },
    'imageUrl imageZoomUrl cardNumber setName game rarity condition',
  ).lean();
  const prodById = new Map(products.map((p) => [String(p._id), p]));

  return items.map((it) => {
    const p = prodById.get(String(it.product));
    return {
      ...it,
      cardNumber: it.cardNumber || p?.cardNumber || '',
      setName: it.setName || p?.setName || '',
      imageUrl: it.imageUrl || p?.imageUrl || '',
      imageZoomUrl: it.imageZoomUrl || p?.imageZoomUrl || p?.imageUrl || '',
      game: it.game || p?.game || 'pokemon',
      rarity: it.rarity || p?.rarity || '',
      condition: it.condition || p?.condition || '',
    };
  });
}

// Logo padrão da loja oficial (Itacaré TCG) quando não houver imagem personalizada enviada no admin.
const OFFICIAL_DEFAULT_LOGO = '/logo.webp';
function resolveSellerLogoUrl(seller?: { logoUrl?: string | null; isOfficial?: boolean } | null): string {
  const direct = (seller?.logoUrl ?? '').trim();
  if (direct) return direct;
  return seller?.isOfficial ? OFFICIAL_DEFAULT_LOGO : '';
}

const sellerLogoUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => !v || v.startsWith('http://') || v.startsWith('https://') || v.startsWith('/'), 'URL de imagem inválida');

// Calcula o QR do Pix na hora da leitura em vez de guardar a imagem no banco: o texto
// "copia e cola" (pixPayload) é tudo que precisa ficar salvo, a imagem é derivada dele.
function resolveSellerWhatsapp(
  seller: { whatsapp?: string; isOfficial?: boolean; userId?: unknown } | undefined,
  ownerPhoneByUserId: Map<string, string>,
  officialWhatsapp: string,
): string {
  if (!seller) return '';
  const direct = (seller.whatsapp ?? '').trim();
  if (onlyDigits(direct).length >= 10) return direct;
  if (seller.isOfficial && onlyDigits(officialWhatsapp).length >= 10) return officialWhatsapp.trim();
  if (seller.userId) {
    const fallback = (ownerPhoneByUserId.get(String(seller.userId)) ?? '').trim();
    if (onlyDigits(fallback).length >= 10) return fallback;
  }
  return '';
}

const presentOrder = async (doc: InstanceType<typeof Order>) => {
  const json = doc.toJSON() as unknown as ReturnType<typeof doc.toJSON> & {
    status: string;
    paymentGroups: {
      seller: string;
      sellerName: string;
      method: string;
      status: string;
      amount: number;
      pixKey?: string;
      pixPayload?: string;
      mpPixQrCode?: string;
      buyerMarkedPaidAt?: Date | string;
    }[];
    items: Array<any>;
  };
  const sellerIds = [...new Set(json.paymentGroups.map((g) => g.seller))];
  const sellers = sellerIds.length
    ? await Seller.find({ _id: { $in: sellerIds } }, 'logoUrl name city pixKeyType whatsapp isOfficial userId')
    : [];
  const sellerById = new Map(sellers.map((s) => [String(s._id), s]));

  const hasPaidOrNotifiedGroup =
    json.status !== 'cancelado' && json.paymentGroups.some((g) => g.status === 'pago' || Boolean(g.buyerMarkedPaidAt));
  let officialWhatsapp = '';
  const ownerPhoneByUserId = new Map<string, string>();
  if (hasPaidOrNotifiedGroup) {
    const needOfficial = sellers.some((s) => s.isOfficial && onlyDigits(s.whatsapp || '').length < 10);
    const ownerUserIds = sellers
      .filter((s) => !s.isOfficial && onlyDigits(s.whatsapp || '').length < 10 && s.userId)
      .map((s) => s.userId!);
    const [settings, owners] = await Promise.all([
      needOfficial ? getSettings() : Promise.resolve(null),
      ownerUserIds.length ? User.find({ _id: { $in: ownerUserIds } }, 'phone').lean() : Promise.resolve([]),
    ]);
    if (settings) officialWhatsapp = settings.contactWhatsapp || '';
    for (const u of owners) {
      if (u.phone) ownerPhoneByUserId.set(String(u._id), u.phone);
    }
  }

  const items = await enrichOrderItems(json.items || []);
  const paymentGroups = await Promise.all(
    json.paymentGroups.map(async (g) => {
      const seller = sellerById.get(String(g.seller));
      let pixKey = g.pixKey;
      let pixPayload = g.pixPayload;
      // Pedidos pendentes antigos podem ter sido gravados com telefone sem +55 ou CPF/CNPJ com
      // pontuação — normaliza na leitura para destravar o pagamento sem precisar refazer o pedido.
      if (json.status !== 'cancelado' && g.method === 'pix_direto' && g.status === 'pendente' && pixKey) {
        const normalizedKey = normalizePixKey(pixKey, seller?.pixKeyType);
        if (normalizedKey && normalizedKey !== pixKey) {
          pixKey = normalizedKey;
          pixPayload = buildPixPayload({
            pixKey: normalizedKey,
            pixKeyType: seller?.pixKeyType,
            merchantName: g.sellerName || seller?.name || 'Loja',
            merchantCity: seller?.city || 'Brasil',
            amount: g.amount,
          });
        }
      }
      const canSeeWhatsapp = json.status !== 'cancelado' && (g.status === 'pago' || Boolean(g.buyerMarkedPaidAt));
      const sellerWhatsapp = canSeeWhatsapp
        ? resolveSellerWhatsapp(seller, ownerPhoneByUserId, officialWhatsapp)
        : undefined;
      let result: typeof g & {
        sellerLogoUrl: string;
        sellerWhatsapp?: string;
        pixQrDataUrl?: string;
        mpPixQrDataUrl?: string;
      } = {
        ...g,
        ...(pixKey !== undefined ? { pixKey } : {}),
        ...(pixPayload !== undefined ? { pixPayload } : {}),
        ...(sellerWhatsapp ? { sellerWhatsapp } : {}),
        sellerLogoUrl: resolveSellerLogoUrl(seller),
      };
      if (g.method === 'pix_direto' && pixPayload) {
        const pixQrDataUrl = await QRCode.toDataURL(pixPayload).catch(() => undefined);
        result = { ...result, pixQrDataUrl };
      }
      // Pix via Mercado Pago: o QR visual é sempre gerado na hora a partir do código "copia e
      // cola" salvo (`mpPixQrCode`) — nunca guardamos a imagem em base64 no banco, igual o Pix
      // direto acima (ver createPixPayment em mercadopago.ts).
      if (g.mpPixQrCode) {
        const mpPixQrDataUrl = await QRCode.toDataURL(g.mpPixQrCode).catch(() => undefined);
        result = { ...result, mpPixQrDataUrl };
      }
      return result;
    }),
  );
  return { ...json, items, paymentGroups };
};

const clampInt = (v: unknown, def: number, min: number, max: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    db: mongoose.connection.readyState === 1,
    commit: process.env.RENDER_GIT_COMMIT || '',
  });
});

const SORTS: Record<string, Record<string, 1 | -1>> = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
};

const PRODUCTS_LIST_CACHE_TTL_MS = 60_000;
const productsListCache = new Map<string, { expiresAt: number; payload: unknown }>();

app.get(
  '/api/products',
  productLimiter,
  wrap(async (req, res) => {
    const cacheKey = req.originalUrl;
    const nowMs = Date.now();
    const cachedHit = productsListCache.get(cacheKey);
    if (cachedHit && cachedHit.expiresAt > nowMs) {
      res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=45');
      return res.json(cachedHit.payload);
    }

    const q = req.query as Record<string, string | undefined>;
    const andClauses: Record<string, unknown>[] = [{ status: 'ativo' }];

    if (q.category) {
      const cats = Array.isArray(q.category) ? q.category.map(String) : [String(q.category)];
      andClauses.push(cats.length > 1 ? { category: { $in: cats } } : { category: cats[0] });
    }
    if (q.type) andClauses.push({ type: String(q.type) });
    if (q.condition) andClauses.push({ condition: String(q.condition) });
    if (q.rarity) andClauses.push({ rarity: String(q.rarity) });
    if (q.setName) {
      const sn = String(q.setName).trim();
      const stripped = sn.replace(/^ME:\s*/i, '');
      andClauses.push({
        $or: [{ setName: sn }, { setName: stripped }, { setName: `ME: ${stripped}` }],
      });
    }
    const targetSeller = q.sellerId || q.seller;
    if (targetSeller && mongoose.isValidObjectId(targetSeller)) andClauses.push({ seller: targetSeller });

    if (q.game) {
      const g = String(q.game);
      if (q.category === 'acessorio') {
        // Na categoria acessórios, inclui tanto os acessórios do jogo quanto os universais (sleeves, toploaders etc.)
        andClauses.push({ $or: [{ game: g }, { game: 'universal' }] });
      } else {
        andClauses.push({ game: g });
      }
    }

    if (q.variant && (CARD_VARIANTS as readonly string[]).includes(String(q.variant))) {
      andClauses.push({ variant: String(q.variant) });
    }

    if (q.q?.trim()) {
      const searchTerm = q.q.trim().slice(0, 60);
      const rx = new RegExp(escapeRegex(searchTerm), 'i');
      andClauses.push({ $or: [{ name: rx }, { description: rx }, { setName: rx }, { cardNumber: rx }] });
    }

    const min = q.minPrice ? Number(q.minPrice) : undefined;
    const max = q.maxPrice ? Number(q.maxPrice) : undefined;
    if (Number.isFinite(min) || Number.isFinite(max)) {
      andClauses.push({
        price: {
          ...(Number.isFinite(min) ? { $gte: min } : {}),
          ...(Number.isFinite(max) ? { $lte: max } : {}),
        },
      });
    }

    const filter = andClauses.length === 1 ? andClauses[0]! : { $and: andClauses };

    const page = clampInt(q.page, 1, 1, 10_000);
    const pageSize = clampInt(q.limit, 24, 1, 60);
    const sort = SORTS[q.sort ?? ''] ?? SORTS.newest!;

    // Conta quantos produtos cada opção de um filtro traria, dado o resto dos filtros já ativos
    const countBy = async (field: 'category' | 'condition') => {
      const clausesWithoutField = andClauses.filter((c) => !Object.prototype.hasOwnProperty.call(c, field));
      const matchFilter = clausesWithoutField.length === 1 ? clausesWithoutField[0]! : { $and: clausesWithoutField };
      const rows = await Product.aggregate<{ _id: string; n: number }>([{ $match: matchFilter }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }]);
      return Object.fromEntries(rows.map((r) => [r._id, r.n]));
    };

    const accCountPromise = q.game
      ? (() => {
          const g = String(q.game);
          const accFilterClauses = andClauses.filter((c) => {
            if (Object.prototype.hasOwnProperty.call(c, 'category')) return false;
            if (Object.prototype.hasOwnProperty.call(c, 'game')) return false;
            if (c.$or && Array.isArray(c.$or)) {
              const hasGameCondition = c.$or.some((item) => item && typeof item === 'object' && 'game' in item);
              if (hasGameCondition) return false;
            }
            return true;
          });
          return Product.countDocuments({
            $and: [
              ...accFilterClauses,
              { category: 'acessorio' },
              { $or: [{ game: g }, { game: 'universal' }] },
            ],
          });
        })()
      : Promise.resolve(null);

    const [items, total, categoryFacet, conditionFacet, accCount] = await Promise.all([
      Product.find(filter)
        .select('-setItems -deckItems -description')
        .sort(sort)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate('seller', 'name isOfficial')
        .lean(),
      Product.countDocuments(filter),
      countBy('category'),
      countBy('condition'),
      accCountPromise,
    ]);

    if (accCount !== null) {
      categoryFacet.acessorio = accCount;
    }

    const payload = {
      items: await attachOffers(items.map(presentProduct)),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      facets: { category: categoryFacet, condition: conditionFacet },
    };

    if (productsListCache.size >= 120) {
      const oldestKey = productsListCache.keys().next().value;
      if (oldestKey) productsListCache.delete(oldestKey);
    }
    productsListCache.set(cacheKey, { expiresAt: Date.now() + PRODUCTS_LIST_CACHE_TTL_MS, payload });

    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=45');
    res.json(payload);
  }),
);

app.get('/api/products/featured', wrap(async (_req, res) => {
  const docs = await Product.find({ status: 'ativo' })
    .select('-setItems -deckItems -description')
    .sort({ createdAt: 1 })
    .limit(4)
    .populate('seller', 'name isOfficial')
    .lean();
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
  res.json(await attachOffers(docs.map(presentProduct)));
}));

app.get('/api/products/latest', wrap(async (_req, res) => {
  const docs = await Product.find({ status: 'ativo' })
    .select('-setItems -deckItems -description')
    .sort({ createdAt: -1 })
    .limit(3)
    .populate('seller', 'name isOfficial')
    .lean();
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
  res.json(await attachOffers(docs.map(presentProduct)));
}));

// Todo anúncio ativo escolhido no buscador (CardPicker/CatalogPicker) pela mesma carta/produto
// oficial — "mesma carta, vários vendedores" (ver attachOffers). Precisa vir antes de /:id pra
// não ser engolida pela rota de id.
type OfferReference = {
  name: string; imageUrl: string; imageZoomUrl: string; setName: string;
  number?: string; rarity?: string; artist?: string; sourceUrl?: string; sourceLabel?: string;
  setRef?: string;
  refType: 'card' | 'sealed';
  game?: string;
};

app.get(
  '/api/products/offers/:catalogRef',
  limiter(240, 60_000),
  wrap(async (req, res) => {
    const ref = String(req.params.catalogRef);
    if (!ref) return res.json({ reference: null, offers: [] });

    const q = req.query as Record<string, string | undefined>;
    const optionalFilters = buildOffersFilter(q);

    let docs = await Product.find({ status: 'ativo', catalogRef: ref, ...optionalFilters }).sort({ price: 1 }).populate('seller', 'name isOfficial ratingAvg');
    if (docs.length === 0 && ref.startsWith('card:ptcg:me55-')) {
      const numPart = ref.replace('card:ptcg:me55-', '').padStart(3, '0');
      docs = await Product.find({
        status: 'ativo',
        setName: { $in: ['ME: 30th Celebration', '30th Celebration'] },
        $or: [{ cardNumber: numPart }, { cardNumber: `${numPart}/128` }],
        ...optionalFilters,
      }).sort({ price: 1 }).populate('seller', 'name isOfficial ratingAvg');
    }

    const minRating = q.minRating ? Number(q.minRating) : undefined;
    if (Number.isFinite(minRating)) {
      docs = docs.filter((d: any) => (d.seller?.ratingAvg ?? 0) >= minRating!);
    }

    const offers = await attachOffers(docs.map(presentProduct));

    let reference: OfferReference | null = null;
    if (offers.length > 0) {
      const first = offers[0]!;
      reference = {
        name: first.name, imageUrl: first.imageUrl, imageZoomUrl: first.imageZoomUrl, setName: first.setName,
        number: first.cardNumber, rarity: first.rarity,
        refType: ref.startsWith('sealed:') ? 'sealed' : 'card',
        game: first.game || inferGameFromProduct(ref, first.setName, first.name) || 'pokemon',
      };
    } else {
      // Ninguém vende ainda: resolve a referência direto na fonte (só o primeiro ":" separa o
      // tipo do id — ids de ptcg:/tcgdex: têm ":" dentro deles). try/catch como última rede: se
      // a fonte externa devolver algo com formato inesperado que nem o guard de resolveCardById
      // previu, vira "não encontrado" em vez de 500 — Review Focus explícito do plano.
      try {
        const sep = ref.indexOf(':');
        const prefix = sep === -1 ? '' : ref.slice(0, sep);
        const rawId = sep === -1 ? '' : ref.slice(sep + 1);
        if (prefix === 'card') {
          const hit = await resolveTcgCardById(rawId);
          if (hit) {
            reference = {
              name: hit.name, imageUrl: hit.imageUrl, imageZoomUrl: hit.imageLarge, setName: hit.set,
              number: hit.number, rarity: hit.rarity, artist: hit.artist || undefined,
              // Atribuição obrigatória pelos termos de uso do MYP Cards sempre que os dados
              // deles aparecem — só cartas resolvidas via hit.id "myp:..." têm sourceUrl aqui.
              sourceUrl: hit.sourceUrl || undefined, sourceLabel: hit.sourceUrl ? 'MYP Cards' : undefined,
              setRef: hit.setRef || undefined,
              refType: 'card',
              game: hit.game || inferGameFromProduct(rawId, hit.set, hit.name) || 'pokemon',
            };
          }
        } else if (prefix === 'sealed') {
          const hit = await resolveSealedById(rawId);
          if (hit) {
            reference = {
              name: hit.name, imageUrl: hit.imageUrl, imageZoomUrl: hit.imageZoomUrl, setName: hit.setName,
              sourceUrl: hit.sourceUrl || undefined, sourceLabel: hit.sourceUrl ? 'TCGplayer' : undefined,
              refType: 'sealed',
              game: inferGameFromProduct(rawId, hit.setName, hit.name) || 'pokemon',
            };
          }
        }
      } catch {
        reference = null;
      }
    }

    res.json({ reference, offers });
  }),
);

app.get(
  '/api/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id).populate('seller', 'name isOfficial ratingAvg ratingCount');
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    const [withOffers] = await attachOffers([presentProduct(doc)]);
    res.json(withOffers);
  }),
);

const DEFAULT_CONTACT_EMAIL = 'itacaretcg@gmail.com';
const SETTINGS_CACHE_TTL_MS = 60_000;
type SettingsDoc = NonNullable<Awaited<ReturnType<typeof Settings.findOne>>>;
let settingsCache: { expiresAt: number; doc: SettingsDoc } | null = null;

async function getSettings(opts?: { fresh?: boolean }): Promise<SettingsDoc> {
  if (!opts?.fresh && settingsCache && settingsCache.expiresAt > Date.now()) {
    return settingsCache.doc;
  }
  const existing = await Settings.findOne({ key: 'platform' });
  if (existing) {
    let changed = false;
    if (!existing.deliveryOptions.some((d) => d.id === 'retirada')) {
      const defaultRetirada = deliveryOptions.find((d) => d.id === 'retirada');
      if (defaultRetirada) {
        existing.deliveryOptions.unshift(defaultRetirada);
        changed = true;
      }
    }
    if (!existing.pickupAddress) {
      existing.pickupAddress = 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000';
      changed = true;
    }
    if (!existing.pickupInstructions) {
      existing.pickupInstructions = 'Retirada no balcão da loja. Apresente o comprovante ou número do pedido ao chegar.';
      changed = true;
    }
    if (changed) {
      await existing.save();
    }
    settingsCache = { expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS, doc: existing };
    return existing;
  }
  const created = await Settings.create({
    key: 'platform',
    deliveryOptions,
    contactEmail: DEFAULT_CONTACT_EMAIL,
    city: 'Itacaré, Bahia',
    pickupAddress: 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000',
    pickupInstructions: 'Retirada no balcão da loja. Apresente o comprovante ou número do pedido ao chegar.',
  });
  settingsCache = { expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS, doc: created };
  return created;
}

function publicSettings(s: Awaited<ReturnType<typeof getSettings>>) {
  return {
    contactEmail: s.contactEmail,
    contactWhatsapp: s.contactWhatsapp,
    city: s.city,
    instagramUrl: s.instagramUrl,
    whatsappCommunityUrl: s.whatsappCommunityUrl,
    pickupAddress: s.pickupAddress || 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000',
    pickupInstructions: s.pickupInstructions || 'Retirada no balcão da loja. Apresente o comprovante ou número do pedido ao chegar.',
    minOrderSubtotal: typeof s.minOrderSubtotal === 'number' ? Math.max(0, s.minOrderSubtotal) : 10,
  };
}

app.get(
  '/api/site',
  wrap(async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(publicSettings(await getSettings()));
  }),
);

app.get(
  '/api/delivery',
  wrap(async (_req, res) => {
    const settings = await getSettings();
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(settings.deliveryOptions.map((d) => d.toJSON()));
  }),
);

app.get(
  '/api/partners',
  wrap(async (_req, res) => {
    const settings = await getSettings();
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(settings.partners.map((p) => p.toJSON()));
  }),
);

app.get(
  '/api/stats',
  wrap(async (_req, res) => {
    const [products, sellers] = await Promise.all([
      Product.countDocuments({ status: 'ativo' }),
      Seller.countDocuments(),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({ products, sellers, games: 24 });
  }),
);

app.get('/api/meta', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ categories: CATEGORIES, types: CARD_TYPES, conditions: CONDITIONS, rarities: RARITIES });
});

// ---- Vendedores (loja vinculada à conta) ----
// `name` só entra no PATCH (abaixo), nunca no POST: a loja nasce com o nome do dono
// (ver Seller.create) e só pode ser renomeada depois, no painel de vendedor.
const sellerSchema = z.object({
  city: z.string().trim().min(2, 'Informe sua cidade').max(80),
  state: z.string().trim().max(2).default(''),
  bio: z.string().trim().max(400).default(''),
  pixKey: z.string().trim().max(80).default(''),
  pixKeyType: z.enum(PIX_KEY_TYPES).default('random'),
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || (onlyDigits(v).length >= 10 && onlyDigits(v).length <= 15), 'WhatsApp inválido — informe DDD + número')
    .default(''),
});
const sellerNameSchema = z.string().trim().min(2, 'O nome da loja precisa ter pelo menos 2 caracteres').max(60);

app.post(
  '/api/sellers',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = sellerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    if (parsed.data.pixKey && !isValidPixKey(parsed.data.pixKey, parsed.data.pixKeyType)) {
      return res.status(400).json({ message: pixKeyValidationMessage(parsed.data.pixKeyType) });
    }
    const user = req.currentUser!;
    if (await Seller.exists({ userId: user._id })) {
      return res.status(409).json({ message: 'Você já tem uma loja cadastrada' });
    }
    if (await Seller.exists({ email: user.email })) {
      return res.status(409).json({ message: 'Já existe uma loja com este e-mail' });
    }
    const whatsapp = req.body?.whatsapp !== undefined ? parsed.data.whatsapp : (user.phone || '');
    const seller = await Seller.create({
      name: user.name,
      email: user.email,
      city: parsed.data.city,
      state: parsed.data.state,
      bio: parsed.data.bio,
      pixKey: parsed.data.pixKey ? normalizePixKey(parsed.data.pixKey, parsed.data.pixKeyType) : '',
      pixKeyType: parsed.data.pixKeyType,
      whatsapp,
      userId: user._id,
    });
    void mails.sellerWelcome(seller.name, seller.email);
    void notify(user._id, { icon: '🏪', title: 'Sua loja está no ar!', body: 'Agora você já pode anunciar seus cards.', link: '/vender/painel' });
    res.status(201).json(seller);
  }),
);

// Listagem pública de vendedores para diretório social, busca por loja e filtros
app.get(
  '/api/sellers',
  wrap(async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const search = (q.q || '').trim().slice(0, 60);
    const gameFilter = q.game && (GAME_IDS as readonly string[]).includes(q.game) ? q.game : '';
    const sortBy = q.sort || 'featured';

    const sellerFilter: Record<string, unknown> = {};
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      sellerFilter.$or = [{ name: rx }, { city: rx }, { state: rx }, { bio: rx }];
    }

    const [sellers, activeStats, soldStats] = await Promise.all([
      Seller.find(sellerFilter)
        .select('_id name city state bio isOfficial logoUrl ratingAvg ratingCount createdAt')
        .sort({ isOfficial: -1, name: 1 })
        .lean(),
      Product.aggregate<{ _id: any; count: number; games: string[] }>([
        { $match: { status: 'ativo' } },
        {
          $group: {
            _id: '$seller',
            count: { $sum: 1 },
            games: { $addToSet: { $ifNull: ['$game', 'pokemon'] } },
          },
        },
      ]),
      Product.aggregate<{ _id: any; totalSold: number }>([
        { $group: { _id: '$seller', totalSold: { $sum: '$soldCount' } } },
      ]),
    ]);

    const activeMap = new Map(activeStats.map((c) => [String(c._id), { count: c.count, games: c.games.filter(Boolean) }]));
    const soldMap = new Map(soldStats.map((s) => [String(s._id), s.totalSold]));

    let rows = sellers.map((s) => {
      const stats = activeMap.get(String(s._id));
      return {
        id: String(s._id),
        name: s.name,
        city: s.city || '',
        state: s.state || '',
        bio: s.bio || '',
        isOfficial: Boolean(s.isOfficial),
        logoUrl: resolveSellerLogoUrl(s),
        ratingAvg: Number(s.ratingAvg ?? 0),
        ratingCount: Number(s.ratingCount ?? 0),
        createdAt: s.createdAt,
        productCount: stats?.count ?? 0,
        totalSold: soldMap.get(String(s._id)) ?? 0,
        games: stats?.games ?? [],
      };
    });

    if (gameFilter) {
      rows = rows.filter((r) => r.games.includes(gameFilter));
    }

    if (sortBy === 'products') {
      rows.sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
    } else if (sortBy === 'sales') {
      rows.sort((a, b) => b.totalSold - a.totalSold || b.productCount - a.productCount);
    } else if (sortBy === 'rating') {
      rows.sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount || b.productCount - a.productCount);
    } else if (sortBy === 'newest') {
      rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      // featured: Oficial primeiro, depois quem tem mais anúncios ativos e vendas
      rows.sort(
        (a, b) =>
          Number(b.isOfficial) - Number(a.isOfficial) ||
          b.productCount - a.productCount ||
          b.totalSold - a.totalSold ||
          a.name.localeCompare(b.name),
      );
    }

    res.json(rows);
  }),
);

app.get(
  '/api/sellers/me',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await Seller.findOne({ userId: req.currentUser!._id });
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    res.json(seller);
  }),
);

app.patch(
  '/api/sellers/me',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = sellerSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    let name: string | undefined;
    if (req.body?.name !== undefined) {
      const parsedName = sellerNameSchema.safeParse(req.body.name);
      if (!parsedName.success) return res.status(400).json({ message: parsedName.error.issues[0]?.message ?? 'Nome inválido' });
      name = parsedName.data;
    }
    const seller = await Seller.findOne({ userId: req.currentUser!._id });
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    if (name !== undefined) seller.name = name;
    const sent = sentKeysOnly(parsed.data, req.body);
    if (sent.city !== undefined) seller.city = sent.city;
    if (sent.state !== undefined) seller.state = sent.state;
    if (sent.bio !== undefined) seller.bio = sent.bio;
    if (sent.whatsapp !== undefined) seller.whatsapp = sent.whatsapp;
    if (sent.pixKey !== undefined || sent.pixKeyType !== undefined) {
      const nextType = sent.pixKeyType ?? seller.pixKeyType;
      const nextRawKey = sent.pixKey !== undefined ? sent.pixKey : seller.pixKey;
      if (nextRawKey !== '' && !isValidPixKey(nextRawKey, nextType)) {
        return res.status(400).json({ message: pixKeyValidationMessage(nextType) });
      }
      seller.pixKeyType = nextType;
      seller.pixKey = nextRawKey ? normalizePixKey(nextRawKey, nextType) : '';
    }
    await seller.save();
    res.json(seller);
  }),
);

// Logo da loja: rota separada do PATCH geral acima (mesmo padrão de /auth/me/avatar ser separado
// do PATCH /auth/me) — só grava a URL já processada pelo upload abaixo. String vazia é permitida,
// pra o vendedor conseguir remover a logo e voltar ao ícone padrão.
app.patch(
  '/api/sellers/me/logo',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = z
      .object({
        logoUrl: sellerLogoUrlSchema,
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    seller.logoUrl = parsed.data.logoUrl;
    await seller.save();
    res.json(seller);
  }),
);

// Taxa atual do vendedor (degrau de comissão) e saldo — ver commission.ts.
app.get(
  '/api/sellers/me/commission',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    const tier = resolveSellerCommission(seller);
    res.json({
      ratePercent: tier.rate,
      isCustom: tier.isCustom,
      unitsSold: seller.feeUnitsSold,
      nextTierAt: tier.nextTierAt,
      nextRatePercent: tier.nextRate,
      balancePending: seller.balancePending,
      balanceAvailable: seller.balanceAvailable,
    });
  }),
);

// Cota mensal removida — todos os vendedores podem cadastrar produtos sem limite mensal.
// Endpoint mantido por retrocompatibilidade retornando sempre isExempt: true.
app.get(
  '/api/sellers/me/monthly-quota',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    res.json({
      isExempt: true,
      count: 0,
      limit: 0,
      remaining: 999999,
    });
  }),
);

const withdrawalSchema = z.object({ amount: z.number().positive().max(1_000_000) });

// Saque manual (mesmo modelo da LigaSegura): reserva o valor na hora (sai do saldo disponível)
// e cria um pedido pendente — o admin recebe notificação, manda o Pix por fora e marca como pago.
app.post(
  '/api/sellers/me/withdrawals',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = withdrawalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Valor inválido' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    if (!seller.pixKey) return res.status(400).json({ message: 'Cadastre uma chave Pix antes de solicitar saque' });
    const amount = round2(parsed.data.amount);
    if (amount <= 0) return res.status(400).json({ message: 'O valor do saque precisa ser maior que zero' });

    // Dedução atômica no banco: previne race condition e duplo clique
    const updatedSeller = await Seller.findOneAndUpdate(
      { _id: seller._id, balanceAvailable: { $gte: amount } },
      { $inc: { balanceAvailable: -amount } },
      { returnDocument: 'after' },
    );
    if (!updatedSeller) {
      return res.status(400).json({ message: 'Saldo disponível insuficiente para este saque' });
    }

    const withdrawal = await WithdrawalRequest.create({
      seller: seller._id,
      amount,
      pixKey: seller.pixKey,
      pixKeyType: seller.pixKeyType,
    });
    void User.find({ role: 'admin' }, '_id')
      .then((admins) => {
        for (const admin of admins) {
          void notify(admin._id, { icon: '💸', title: 'Pedido de saque', body: `${seller.name} pediu ${brl(amount)}`, link: '/admin?aba=vendedores' });
        }
      })
      .catch((err) => console.error('[withdrawals] falha ao notificar admins:', err));
    res.status(201).json(withdrawal.toJSON());
  }),
);

app.get(
  '/api/sellers/me/withdrawals',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await ownSeller(req);
    if (!seller) return res.json([]);
    const list = await WithdrawalRequest.find({ seller: seller._id }).sort({ createdAt: -1 });
    res.json(list.map((w) => w.toJSON()));
  }),
);

// ---- Upload de imagens (Cloudinary) ----
// Base para fotos de produto/loja: por ora só a rota genérica; a ficha do produto ainda usa
// a arte ilustrada por tipo (ProductArt), não fotos — a próxima etapa é ligar isso ao formulário
// do vendedor.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('image/')),
});

app.post(
  '/api/uploads/image',
  requireAuth,
  uploadLimiter,
  upload.single('file'),
  wrap(async (req, res) => {
    if (!cloudinaryEnabled) return res.status(503).json({ message: 'Upload de imagens ainda não configurado (Cloudinary).' });
    if (!req.file) return res.status(400).json({ message: 'Envie um arquivo de imagem em "file".' });
    const { url } = await uploadImage(req.file.buffer, 'itacare-tcg/uploads');
    res.status(201).json({ url });
  }),
);

// Avatar do usuário: um arquivo por conta (publicId fixo = sobrescreve o anterior no Cloudinary,
// sem acumular imagens órfãs), recortado num quadrado pequeno e já otimizado.
app.post(
  '/api/uploads/avatar',
  requireAuth,
  uploadLimiter,
  upload.single('file'),
  wrap(async (req, res) => {
    if (!cloudinaryEnabled) return res.status(503).json({ message: 'Upload de imagens ainda não configurado (Cloudinary).' });
    if (!req.file) return res.status(400).json({ message: 'Envie um arquivo de imagem em "file".' });
    const { url } = await uploadImage(req.file.buffer, 'itacare-tcg/avatars', String(req.currentUser!._id));
    const avatarUrl = url.replace('/upload/', '/upload/w_256,h_256,c_fill,g_auto,q_auto,f_auto/');
    res.status(201).json({ url: avatarUrl });
  }),
);

// Logo da loja: mesmo esquema do avatar (publicId fixo = id do vendedor, sobrescreve a anterior),
// numa pasta própria pra não se misturar nem com avatares de usuário nem com a logo do site
// (essa última mora em "itacare-tcg/site", publicId "logo" — ver scripts/upload-logo.ts).
app.post(
  '/api/uploads/seller-logo',
  requireAuth,
  uploadLimiter,
  upload.single('file'),
  wrap(async (req, res) => {
    if (!cloudinaryEnabled) return res.status(503).json({ message: 'Upload de imagens ainda não configurado (Cloudinary).' });
    if (!req.file) return res.status(400).json({ message: 'Envie um arquivo de imagem em "file".' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes de enviar uma logo' });
    const { url } = await uploadImage(req.file.buffer, 'itacare-tcg/seller-logos', String(seller._id));
    const logoUrl = url.replace('/upload/', '/upload/w_256,h_256,c_fill,g_auto,q_auto,f_auto/');
    res.status(201).json({ url: logoUrl });
  }),
);

// Vitrine pública de um vendedor.
app.get(
  '/api/sellers/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const [products, soldAgg] = await Promise.all([
      Product.find({ seller: seller._id, status: 'ativo' }).sort({ createdAt: -1 }).populate('seller', 'name isOfficial'),
      // Soma por TODOS os produtos do vendedor, não só os ativos: desativar um produto já vendido
      // não deveria apagar o histórico de vendas dele.
      Product.aggregate<{ _id: null; total: number }>([
        { $match: { seller: seller._id } },
        { $group: { _id: null, total: { $sum: '$soldCount' } } },
      ]),
    ]);
    const totalSold = soldAgg[0]?.total ?? 0;
    res.json({
      ...seller.toJSON(),
      logoUrl: resolveSellerLogoUrl(seller),
      products: await attachOffers(products.map(presentProduct)),
      totalSold,
    });
  }),
);

// Edições (setName) distintas dos anúncios ativos de um vendedor, com contagem — usada pela
// aba "Edições" da vitrine pública. Agrupa pela mesma normalização de setName já usada no
// filtro de /api/products (ver incidente "30th Celebration" em groupEditionsByNormalizedSetName).
app.get(
  '/api/sellers/:id/editions',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.json([]);
    const rows = await Product.aggregate<{ _id: string; count: number }>([
      { $match: { status: 'ativo', seller: new mongoose.Types.ObjectId(id), category: 'single', setName: { $ne: '' } } },
      { $group: { _id: '$setName', count: { $sum: 1 } } },
    ]);
    res.json(groupEditionsByNormalizedSetName(rows));
  }),
);

// Avaliações públicas de um vendedor (igual Mercado Livre/Shopee) — paginado, mais recentes primeiro.
app.get(
  '/api/sellers/:id/reviews',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const page = clampInt(req.query.page, 1, 1, 10_000);
    const limit = 10;
    const [items, total] = await Promise.all([
      Review.find({ seller: id }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Review.countDocuments({ seller: id }),
    ]);
    res.json({ items: items.map((r) => r.toJSON()), total, pages: Math.max(1, Math.ceil(total / limit)) });
  }),
);

// ---- Produtos do vendedor logado ----
const MAX_GALLERY_PHOTOS = 5; // + a capa (imageUrl) = 6 fotos por anúncio
const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(''),
  price: z.number().positive().max(1_000_000),
  game: z.enum(GAME_IDS).default('pokemon'),
  category: z.enum(CATEGORIES),
  type: z.string().trim().min(1).max(40).default('colorless'),
  condition: z.enum(CONDITIONS).default('NM'),
  rarity: z.enum(RARITIES).default('common'),
  setName: z.string().trim().max(80).default(''),
  cardNumber: z.string().trim().max(20).default(''),
  stock: z.number().int().min(0).max(9999).default(1),
  imageUrl: z.string().max(500).default(''),
  imageZoomUrl: z.string().max(500).default(''),
  gallery: z
    .array(z.string().trim().url('Foto extra inválida').max(500).refine((u) => u.startsWith('https://'), 'Foto extra precisa ser https'))
    .max(MAX_GALLERY_PHOTOS, `Máximo de ${MAX_GALLERY_PHOTOS} fotos extras por anúncio`)
    .default([]),
  catalogRef: z.string().trim().max(120).default(''),
  // "cardLanguage", não "language" — nome reservado pelo Mongo pra índice de texto (ver
  // comentário em models.ts).
  cardLanguage: z.enum(['', ...LANGUAGES]).default(''),
  variant: z.enum(CARD_VARIANTS).default('normal'),
  missingCards: z.string().trim().max(500).default(''),
  deckFormat: z.string().trim().max(40).default(''),
  deckSourceUrl: z
    .string()
    .trim()
    .max(400)
    .refine((u) => !u || u.startsWith('https://'), 'Link do deck precisa ser https')
    .default(''),
  deckItems: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        qty: z.number().int().min(1).max(60),
        section: z.enum(['pokemon', 'trainer', 'energy', 'other']).default('pokemon'),
        setCode: z.string().trim().max(20).default(''),
        cardNumber: z.string().trim().max(20).default(''),
        imageUrl: z
          .string()
          .trim()
          .max(500)
          .refine((u) => !u || u.startsWith('https://'), 'Imagem da carta precisa ser https')
          .default(''),
        catalogRef: z.string().trim().max(120).default(''),
        finish: z.string().trim().max(60).default(''),
        isCover: z.boolean().default(false),
        refPrice: z.number().min(0).max(100_000).default(0),
      }),
    )
    .max(120)
    .default([]),
});

// Carta avulsa sem foto nenhuma cai no placeholder genérico da vitrine — isso já aconteceu
// com anúncios criados fora da busca de carta oficial (direto na API, sem passar pelo
// CardPicker). Essa checagem só vale pra CRIAÇÃO: edição (schema .partial()) não exige
// reenviar a foto de um anúncio que já tinha uma.
function requireSinglePhoto(data: { category: string; imageUrl: string }, ctx: z.RefinementCtx) {
  if (data.category === 'single' && !data.imageUrl.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['imageUrl'],
      message: 'Carta avulsa precisa de uma foto — busque a carta oficial ou envie uma foto própria.',
    });
  }
}

const productCreateSchema = productSchema.superRefine(requireSinglePhoto);

app.get('/api/cards/games', (_req, res) => {
  res.json({
    topGames: TOP_GAMES,
    extendedGames: EXTENDED_GAMES,
    gameAttributes: GAME_CARD_ATTRIBUTES,
  });
});

app.get(
  '/api/cards/search',
  searchLimiter,
  wrap(async (req, res) => {
    const parsed = z.string().trim().min(1).max(80).safeParse(req.query.q);
    if (!parsed.success) return res.json({ items: [], total: 0, hasMore: false });
    const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
    const pageSize = Math.min(60, Math.max(1, Math.trunc(Number(req.query.pageSize)) || 40));
    const game = String(req.query.game ?? 'pokemon');
    const all = await searchTcgCards(game, parsed.data);
    const start = (page - 1) * pageSize;
    const items = all.slice(start, start + pageSize);
    res.json({ items, total: all.length, hasMore: start + items.length < all.length });
  }),
);

// Todas as cartas de UMA coleção — "clicar na coleção e ver tudo dela" (igual o poke-folio).
// setRef vem com prefixo de fonte (ptcg:<id>/tcgdex:<id>/local:<nome>), gravado em toda carta
// que a busca devolve (ver CardSearchResult.setRef em cardSearch.ts).
app.get(
  '/api/cards/set/:setRef',
  searchLimiter,
  wrap(async (req, res) => {
    const setRef = String(req.params.setRef);
    const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
    const pageSize = Math.min(500, Math.max(1, Math.trunc(Number(req.query.pageSize)) || 60));
    const result = await searchCardsBySet(setRef, page, pageSize);
    if (!result) return res.json({ setName: null, items: [], total: 0, hasMore: false });
    res.json({
      setName: result.setName, items: result.items, total: result.total,
      hasMore: page * pageSize < result.total,
    });
  }),
);

// Catálogo de sets/coleções oficiais (edições completas para venda em lote)
app.get(
  '/api/cards/sets',
  searchLimiter,
  wrap(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const game = typeof req.query.game === 'string' ? req.query.game : 'pokemon';
    const items = await getSetsForGame(game, q);
    res.json({ items, total: items.length });
  }),
);

// Cotação estimada do set completo (via MYP Cards com histórico semanal)
app.get(
  '/api/cards/sets/:editionId/estimate',
  searchLimiter,
  wrap(async (req, res) => {
    const editionId = parseInt(req.params.editionId, 10);
    if (!Number.isFinite(editionId) || editionId <= 0) {
      return res.status(400).json({ message: 'ID da edição inválido' });
    }
    const estimate = await getSetMarketEstimate(editionId);
    if (!estimate) {
      return res.status(404).json({ message: 'Cotação do set não encontrada' });
    }
    res.json(estimate);
  }),
);

// Catálogo de produto lacrado (boosters, boxes, acessórios) — ver sealedCatalog.ts e
// scripts/sync-sealed-products.ts (precisa ter rodado ao menos uma vez pra ter o que buscar).
app.get(
  '/api/catalog/search',
  searchLimiter,
  wrap(async (req, res) => {
    const parsed = z.string().trim().min(1).max(80).safeParse(req.query.q);
    if (!parsed.success) return res.json({ items: [], total: 0, hasMore: false });
    const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
    const pageSize = Math.min(60, Math.max(1, Math.trunc(Number(req.query.pageSize)) || 40));
    const all = await searchSealedCatalog(parsed.data);
    const start = (page - 1) * pageSize;
    const items = all.slice(start, start + pageSize);
    res.json({ items, total: all.length, hasMore: start + items.length < all.length });
  }),
);

const ownSeller = async (req: Request) => Seller.findOne({ userId: req.currentUser!._id as any });

// Carta avulsa (categoria "single") entra direto como "ativa" — não é categoria de comissão
// (isFeeCategory), então não tem risco financeiro pra plataforma, e aprovar uma por uma não
// escala pra quem anuncia uma coleção inteira. Produto lacrado/deck (categoria de comissão)
// continua "pendente" até o admin aprovar.
function notifyPendingProduct(product: ProductDoc, sellerName: string) {
  void mails.productPending(
    { name: product.name, price: product.price, category: product.category, condition: product.condition, rarity: product.rarity, setName: product.setName },
    sellerName,
  );
  void User.find({ role: 'admin' }, '_id')
    .then((admins) => {
      for (const admin of admins) {
        void notify(admin._id, { icon: '📋', title: 'Novo anúncio para revisar', body: `${product.name} está aguardando aprovação.`, link: '/admin' });
      }
    })
    .catch((err) => console.error('[notifyPendingProduct] falha ao notificar admins:', err));
}

app.post(
  '/api/products',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = productCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes de anunciar' });

    // Nasce pausado se já chega sem estoque — senão vira produto "fantasma": visível na vitrine
    // mas impossível de comprar, só porque ninguém passou pela edição que teria pausado sozinho.
    // Categoria decide primeiro: lacrado/deck sempre nasce 'pendente' (precisa da revisão do
    // admin) mesmo sem estoque — senão nasceria 'inativo' e um PATCH de estoque depois reativa
    // sozinho via syncStatusWithStockEdit, pulando a aprovação por completo.
    const status = isFeeCategory(parsed.data.category) ? 'pendente' : parsed.data.stock === 0 ? 'inativo' : 'ativo';
    let game = parsed.data.game;
    const inferred = inferGameFromProduct(parsed.data.catalogRef, parsed.data.setName, parsed.data.name);
    if (inferred && (game === 'pokemon' || !game)) {
      game = inferred;
    }
    const product = await Product.create({ ...parsed.data, game, seller: seller._id, status });
    if (status === 'pendente') void notifyPendingProduct(product, seller.name);
    res.status(201).json(presentProduct(await product.populate('seller', 'name isOfficial')));
  }),
);

// Cadastro em lote: só carta avulsa (nunca lacrado/deck — category é travada aqui, ignora
// o que vier no payload). Cada item é validado com o mesmo productSchema; um item invalido
// não derruba o lote inteiro, só entra na lista de erros devolvida.
const BULK_SINGLES_LIMIT = 300;
const bulkSingleSchema = productSchema.omit({ category: true }).refine((data) => Boolean(data.imageUrl.trim()), {
  message: 'Carta avulsa precisa de uma foto — busque a carta oficial ou envie uma foto própria.',
  path: ['imageUrl'],
});

app.post(
  '/api/products/bulk',
  requireAuth,
  bulkCreateLimiter,
  wrap(async (req, res) => {
    const seller = (await ownSeller(req)) ?? (req.currentUser?.role === 'admin' ? await Seller.findOne({ isOfficial: true }) : null);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes de anunciar' });
    const items = Array.isArray(req.body?.items) ? req.body.items : null;
    if (!items || items.length === 0) return res.status(400).json({ message: 'Envie ao menos uma carta' });
    if (items.length > BULK_SINGLES_LIMIT) {
      return res.status(400).json({ message: `No máximo ${BULK_SINGLES_LIMIT} cartas por envio — repita em outro lote` });
    }

    const created: ReturnType<typeof presentProduct>[] = [];
    const errors: { index: number; message: string }[] = [];
    for (let i = 0; i < items.length; i++) {
      const parsed = bulkSingleSchema.safeParse(items[i]);
      if (!parsed.success) {
        errors.push({ index: i, message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
        continue;
      }
      let game = parsed.data.game;
      const inferred = inferGameFromProduct(parsed.data.catalogRef, parsed.data.setName, parsed.data.name);
      if (inferred && (game === 'pokemon' || !game)) {
        game = inferred;
      }
      const product = await Product.create({
        ...parsed.data,
        game,
        category: 'single',
        seller: seller._id,
        status: parsed.data.stock === 0 ? 'inativo' : 'ativo',
      });
      created.push(presentProduct(await product.populate('seller', 'name isOfficial')));
    }
    res.status(created.length > 0 ? 201 : 400).json({ created, errors });
  }),
);

app.get(
  '/api/products/mine/list',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await ownSeller(req);
    if (!seller) return res.json([]);
    const docs = await Product.find({ seller: seller._id })
      .select('-setItems')
      .sort({ createdAt: -1 })
      .lean();
    res.json(
      docs.map((doc) =>
        presentProduct({
          ...doc,
          seller: { _id: seller._id, name: seller.name, isOfficial: seller.isOfficial },
        }),
      ),
    );
  }),
);

const productUpdateSchema = productSchema.partial();

app.patch(
  '/api/products/:id',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const parsed = productUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const seller = await ownSeller(req);
    const product = await Product.findById(id);
    if (!product || !seller || String(product.seller) !== String(seller._id)) {
      return res.status(404).json({ message: 'Produto não encontrado' });
    }
    const previousStock = product.stock;
    Object.assign(product, sentKeysOnly(parsed.data, req.body));
    // Sempre checa a invariante, mesmo quando só `status` veio no corpo (ex.: reativar um
    // anúncio esgotado sem tocar no estoque não pode deixá-lo 'ativo' com stock 0).
    syncStatusWithStockEdit(product, previousStock);
    await product.save();
    res.json(presentProduct(await product.populate('seller', 'name isOfficial')));
  }),
);

// Excluir anúncio do próprio vendedor: remove fisicamente se ainda não teve vendas;
// se já constar em pedidos anteriores, apenas desativa (arquiva) para preservar o histórico.
app.delete(
  '/api/products/:id',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const seller = await ownSeller(req);
    const product = await Product.findById(id);
    if (!product || !seller || String(product.seller) !== String(seller._id)) {
      return res.status(404).json({ message: 'Produto não encontrado' });
    }
    const hasOrders = await Order.exists({ 'items.product': product._id });
    if (hasOrders) {
      product.status = 'inativo';
      await product.save();
      return res.json({ ok: true, archived: true });
    }
    await product.deleteOne();
    res.json({ ok: true, deleted: true });
  }),
);

// ---- Favoritos ----
app.get(
  '/api/wishlist',
  requireAuth,
  wrap(async (req, res) => {
    const user = await User.findById(req.currentUser!._id).populate({
      path: 'wishlist',
      populate: { path: 'seller', select: 'name isOfficial' },
    });
    const items = ((user?.wishlist ?? []) as any[]).filter((p) => p && p.status === 'ativo').map(presentProduct);
    res.json(await attachOffers(items));
  }),
);

app.post(
  '/api/wishlist/:productId',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.productId);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    if (!(await Product.exists({ _id: id }))) return res.status(404).json({ message: 'Produto não encontrado' });
    await User.updateOne({ _id: req.currentUser!._id }, { $addToSet: { wishlist: id } });
    res.status(201).json({ ok: true });
  }),
);

app.delete(
  '/api/wishlist/:productId',
  requireAuth,
  wrap(async (req, res) => {
    await User.updateOne({ _id: req.currentUser!._id }, { $pull: { wishlist: req.params.productId } });
    res.json({ ok: true });
  }),
);

// Mesma regra das pipelines de orderStock.ts, mas pra edição manual direta do campo estoque (painel do
// vendedor/admin): zerar desativa, repor a partir de zero reativa — nunca derruba um
// 'inativo' que o próprio vendedor/admin já tinha escolhido com estoque positivo.
function syncStatusWithStockEdit(doc: { stock: number; status: string }, previousStock: number) {
  if (doc.stock === 0 && doc.status === 'ativo') doc.status = 'inativo';
  else if (doc.stock > 0 && previousStock === 0 && doc.status === 'inativo') doc.status = 'ativo';
}

// Sentinela de pedidos pendentes sem pagamento (30 min): como o estoque é reservado na criação
// do pedido, pedidos abandonados sem pagamento (nem aviso "Já paguei" no Pix direto) são
// cancelados após 30 minutos e devolvem os itens automaticamente à vitrine.
const PICKUP_PAYMENT_DEADLINE_MS = 30 * 60 * 1000;
const MP_PAYMENT_DEADLINE_MS = 30 * 60 * 1000;
const DIRECT_PIX_ABANDON_DEADLINE_MS = 30 * 60 * 1000;

/** Cancela um pedido não pago: devolve estoque (somente se já havia sido baixado) e avisa o comprador. */
async function cancelUnpaidOrder(order: OrderDoc, deadlineLabel: string) {
  // Guarda de integridade: nunca cancelar automaticamente pedido que já saiu de pendente
  // ou que possua qualquer grupo pago, enviado ou entregue.
  if (
    order.status !== 'pendente' ||
    order.paymentGroups.some((g) => g.status === 'pago' || Boolean(g.postedAt) || Boolean(g.deliveredAt))
  ) {
    return;
  }
  await restoreOrderStockIfDeducted(order);
  order.status = 'cancelado';
  for (const g of order.paymentGroups) if (g.status === 'pendente') g.status = 'falhou';
  await order.save();
  if (order.buyer) {
    void notify(order.buyer, {
      icon: '⏰',
      title: 'Pedido cancelado por falta de pagamento',
      body: `Pedido #${String(order._id).slice(-6).toUpperCase()} foi cancelado — o pagamento não foi confirmado em ${deadlineLabel}. Os produtos voltaram para a vitrine.`,
      link: `/pedido/${order._id}`,
    });
    const buyer = await User.findById(order.buyer, 'name email');
    if (buyer) {
      void mails.orderCancelled(buyer.email, buyer.name, {
        id: String(order._id),
        reason: `o pagamento não foi confirmado em ${deadlineLabel}`,
        items: order.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
      });
    }
  }
}

/**
 * Limpa pedidos Pix direto abandonados após 30 min SOMENTE quando o comprador nunca clicou em
 * "Já fiz o Pix" (`buyerMarkedPaidAt` vazio). Se o comprador avisou que pagou, nunca cancela
 * sozinho — mantém a reserva aguardando a conferência e confirmação do vendedor.
 */
async function cancelAbandonedDirectPixOrders(): Promise<number> {
  const cutoff = new Date(Date.now() - DIRECT_PIX_ABANDON_DEADLINE_MS);
  const orders = await Order.find({
    status: 'pendente',
    createdAt: { $lte: cutoff },
    channel: { $ne: 'manual' },
    'items.isAuction': { $ne: true },
  });
  let cancelled = 0;
  for (const order of orders) {
    if (
      order.paymentGroups.length === 0 ||
      order.paymentGroups.some((g) => g.method !== 'pix_direto' || g.status === 'pago' || Boolean(g.buyerMarkedPaidAt))
    ) {
      continue;
    }
    await cancelUnpaidOrder(order, '30 minutos');
    cancelled++;
  }
  return cancelled;
}

async function cancelUnpaidPickupOrders(): Promise<number> {
  if (!mpEnabled) return 0;
  const cutoff = new Date(Date.now() - PICKUP_PAYMENT_DEADLINE_MS);
  const orders = await Order.find({ deliveryId: 'retirada', status: 'pendente', createdAt: { $lte: cutoff }, channel: { $ne: 'manual' } });
  let cancelled = 0;
  for (const order of orders) {
    // Nunca cancela sozinho pedido com Pix direto (sem webhook — o comprador pode ter pago no
    // banco sem clicar em "Já paguei" e o vendedor ainda vai confirmar) nem grupo já pago.
    if (
      order.paymentGroups.length === 0 ||
      order.paymentGroups.some((g) => g.method !== 'mercadopago' || g.status === 'pago' || Boolean(g.buyerMarkedPaidAt))
    ) {
      continue;
    }
    try {
      const open = await Promise.all(order.paymentGroups.map((g) => hasOpenOrApprovedPayment(`${order._id}:${g.seller}`)));
      if (open.some(Boolean)) continue;
    } catch (err) {
      console.error(`[orders] não consegui consultar o MP pro pedido retirada ${order._id}, mantendo pendente:`, (err as Error).message ?? err);
      continue;
    }
    await cancelUnpaidOrder(order, '30 minutos');
    cancelled++;
  }
  return cancelled;
}

async function cancelStaleMercadoPagoOrders(): Promise<number> {
  if (!mpEnabled) return 0;
  const cutoff = new Date(Date.now() - MP_PAYMENT_DEADLINE_MS);
  const orders = await Order.find({
    deliveryId: { $ne: 'retirada' }, // retirada tem o prazo próprio de 30min acima
    status: 'pendente',
    createdAt: { $lte: cutoff },
    channel: { $ne: 'manual' },
    'items.isAuction': { $ne: true }, // leilão tem o anti-calote próprio (auctionWorker.ts)
  });
  let cancelled = 0;
  for (const order of orders) {
    // Só pedido 100% Mercado Pago e nada pago: Pix direto de vendedor é confirmado à mão (sem
    // webhook), então "pendente" ali pode ser dinheiro que já caiu e o vendedor não marcou ainda.
    if (order.paymentGroups.length === 0 || order.paymentGroups.some((g) => g.method !== 'mercadopago' || g.status === 'pago')) continue;
    // Boleto esperando compensação / pagamento em análise / aprovado com webhook perdido: não cancela.
    // Se a consulta ao MP falhar, também não — na dúvida, o pedido fica como está.
    try {
      const open = await Promise.all(order.paymentGroups.map((g) => hasOpenOrApprovedPayment(`${order._id}:${g.seller}`)));
      if (open.some(Boolean)) continue;
    } catch (err) {
      console.error(`[orders] não consegui consultar o MP pro pedido ${order._id}, mantendo pendente:`, (err as Error).message ?? err);
      continue;
    }
    await cancelUnpaidOrder(order, '30 minutos');
    cancelled++;
  }
  return cancelled;
}

function schedulePickupPaymentDeadline() {
  const run = () => {
    cancelUnpaidPickupOrders()
      .then((cancelled) => {
        if (cancelled > 0) console.log(`[orders] ${cancelled} pedido(s) de retirada cancelado(s) por falta de pagamento em 30 min.`);
      })
      .catch((err) => console.error('[orders] falha ao cancelar pedidos de retirada sem pagamento:', err.message ?? err));
    cancelStaleMercadoPagoOrders()
      .then((cancelled) => {
        if (cancelled > 0) console.log(`[orders] ${cancelled} pedido(s) Mercado Pago cancelado(s) por falta de pagamento em 30 min.`);
      })
      .catch((err) => console.error('[orders] falha ao cancelar pedidos Mercado Pago sem pagamento:', err.message ?? err));
    cancelAbandonedDirectPixOrders()
      .then((cancelled) => {
        if (cancelled > 0) console.log(`[orders] ${cancelled} pedido(s) Pix direto abandonado(s) sem aviso de pagamento em 30 min.`);
      })
      .catch((err) => console.error('[orders] falha ao limpar pedidos Pix direto abandonados:', err.message ?? err));
  };
  run();
  setInterval(run, 5 * 60 * 1000);
}

// ---- Pedidos (checkout com pagamento combinado na entrega/Pix) ----
const checkoutSchema = z.object({
  items: z
    .array(z.object({ productId: z.string().refine((v) => mongoose.isValidObjectId(v)), qty: z.number().int().min(1).max(999) }))
    .min(1, 'Carrinho vazio'),
  deliveryId: z.string().trim().min(1).max(40),
  notes: z.string().trim().max(300).default(''),
  // CEP informado na calculadora de frete do carrinho (ver POST /api/delivery/quote) — usado
  // pra recotar o frete real na hora de fechar o pedido. Sem isso, cai no CEP do perfil.
  zip: z.string().trim().max(9).optional(),
  couponCode: z.string().trim().max(30).optional(),
});

const deliveryQuoteSchema = z.object({
  deliveryId: z.string().trim().min(1).max(40),
  zip: z.string().trim().min(8).max(9),
  // Categorias do carrinho (não precisa do produto inteiro) — define o peso/tamanho do pacote
  // cotado (ver packageForItems em melhorEnvio.ts). Sem isso, cota como se fosse 1 carta avulsa.
  items: z.array(z.object({ category: z.string(), qty: z.number().int().min(1) })).default([]),
});

// Cotação de frete pra região servida por Correios — usada pela calculadora do carrinho antes
// de fechar o pedido, pra o comprador ver o valor real (ou o estimado, se a cotação ao vivo não
// rolar) antes de decidir continuar. O checkout (abaixo) recota do zero, nunca confia nesse valor.
app.post(
  '/api/delivery/quote',
  requireAuth,
  quoteLimiter,
  wrap(async (req, res) => {
    const parsed = deliveryQuoteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const settings = await getSettings();
    const delivery = settings.deliveryOptions.find((d) => d.id === parsed.data.deliveryId);
    if (!delivery) return res.status(400).json({ message: 'Opção de entrega inválida' });
    if (!delivery.quotedByCep) return res.json({ fee: delivery.fee, days: null, estimated: false });
    const quote = settings.melhorEnvioToken
      ? await quoteCorreios({
          token: settings.melhorEnvioToken,
          sandbox: settings.melhorEnvioSandbox,
          fromZip: settings.originZip,
          toZip: parsed.data.zip,
          items: parsed.data.items,
        })
      : null;
    if (quote) return res.json({ fee: quote.price, days: quote.days, estimated: false });
    res.json({ fee: delivery.fee, days: null, estimated: true });
  }),
);

const couponPreviewSchema = z.object({
  code: z.string().trim().min(1).max(30),
  items: checkoutSchema.shape.items,
  deliveryFee: z.number().min(0).max(100000).default(0),
});

// Prévia do cupom pro carrinho — só informativa: o checkout (abaixo) refaz toda a conta do zero
// com preços e frete do servidor, nunca confia no desconto mostrado aqui.
app.post(
  '/api/coupons/validate',
  requireAuth,
  quoteLimiter,
  wrap(async (req, res) => {
    const parsed = couponPreviewSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const ids = [...new Set(parsed.data.items.map((i) => i.productId))];
    const products = await Product.find({ _id: { $in: ids } }, 'price seller').populate('seller', 'isOfficial');
    const byId = new Map(products.map((p) => [String(p._id), p]));
    let subtotal = 0;
    let officialSubtotal = 0;
    for (const it of parsed.data.items) {
      const p = byId.get(it.productId);
      if (!p) continue;
      const line = p.price * it.qty;
      subtotal += line;
      if ((p.seller as unknown as { isOfficial?: boolean } | null)?.isOfficial) officialSubtotal += line;
    }
    const check = await checkCoupon(parsed.data.code, req.currentUser!._id, round2(subtotal));
    if (!check.ok) return res.status(400).json({ message: check.message, pendingOrderId: check.pendingOrderId });
    const officialDeliveryShare = subtotal > 0 ? round2((parsed.data.deliveryFee * officialSubtotal) / subtotal) : 0;
    const result = resolveCouponDiscount(check.coupon, { subtotal: round2(officialSubtotal), deliveryShare: officialDeliveryShare });
    if (!result.ok) return res.status(400).json({ message: result.message });
    res.json({
      code: check.coupon.code,
      type: check.coupon.type,
      itemsDiscount: result.itemsDiscount,
      shippingDiscount: result.shippingDiscount,
      discount: round2(result.itemsDiscount + result.shippingDiscount),
      partial: officialSubtotal < subtotal,
    });
  }),
);

app.post(
  '/api/orders',
  requireAuth,
  orderLimiter,
  wrap(async (req, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const settings = await getSettings();
    const delivery = settings.deliveryOptions.find((d) => d.id === parsed.data.deliveryId);
    if (!delivery) return res.status(400).json({ message: 'Opção de entrega inválida' });

    // Uma linha por produto (o cliente pode ter mandado duplicatas por engano).
    const merged = new Map<string, number>();
    for (const it of parsed.data.items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.qty);

    const resolvedItems: {
      product: string; name: string; price: number; qty: number; category: Category; seller: string; sellerName: string;
      sellerEmail: string; sellerUserId?: string; sellerCity: string; sellerIsOfficial: boolean; sellerMpConnected: boolean; sellerPixKey: string; sellerPixKeyType: PixKeyType;
      cardNumber: string; setName: string; imageUrl: string; imageZoomUrl: string; game: string; rarity: string; condition: string;
    }[] = [];

    // Reserva atômica de estoque na criação do pedido: evita venda duplicada enquanto o pagamento
    // aguarda confirmação (principalmente Pix direto). Se o comprador não pagar nem avisar em
    // 30 min, o job `schedulePickupPaymentDeadline` cancela e devolve à vitrine.
    const decremented: { id: string; qty: number }[] = [];
    const rollbackStock = () =>
      Promise.all(
        decremented.map((d) => Product.updateOne({ _id: d.id }, stockRestorePipeline(d.qty), { updatePipeline: true })),
      );
    for (const [productId, qty] of merged) {
      const prod = await Product.findOneAndUpdate(
        { _id: productId, status: 'ativo', stock: { $gte: qty } },
        stockSalePipeline(qty),
        { returnDocument: 'after', updatePipeline: true },
      ).populate('seller', 'name email userId city isOfficial pixKey pixKeyType mpConnected');
      if (!prod) {
        await rollbackStock();
        const failed = await Product.findById(productId);
        return res.status(409).json({ message: `Estoque insuficiente para "${failed?.name ?? 'um dos itens'}"` });
      }
      decremented.push({ id: productId, qty });
      const seller = prod.seller as unknown as { _id: unknown; name: string; email: string; userId?: string; city: string; isOfficial: boolean; pixKey: string; pixKeyType?: PixKeyType; mpConnected?: boolean };
      // Preço vem sempre do servidor: o corpo da requisição nunca define o valor cobrado.
      resolvedItems.push({
        product: String(prod._id),
        name: prod.name,
        price: prod.price,
        qty,
        category: prod.category,
        seller: String(seller._id),
        sellerName: seller.name,
        sellerEmail: seller.email,
        sellerUserId: seller.userId ? String(seller.userId) : undefined,
        sellerCity: seller.city,
        sellerIsOfficial: seller.isOfficial,
        sellerMpConnected: Boolean(seller.mpConnected),
        sellerPixKey: seller.pixKey,
        sellerPixKeyType: seller.pixKeyType ?? 'random',
        cardNumber: prod.cardNumber || '',
        setName: prod.setName || '',
        imageUrl: prod.imageUrl || '',
        imageZoomUrl: prod.imageZoomUrl || prod.imageUrl || '',
        game: prod.game || 'pokemon',
        rarity: prod.rarity || '',
        condition: prod.condition || '',
      });
    }

    const subtotal = resolvedItems.reduce((n, i) => n + i.price * i.qty, 0);
    const minOrderSubtotal = typeof settings.minOrderSubtotal === 'number' ? Math.max(0, settings.minOrderSubtotal) : 10;
    if (minOrderSubtotal > 0 && round2(subtotal) < minOrderSubtotal) {
      await rollbackStock();
      return res.status(400).json({ message: `O pedido mínimo é de ${brl(minOrderSubtotal)} em produtos.` });
    }
    // Regiões cotadas por CEP (ver docs/entrega-correios.md): com Melhor Envio configurado e um
    // CEP em mãos (o que veio da calculadora do carrinho, ou o do perfil como reserva), cota o
    // frete real na hora; sem isso (ou se a cotação falhar), cai pro valor fixo cadastrado em
    // Settings.deliveryOptions — nunca bloqueia o checkout por causa disso.
    let deliveryFeeBase = delivery.fee;
    const quoteZip = parsed.data.zip || req.currentUser!.address?.zip;
    if (delivery.quotedByCep && settings.melhorEnvioToken && quoteZip) {
      const quote = await quoteCorreios({
        token: settings.melhorEnvioToken,
        sandbox: settings.melhorEnvioSandbox,
        fromZip: settings.originZip,
        toZip: quoteZip,
        items: resolvedItems.map((i) => ({ category: i.category, qty: i.qty })),
      });
      if (quote) deliveryFeeBase = quote.price;
    }
    const deliveryFee = delivery.freeAbove != null && subtotal >= delivery.freeAbove ? 0 : deliveryFeeBase;
    let total = subtotal + deliveryFee;

    // Um grupo de pagamento por vendedor: o dinheiro de cada um vai pra um lugar diferente
    // (Mercado Pago da plataforma, ou Pix direto do próprio vendedor), então cada grupo carrega
    // sua fatia proporcional do frete e, se for o caso, já sai com o BR Code Pix pronto.
    const bySeller = new Map<string, { name: string; email: string; userId?: string; city: string; isOfficial: boolean; mpConnected: boolean; pixKey: string; pixKeyType: PixKeyType; items: typeof resolvedItems }>();
    for (const i of resolvedItems) {
      const entry = bySeller.get(i.seller) ?? { name: i.sellerName, email: i.sellerEmail, userId: i.sellerUserId, city: i.sellerCity, isOfficial: i.sellerIsOfficial, mpConnected: Boolean((i as { sellerMpConnected?: boolean }).sellerMpConnected), pixKey: i.sellerPixKey, pixKeyType: i.sellerPixKeyType, items: [] };
      entry.items.push(i);
      bySeller.set(i.seller, entry);
    }
    const groupsRaw = Array.from(bySeller.entries()).map(([sellerId, info]) => ({
      sellerId,
      info,
      groupSubtotal: round2(info.items.reduce((n, i) => n + i.price * i.qty, 0)),
    }));
    const shares = groupsRaw.map((g) => round2(subtotal > 0 ? (deliveryFee * g.groupSubtotal) / subtotal : 0));
    // O arredondamento de cada fatia pode deixar a soma alguns centavos longe do frete real —
    // o resto (positivo ou negativo) vai pro maior grupo, pra soma bater certinho.
    const roundingGap = round2(deliveryFee - round2(shares.reduce((n, s) => n + s, 0)));
    if (roundingGap !== 0 && groupsRaw.length > 0) {
      let biggest = 0;
      for (let k = 1; k < groupsRaw.length; k++) if (groupsRaw[k]!.groupSubtotal > groupsRaw[biggest]!.groupSubtotal) biggest = k;
      shares[biggest] = round2(shares[biggest]! + roundingGap);
    }
    // Grupo com qualquer item de produto lacrado/deck (não-oficial) passa pelo Mercado Pago da
    // plataforma em vez de Pix direto — é o que torna possível reter a comissão depois (ver
    // PATCH /api/admin/orders/:id). Carta avulsa sozinha continua Pix direto, sem intermediação.
    const paymentGroups = groupsRaw.map((g, idx) => {
      const deliveryShare = shares[idx]!;
      const amount = round2(g.groupSubtotal + deliveryShare);
      const base = { seller: g.sellerId, sellerName: g.info.name, subtotal: g.groupSubtotal, deliveryShare, discount: 0, amount };
      const hasFeeItem = g.info.items.some((i) => isFeeCategory(i.category) || (i as any).isAuction);
      if (g.info.isOfficial || hasFeeItem || g.info.mpConnected) return { ...base, method: 'mercadopago' as const };
      const normalizedPixKey = g.info.pixKey ? normalizePixKey(g.info.pixKey, g.info.pixKeyType) : '';
      const pixPayload = normalizedPixKey
        ? buildPixPayload({ pixKey: normalizedPixKey, pixKeyType: g.info.pixKeyType, merchantName: g.info.name, merchantCity: g.info.city, amount })
        : '';
      return { ...base, method: 'pix_direto' as const, pixKey: normalizedPixKey, pixPayload };
    });

    // Cupom: só os grupos da loja oficial levam desconto (sempre Mercado Pago, sem Pix pronto pra
    // refazer). Grupo de vendedor terceiro continua com o valor cheio.
    let couponCode = '';
    let couponDiscount = 0;
    if (parsed.data.couponCode) {
      const rejectCoupon = async (message: string) => {
        await rollbackStock();
        return res.status(400).json({ message });
      };
      const check = await checkCoupon(parsed.data.couponCode, req.currentUser!._id, round2(subtotal));
      if (!check.ok) return await rejectCoupon(check.message);
      const officialIdx = groupsRaw.flatMap((g, i) => (g.info.isOfficial ? [i] : []));
      const official = {
        subtotal: round2(officialIdx.reduce((n, i) => n + groupsRaw[i]!.groupSubtotal, 0)),
        deliveryShare: round2(officialIdx.reduce((n, i) => n + paymentGroups[i]!.deliveryShare, 0)),
      };
      const result = resolveCouponDiscount(check.coupon, official);
      if (!result.ok) return await rejectCoupon(result.message);
      const itemParts = splitProportionally(result.itemsDiscount, officialIdx.map((i) => groupsRaw[i]!.groupSubtotal));
      officialIdx.forEach((gi, k) => {
        const g = paymentGroups[gi]!;
        if (result.shippingDiscount > 0) g.deliveryShare = 0;
        g.discount = itemParts[k]!;
        g.amount = round2(g.subtotal + g.deliveryShare - g.discount);
      });
      couponCode = check.coupon.code;
      couponDiscount = round2(result.itemsDiscount + result.shippingDiscount);
      total = round2(total - couponDiscount);
    }

    let order: OrderDoc;
    try {
      order = await Order.create({
        buyer: req.currentUser!._id,
        items: resolvedItems.map(({ sellerEmail, sellerUserId, sellerCity, sellerIsOfficial, sellerPixKey, sellerPixKeyType, ...i }) => i),
        deliveryId: delivery.id,
        deliveryRegion: delivery.region,
        deliveryFee,
        subtotal,
        total,
        notes: parsed.data.notes,
        paymentGroups,
        couponCode,
        couponDiscount,
        stockDeducted: true,
      });
    } catch (err) {
      await rollbackStock();
      throw err;
    }

    // O saldo "a liberar" só é creditado quando o Mercado Pago confirmar o pagamento de verdade
    // (ver webhook em payments.ts) — não aqui, que é só a criação do pedido (o comprador pode
    // nunca concluir o pagamento).

    void mails.orderConfirmation(req.currentUser!.email, req.currentUser!.name, {
      id: String(order._id),
      total,
      subtotal,
      deliveryFee,
      deliveryRegion: delivery.region,
      deliveryTime: delivery.time,
      notes: parsed.data.notes,
      couponCode,
      couponDiscount,
      items: resolvedItems,
    });
    void notify(req.currentUser!._id, {
      icon: '🧾',
      title: 'Recebemos seu pedido!',
      body: `Pedido #${String(order._id).slice(-6).toUpperCase()} — ${brl(total)}`,
      link: `/pedido/${order._id}`,
    });
    for (const s of bySeller.values()) {
      void mails.newSale(s.email, s.name, { id: String(order._id), buyerName: req.currentUser!.name, deliveryRegion: delivery.region, items: s.items });
      if (s.userId) {
        const saleTotal = s.items.reduce((n, i) => n + i.price * i.qty, 0);
        void notify(s.userId, { icon: '💰', title: 'Você tem uma nova venda!', body: brl(saleTotal), link: '/vender/painel' });
      }
    }

    res.status(201).json(order.toJSON());
  }),
);

app.get(
  '/api/orders',
  requireAuth,
  wrap(async (req, res) => {
    const orders = await Order.find({ buyer: req.currentUser!._id }).sort({ createdAt: -1 });
    const allItems = orders.flatMap((o) => o.items);
    await enrichOrderItems(allItems as any[]);
    const orderIds = orders.map((o) => o._id);
    const existingReviews = orderIds.length
      ? await Review.find({ order: { $in: orderIds } }, 'order seller').lean()
      : [];
    const reviewedKeys = new Set(existingReviews.map((r) => `${String(r.order)}:${String(r.seller)}`));
    res.json(
      orders.map((o) => {
        const oid = String(o._id);
        const pendingReviewCount =
          o.status === 'cancelado'
            ? 0
            : o.paymentGroups.filter(
                (g) => (o.status === 'entregue' || Boolean(g.deliveredAt)) && !reviewedKeys.has(`${oid}:${String(g.seller)}`),
              ).length;
        return { ...o.toJSON(), pendingReviewCount };
      }),
    );
  }),
);

app.get(
  '/api/orders/:id',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const isOwner = String(order.buyer) === String(req.currentUser!._id);
    if (!isOwner && req.currentUser!.role !== 'admin') return res.status(404).json({ message: 'Pedido não encontrado' });
    res.json(await presentOrder(order));
  }),
);

// Vendas do vendedor logado (pedidos com ao menos um item dele) — antes só trazia itens/pagamento/
// status, sem NADA sobre quem comprou nem pra onde entregar; impossível de verdade combinar uma
// entrega local ou confirmar um Pix direto sem isso. Agora traz comprador (nome/contato) e, só
// quando a entrega é local (sem Correios — ver quotedByCep), o endereço completo pra ele entregar.
app.get(
  '/api/sellers/me/orders',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    const page = clampInt(req.query.page, 1, 1, 10000);
    const limit = clampInt(req.query.limit, 10, 1, 50);
    const VALID_ORDER_STATUSES = ['pendente', 'confirmado', 'a_caminho', 'entregue', 'cancelado'] as const;
    type ValidOrderStatus = (typeof VALID_ORDER_STATUSES)[number];
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const statusFilter: ValidOrderStatus | null = (VALID_ORDER_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as ValidOrderStatus)
      : null;

    const allMeta = await Order.find({ 'paymentGroups.seller': seller._id }, 'status paymentGroups createdAt')
      .sort({ createdAt: -1 })
      .lean();

    const resolveSellerStatus = (
      orderStatus: string,
      g: { status: string; postedAt?: Date | string | null; deliveredAt?: Date | string | null },
    ): ValidOrderStatus => {
      if (orderStatus === 'cancelado' || g.status === 'falhou') return 'cancelado';
      if (orderStatus === 'entregue' || Boolean(g.deliveredAt)) return 'entregue';
      if (orderStatus === 'a_caminho' || Boolean(g.postedAt)) return 'a_caminho';
      if (g.status === 'pago' || orderStatus === 'confirmado') return 'confirmado';
      return 'pendente';
    };

    let validCount = 0;
    let totalSalesValue = 0;
    let paidSalesValue = 0;
    let pendingSalesValue = 0;
    let pendingActionCount = 0;
    const byStatus: Record<ValidOrderStatus, number> = {
      pendente: 0,
      confirmado: 0,
      a_caminho: 0,
      entregue: 0,
      cancelado: 0,
    };
    const matchedIds: unknown[] = [];

    for (const o of allMeta) {
      const g = o.paymentGroups.find((pg) => String(pg.seller) === String(seller._id));
      if (!g) continue;
      const effStatus = resolveSellerStatus(o.status, g);
      byStatus[effStatus] += 1;
      if (!statusFilter || effStatus === statusFilter) {
        matchedIds.push(o._id);
      }
      const isCancelled = effStatus === 'cancelado';
      if (!isCancelled) {
        validCount += 1;
        totalSalesValue = round2(totalSalesValue + g.amount);
        if (g.status === 'pago') paidSalesValue = round2(paidSalesValue + g.amount);
        else if (g.status === 'pendente') pendingSalesValue = round2(pendingSalesValue + g.amount);
      }
      if (!isCancelled && ((g.method === 'pix_direto' && g.status === 'pendente') || (Boolean(g.trackingCode) && !g.postedAt))) {
        pendingActionCount += 1;
      }
    }

    const total = matchedIds.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const pageIds = matchedIds.slice((safePage - 1) * limit, safePage * limit);

    const orders = pageIds.length
      ? await Order.find({ _id: { $in: pageIds } }).sort({ createdAt: -1 })
      : [];
    const allItems = orders.flatMap((o) => o.items);
    const buyerIds = [...new Set(orders.map((o) => String(o.buyer)))];
    const [, settings, buyers] = await Promise.all([
      enrichOrderItems(allItems as any[]),
      getSettings(),
      buyerIds.length ? User.find({ _id: { $in: buyerIds } }, 'name email phone city address').lean() : Promise.resolve([]),
    ]);
    const buyerById = new Map(buyers.map((b) => [String(b._id), b]));
    res.json({
      orders: orders.map((o) => {
        const group = o.paymentGroups.find((g) => String(g.seller) === String(seller._id))!;
        const buyer = buyerById.get(String(o.buyer));
        const isLocal = !settings.deliveryOptions.find((d) => d.id === o.deliveryId)?.quotedByCep;
        const effectiveStatus = resolveSellerStatus(o.status, group);
        return {
          id: String(o._id),
          orderNumber: String(o._id).slice(-6).toUpperCase(),
          createdAt: o.createdAt,
          status: effectiveStatus,
          notes: o.notes || '',
          deliveryRegion: o.deliveryRegion,
          buyer: buyer
            ? {
                name: buyer.name,
                phone: buyer.phone,
                email: buyer.email,
                address:
                  isLocal
                    ? {
                        street: buyer.address?.street || '',
                        number: buyer.address?.number || '',
                        complement: buyer.address?.complement || '',
                        neighborhood: buyer.address?.neighborhood || '',
                        city: buyer.city || '',
                        state: buyer.address?.state || '',
                        zip: buyer.address?.zip || '',
                      }
                    : null,
              }
            : null,
          items: o.items
            .filter((i) => String(i.seller) === String(seller._id))
            .map((i) => ({
              product: String(i.product),
              name: i.name,
              qty: i.qty,
              price: i.price,
              cardNumber: i.cardNumber || '',
              setName: i.setName || '',
              imageUrl: i.imageUrl || '',
              imageZoomUrl: i.imageZoomUrl || '',
              rarity: i.rarity || '',
              condition: i.condition || '',
              game: i.game || 'pokemon',
            })),
          group: {
            method: group.method,
            status: group.status,
            amount: group.amount,
            paidAt: group.paidAt ?? null,
            buyerMarkedPaidAt: group.buyerMarkedPaidAt ?? null,
            trackingCode: group.trackingCode || null,
            labelUrl: group.labelUrl || null,
            melhorEnvioId: group.melhorEnvioId || null,
            postedAt: group.postedAt ?? null,
            deliveredAt: group.deliveredAt ?? null,
            cancelConfirmedAt: group.cancelConfirmedAt ?? null,
          },
        };
      }),
      pagination: { page: safePage, limit, total, totalPages },
      stats: {
        validCount,
        totalSalesValue,
        paidSalesValue,
        pendingSalesValue,
        pendingActionCount,
        totalOrders: allMeta.length,
        byStatus,
      },
    });
  }),
);

// Vendedor confirma que recebeu o Pix direto de um grupo seu — único jeito hoje de um pagamento
// Pix direto sair de "pendente" (não existe webhook pra chave Pix pessoal, ver
// docs/entrega-correios.md pro equivalente do lado de frete). Não mexe em comissão/saldo: esse
// dinheiro já caiu direto na conta do próprio vendedor, nunca passou pela plataforma.
app.patch(
  '/api/orders/:id/payment-groups/paid',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === String(seller._id));
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (group.method !== 'pix_direto') return res.status(400).json({ message: 'Só pagamentos via Pix direto podem ser confirmados manualmente' });
    if (group.status === 'pago') return res.status(400).json({ message: 'Esse pagamento já foi confirmado' });

    const wasCancelled = order.status === 'cancelado';
    if (wasCancelled && group.cancelConfirmedAt) {
      return res.status(400).json({ message: 'O cancelamento deste pedido já foi confirmado e não pode mais ser reativado' });
    }
    if (!wasCancelled && group.status !== 'pendente') {
      return res.status(400).json({ message: 'Esse pagamento já não está mais pendente' });
    }

    // Baixa o estoque na vitrine agora (no momento em que o vendedor confirma o Pix recebido)
    // tanto para pedidos novos (`stockDeducted === false`) quanto para pedidos cancelados reativados.
    if (wasCancelled) {
      order.stockDeducted = false;
    }
    const stockRes = await deductOrderStockIfNeeded(order);
    if (!stockRes.ok) {
      return res.status(409).json({
        message: `Não foi possível confirmar: "${stockRes.failedName}" não tem mais estoque suficiente na vitrine.`,
      });
    }
    if (wasCancelled) {
      for (const g of order.paymentGroups) {
        if (g.status === 'falhou') g.status = 'pendente';
      }
      order.status = 'pendente';
    }

    group.status = 'pago';
    group.paidAt = new Date();
    maybeConfirmOrder(order);
    await order.save();
    if (order.items.some((i) => Boolean((i as { isAuction?: boolean }).isAuction))) {
      await Auction.updateMany({ orderId: order._id }, { $set: { paymentStatus: 'paid' } });
    }
    if (order.buyer) {
      void notify(order.buyer, {
        icon: '💳',
        title: wasCancelled ? 'Pedido reativado e pagamento confirmado!' : 'Pagamento confirmado!',
        body: `${seller.name} confirmou o recebimento do Pix — pedido #${String(order._id).slice(-6).toUpperCase()}`,
        link: `/pedido/${order._id}`,
      });
    }
    res.json({ ok: true });
  }),
);

// Vendedor confirma que o pedido cancelado realmente não teve Pix recebido — oculta definitivamente
// a opção de "Confirmar Pix e reativar pedido" na aba Vendas.
app.patch(
  '/api/orders/:id/payment-groups/confirm-cancel',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === String(seller._id));
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (group.method !== 'pix_direto') {
      return res.status(400).json({ message: 'Ação disponível apenas para pedidos via Pix direto' });
    }
    if (order.status !== 'cancelado' || group.status === 'pago') {
      return res.status(400).json({ message: 'Apenas pedidos cancelados sem pagamento podem ter o cancelamento confirmado' });
    }
    if (!group.cancelConfirmedAt) {
      group.cancelConfirmedAt = new Date();
      if (group.status !== 'falhou') group.status = 'falhou';
      await order.save();
    }
    res.json({ ok: true });
  }),
);

// Correção manual de status pelo lojista — permite corrigir pedidos marcados como entregue antes
// da hora ou reativar/concluir pedidos cancelados por timeout que foram pagos e entregues.
app.patch(
  '/api/orders/:id/seller-status',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });

    const ALLOWED_SELLER_STATUSES = ['confirmado', 'a_caminho', 'entregue', 'cancelado'] as const;
    type TargetSellerStatus = (typeof ALLOWED_SELLER_STATUSES)[number];
    const nextStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!(ALLOWED_SELLER_STATUSES as readonly string[]).includes(nextStatus)) {
      return res.status(400).json({ message: 'Status inválido' });
    }
    const target = nextStatus as TargetSellerStatus;

    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === String(seller._id));
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });

    if (group.method === 'mercadopago' && group.released && target !== 'entregue') {
      return res.status(400).json({
        message: 'O saldo Mercado Pago deste pedido já foi liberado. Peça ao administrador para ajustar.',
      });
    }

    const now = new Date();
    const wasCancelled = order.status === 'cancelado';

    if (target === 'cancelado') {
      if (order.status !== 'cancelado') {
        await restoreOrderStockIfDeducted(order);
      }
      group.status = 'falhou';
      group.postedAt = undefined;
      group.deliveredAt = undefined;
      group.cancelConfirmedAt = now;
      if (order.paymentGroups.length === 1 || order.paymentGroups.every((g) => g.status === 'falhou')) {
        order.status = 'cancelado';
      }
    } else {
      if (wasCancelled) {
        order.stockDeducted = false;
        await deductOrderStockIfNeeded(order).catch(() => undefined);
      }
      group.status = 'pago';
      if (!group.paidAt) group.paidAt = now;
      group.cancelConfirmedAt = undefined;

      if (target === 'confirmado') {
        group.postedAt = undefined;
        group.deliveredAt = undefined;
        order.status = 'confirmado';
      } else if (target === 'a_caminho') {
        if (!group.postedAt) group.postedAt = now;
        group.deliveredAt = undefined;
        order.status = 'a_caminho';
      } else if (target === 'entregue') {
        if (!group.postedAt) group.postedAt = now;
        if (!group.deliveredAt) group.deliveredAt = now;
        const activeGroups = order.paymentGroups.filter((g) => g.status !== 'falhou');
        if (
          order.paymentGroups.length === 1 ||
          (activeGroups.length > 0 && activeGroups.every((g) => Boolean(g.deliveredAt)))
        ) {
          order.status = 'entregue';
        } else {
          if (order.status === 'cancelado' || order.status === 'pendente') {
            order.status = 'confirmado';
          }
          maybeShipOrder(order);
        }
      }
    }

    await order.save();
    res.json({ ok: true, status: order.status });
  }),
);

// Vendedor marca seu envio como postado/a caminho — funciona tanto com etiqueta do Melhor Envio
// quanto em envios próprios (carta registrada, entrega local, retirada etc., com rastreio opcional).
app.patch(
  '/api/orders/:id/payment-groups/posted',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (order.status === 'cancelado') return res.status(400).json({ message: 'Este pedido foi cancelado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === String(seller._id));
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (group.status !== 'pago') return res.status(400).json({ message: 'Confirme o pagamento antes de marcar como enviado' });
    if (group.postedAt) return res.status(400).json({ message: 'Esse envio já foi marcado como enviado' });
    const rawTracking = typeof req.body?.trackingCode === 'string' ? req.body.trackingCode.trim().slice(0, 80) : '';
    if (rawTracking && !group.trackingCode) {
      group.trackingCode = rawTracking;
    }
    group.postedAt = new Date();
    maybeShipOrder(order);
    await order.save();
    if (order.buyer) {
      const codeSuffix = group.trackingCode ? ` (rastreio: ${group.trackingCode})` : '';
      void notify(order.buyer, {
        icon: '🚚',
        title: 'Pedido enviado!',
        body: `${seller.name} marcou seu pedido #${String(order._id).slice(-6).toUpperCase()} como enviado${codeSuffix}.`,
        link: `/pedido/${order._id}`,
      });
    }
    res.json({ ok: true });
  }),
);

// Vendedor marca seu grupo como entregue — libera a avaliação para o comprador e envia notificação.
// Proteção de escrow: só avança o status global para "entregue" automaticamente quando todos os
// grupos forem Pix direto (sem saldo retido na plataforma). Para grupos Mercado Pago, o saldo só é
// liberado quando o comprador confirmar o recebimento, o admin marcar ou vencer a rede de segurança.
app.patch(
  '/api/orders/:id/payment-groups/delivered',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (order.status === 'cancelado') return res.status(400).json({ message: 'Este pedido foi cancelado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === String(seller._id));
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (group.status !== 'pago') return res.status(400).json({ message: 'Confirme o pagamento antes de marcar como entregue' });
    if (group.deliveredAt || order.status === 'entregue') {
      return res.status(400).json({ message: 'Esse pedido já foi marcado como entregue' });
    }
    const now = new Date();
    if (!group.postedAt) group.postedAt = now;
    group.deliveredAt = now;
    const activeGroups = order.paymentGroups.filter((g) => g.status !== 'falhou');
    if (
      order.paymentGroups.length === 1 ||
      (activeGroups.length > 0 && activeGroups.every((g) => Boolean(g.deliveredAt)))
    ) {
      order.status = 'entregue';
    } else {
      maybeShipOrder(order);
    }
    await order.save();
    if (order.buyer) {
      const needsPaymentConfirm = group.method === 'mercadopago' && !group.released;
      void notify(order.buyer, {
        icon: '⭐',
        title: needsPaymentConfirm
          ? 'Pedido entregue — confirme para liberar o pagamento e avaliar!'
          : 'Pedido entregue — avalie a loja!',
        body: needsPaymentConfirm
          ? `${seller.name} informou a entrega do pedido #${String(order._id).slice(-6).toUpperCase()}. Confirme o recebimento para liberar o pagamento ao vendedor e avalie sua experiência.`
          : `${seller.name} informou a entrega do pedido #${String(order._id).slice(-6).toUpperCase()}. Toque para avaliar sua experiência.`,
        link: `/pedido/${order._id}`,
      });
      const buyer = await User.findById(order.buyer, 'name email').lean();
      if (buyer?.email) {
        void mails.orderDelivered(buyer.email, buyer.name, {
          id: String(order._id),
          sellerName: seller.name,
          needsPaymentConfirm,
        });
      }
    }
    res.json({ ok: true });
  }),
);

// Pega um link de download da etiqueta sempre fresco, escopado pro próprio vendedor — ver o
// comentário em POST /api/admin/orders/:id/payment-groups/:sellerId/label-url (mesma lógica, sem
// isso o link salvo no banco expira em ~30min e o vendedor não consegue mais baixar a etiqueta
// pra imprimir e postar).
app.post(
  '/api/orders/:id/payment-groups/label-url',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === String(seller._id));
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (!group.melhorEnvioId) return res.status(400).json({ message: 'Esse grupo ainda não teve frete comprado' });
    const settings = await getSettings();
    if (!settings.melhorEnvioToken) return res.status(400).json({ message: 'Frete via Correios não está configurado' });
    const status = await checkShipmentStatus({ token: settings.melhorEnvioToken, sandbox: settings.melhorEnvioSandbox, melhorEnvioId: group.melhorEnvioId });
    if (!status.labelUrl) return res.status(400).json({ message: 'A etiqueta ainda não está pronta pra download' });
    group.trackingCode = status.trackingCode;
    group.labelUrl = status.labelUrl;
    await order.save();
    res.json({ labelUrl: status.labelUrl });
  }),
);

// Comprador avisa "já paguei" num grupo Pix direto — não confirma o pagamento sozinho (só o
// vendedor faz isso, acima), só tira o comprador do limbo "paguei e agora?" na tela do pedido e
// avisa o vendedor pra ele checar a conta.
app.patch(
  '/api/orders/:id/payment-groups/mark-paid-by-buyer',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (String(order.buyer) !== String(req.currentUser!._id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const parsed = z.object({ seller: z.string().refine((v) => mongoose.isValidObjectId(v)) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const group = order.paymentGroups.find((g) => String(g.seller) === parsed.data.seller);
    if (!group) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (group.method !== 'pix_direto' || group.status !== 'pendente') {
      return res.status(400).json({ message: 'Esse pagamento não está mais aguardando confirmação' });
    }
    group.buyerMarkedPaidAt = new Date();
    await order.save();
    const sellerDoc = await Seller.findById(group.seller, 'userId whatsapp isOfficial');
    if (sellerDoc?.userId) {
      void notify(sellerDoc.userId, {
        icon: '💸',
        title: 'Um comprador avisou que já pagou!',
        body: `Pedido #${id.slice(-6).toUpperCase()} — ${brl(group.amount)}. Confira sua conta e confirme no painel.`,
        link: '/vender/painel',
      });
    }
    const ownerPhoneByUserId = new Map<string, string>();
    let officialWhatsapp = '';
    if (sellerDoc && onlyDigits(sellerDoc.whatsapp || '').length < 10) {
      if (sellerDoc.isOfficial) {
        officialWhatsapp = (await getSettings()).contactWhatsapp || '';
      } else if (sellerDoc.userId) {
        const owner = await User.findById(sellerDoc.userId, 'phone').lean();
        if (owner?.phone) ownerPhoneByUserId.set(String(sellerDoc.userId), owner.phone);
      }
    }
    const sellerWhatsapp = resolveSellerWhatsapp(sellerDoc ?? undefined, ownerPhoneByUserId, officialWhatsapp);
    res.json({ ok: true, ...(sellerWhatsapp ? { sellerWhatsapp } : {}) });
  }),
);

// Comprador confirma "recebi, sem problemas" — o jeito normal do pedido chegar em "entregue"
// (ver autoConfirmOverdueDeliveries em commission.ts pra quando ele nunca confirma). Libera na
// hora o saldo dos grupos já pagos, igual o PATCH de admin faz.
app.patch(
  '/api/orders/:id/confirm-delivery',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (String(order.buyer) !== String(req.currentUser!._id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const hasShippedOrDelivered = order.status === 'a_caminho' || order.paymentGroups.some((g) => Boolean(g.postedAt || g.deliveredAt));
    if (!hasShippedOrDelivered || order.status === 'cancelado' || order.status === 'entregue' || order.status === 'pendente') {
      return res.status(400).json({ message: 'Aguarde o vendedor marcar o pedido como enviado para confirmar o recebimento' });
    }
    order.status = 'entregue';
    await releaseDeliveredOrderGroups(order);
    res.json(await presentOrder(order));
  }),
);

// Avaliações já feitas pelo comprador neste pedido — usado pra saber quais vendedores do
// pedido ainda podem ser avaliados (ver POST abaixo).
app.get(
  '/api/orders/:id/reviews',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (String(order.buyer) !== String(req.currentUser!._id) && req.currentUser!.role !== 'admin') {
      return res.status(404).json({ message: 'Pedido não encontrado' });
    }
    const reviews = await Review.find({ order: id });
    res.json(reviews.map((r) => r.toJSON()));
  }),
);

const reviewInput = z.object({
  seller: z.string().refine((v) => mongoose.isValidObjectId(v)),
  shippingStars: z.number().int().min(1).max(5),
  packagingStars: z.number().int().min(1).max(5),
  accuracyStars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
});

// Avalia um vendedor do pedido (1 a 5 estrelas + comentário) — só depois de entregue, e uma
// única vez por (pedido, vendedor); a média/contagem do vendedor (Seller.ratingAvg/ratingCount)
// é recalculada na hora, pra já aparecer atualizada na vitrine dele.
app.post(
  '/api/orders/:id/reviews',
  requireAuth,
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const parsed = reviewInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    if (String(order.buyer) !== String(req.currentUser!._id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const sellerGroup = order.paymentGroups.find((g) => String(g.seller) === parsed.data.seller);
    const isSellerDelivered = order.status === 'entregue' || Boolean(sellerGroup?.deliveredAt);
    if (!isSellerDelivered) return res.status(400).json({ message: 'Só é possível avaliar depois que o pedido for entregue' });
    if (!order.items.some((it) => String(it.seller) === parsed.data.seller)) {
      return res.status(400).json({ message: 'Esse vendedor não faz parte deste pedido' });
    }
    try {
      const stars = computeOverallStars(parsed.data.shippingStars, parsed.data.packagingStars, parsed.data.accuracyStars);
      const review = await Review.create({
        seller: parsed.data.seller,
        order: order._id,
        buyer: req.currentUser!._id,
        buyerName: req.currentUser!.name,
        stars,
        shippingStars: parsed.data.shippingStars,
        packagingStars: parsed.data.packagingStars,
        accuracyStars: parsed.data.accuracyStars,
        comment: parsed.data.comment,
      });
      await recomputeSellerRating(parsed.data.seller);
      const reviewedSeller = await Seller.findById(parsed.data.seller, 'userId name').lean();
      if (reviewedSeller?.userId) {
        void notify(reviewedSeller.userId, {
          icon: '⭐',
          title: `Nova avaliação: ${stars.toFixed(1)} estrelas!`,
          body: `${req.currentUser!.name} avaliou sua loja no pedido #${String(order._id).slice(-6).toUpperCase()}.`,
          link: '/vender',
        });
      }
      res.status(201).json(review.toJSON());
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return res.status(409).json({ message: 'Você já avaliou este vendedor para este pedido' });
      throw err;
    }
  }),
);

// ---- Admin (somente usuários com role "admin") ----
app.use('/api/admin', requireAdmin);

const MONTH_KEY = (d: Date) => `${d.getUTCFullYear()}-${d.getUTCMonth()}`;

function lastSixMonths() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1));
    return { key: MONTH_KEY(d), label: d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '') };
  });
}

app.get(
  '/api/admin/stats',
  wrap(async (_req, res) => {
    const months = lastSixMonths();
    const since = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 5, 1));
    const [usersCount, ordersAll, orders, revenueAgg, pendingProducts, usersRecent] = await Promise.all([
      User.countDocuments(),
      Order.countDocuments(),
      Order.find({ createdAt: { $gte: since } }, 'total status createdAt').lean(),
      Order.aggregate<{ _id: null; total: number }>([
        { $match: { status: { $ne: 'cancelado' } } },
        { $group: { _id: null, total: { $sum: '$total' } } },
      ]),
      Product.countDocuments({ status: 'pendente' }),
      User.find({ createdAt: { $gte: since } }, 'createdAt').lean(),
    ]);

    const revenueBy = new Map<string, number>();
    const ordersBy = new Map<string, number>();
    for (const o of orders) {
      const key = MONTH_KEY(new Date(o.createdAt));
      ordersBy.set(key, (ordersBy.get(key) ?? 0) + 1);
      if (o.status !== 'cancelado') revenueBy.set(key, (revenueBy.get(key) ?? 0) + o.total);
    }
    const usersBy = new Map<string, number>();
    for (const u of usersRecent) {
      const key = MONTH_KEY(new Date(u.createdAt));
      usersBy.set(key, (usersBy.get(key) ?? 0) + 1);
    }

    res.json({
      totals: {
        revenue: Math.round(revenueAgg[0]?.total ?? 0),
        orders: ordersAll,
        users: usersCount,
        pendingProducts,
      },
      months: months.map((m) => m.label),
      salesSeries: months.map((m) => Math.round(revenueBy.get(m.key) ?? 0)),
      ordersSeries: months.map((m) => ordersBy.get(m.key) ?? 0),
      usersSeries: months.map((m) => usersBy.get(m.key) ?? 0),
    });
  }),
);

app.get('/api/admin/analytics/summary', wrap(getAnalyticsSummary));
app.post('/api/admin/analytics/demo', wrap(seedDemoAnalytics));
app.delete('/api/admin/analytics/demo', wrap(clearDemoAnalytics));

app.get(
  '/api/admin/users',
  wrap(async (_req, res) => {
    const [users, counts] = await Promise.all([
      User.find().sort({ createdAt: -1 }).limit(500).select('name nickname email role city createdAt avatarUrl').lean(),
      Order.aggregate<{ _id: unknown; n: number }>([{ $group: { _id: '$buyer', n: { $sum: 1 } } }]),
    ]);
    const byId = new Map(counts.map((c) => [String(c._id), c.n]));
    res.json(
      users.map((u) => ({
        id: String(u._id),
        name: u.name,
        nickname: u.nickname ?? '',
        email: u.email,
        role: u.role,
        city: u.city ?? '',
        createdAt: u.createdAt,
        avatarUrl: u.avatarUrl ?? '',
        orders: byId.get(String(u._id)) ?? 0,
      })),
    );
  }),
);

app.get('/api/admin/products', wrap(async (_req, res) => {
  const docs = await Product.find()
    .select('-setItems -deckItems -description')
    .sort({ createdAt: -1 })
    .populate('seller', 'name isOfficial')
    .lean();
  res.json(docs.map(presentProduct));
}));

app.get(
  '/api/admin/sellers',
  wrap(async (_req, res) => {
    const [sellers, counts] = await Promise.all([
      Seller.find().sort({ createdAt: -1 }).lean(),
      Product.aggregate<{ _id: unknown; active: number; total: number }>([
        {
          $group: {
            _id: '$seller',
            active: { $sum: { $cond: [{ $eq: ['$status', 'ativo'] }, 1, 0] } },
            total: { $sum: 1 },
          },
        },
      ]),
    ]);
    const byId = new Map(counts.map((c) => [String(c._id), c]));
    res.json(
      sellers.map((s) => {
        const commission = resolveSellerCommission(s);
        const count = byId.get(String(s._id));
        const { _id, __v, mpAccessTokenEnc, mpRefreshTokenEnc, ...rest } = s as Record<string, unknown>;
        return {
          ...rest,
          id: String(_id),
          logoUrl: resolveSellerLogoUrl(s),
          hasCustomLogo: Boolean(s.logoUrl),
          products: count?.active ?? 0,
          totalProducts: count?.total ?? 0,
          commissionRatePercent: commission.rate,
          isCustomCommission: commission.isCustom,
        };
      }),
    );
  }),
);

// Extrato item a item de toda comissão já cobrada — o que sustenta os números agregados que o
// admin vê na tabela de vendedores e o vendedor vê no próprio painel. `?sellerId=` filtra um só.
app.get(
  '/api/admin/commission/ledger',
  wrap(async (req, res) => {
    const sellerId = typeof req.query.sellerId === 'string' && mongoose.isValidObjectId(req.query.sellerId) ? req.query.sellerId : undefined;
    const filter = sellerId ? { seller: sellerId } : {};
    const list = await CommissionLedgerEntry.find(filter).sort({ createdAt: -1 }).limit(500).populate('seller', 'name');
    res.json(
      list.map((entry) => {
        const { seller, ...rest } = entry.toJSON() as any;
        const isPopulated = seller && typeof seller === 'object';
        return { ...rest, seller: isPopulated ? seller.name : 'Vendedor', sellerId: isPopulated ? String(seller.id ?? seller._id) : String(seller) };
      }),
    );
  }),
);

app.get(
  '/api/admin/withdrawals',
  wrap(async (_req, res) => {
    const list = await WithdrawalRequest.find().sort({ createdAt: -1 }).populate('seller', 'name email');
    res.json(
      list.map((w) => {
        const { seller, ...rest } = w.toJSON() as any;
        const isPopulated = seller && typeof seller === 'object';
        return { ...rest, seller: isPopulated ? seller.name : 'Vendedor', sellerId: isPopulated ? String(seller.id ?? seller._id) : String(seller) };
      }),
    );
  }),
);

const withdrawalResolveSchema = z.object({ status: z.enum(['pago', 'recusado']), note: z.string().trim().max(300).default('') });

// "Pago" = o admin já mandou o Pix por fora (manual) e só registra aqui. "Recusado" devolve o
// valor pro saldo disponível do vendedor (ex.: chave Pix errada, precisa corrigir e pedir de novo).
app.patch(
  '/api/admin/withdrawals/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const parsed = withdrawalResolveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido de saque não encontrado' });
    const withdrawal = await WithdrawalRequest.findById(id);
    if (!withdrawal) return res.status(404).json({ message: 'Pedido de saque não encontrado' });
    if (withdrawal.status !== 'pendente') return res.status(400).json({ message: 'Esse pedido já foi resolvido' });
    withdrawal.status = parsed.data.status;
    withdrawal.note = parsed.data.note;
    withdrawal.resolvedAt = new Date();
    await withdrawal.save();
    if (parsed.data.status === 'recusado') {
      await Seller.updateOne({ _id: withdrawal.seller }, { $inc: { balanceAvailable: withdrawal.amount } });
    }
    const seller = await Seller.findById(withdrawal.seller);
    if (seller?.userId) {
      void notify(seller.userId, {
        icon: parsed.data.status === 'pago' ? '✅' : '⚠️',
        title: parsed.data.status === 'pago' ? 'Saque pago' : 'Saque recusado',
        body: parsed.data.status === 'pago' ? `${brl(withdrawal.amount)} enviado via Pix.` : parsed.data.note || 'Fale com o suporte para mais detalhes.',
        link: '/vender/painel',
      });
    }
    res.json(withdrawal.toJSON());
  }),
);

// ---- Cupons (admin) ----
const couponInputSchema = z
  .object({
    code: z.string().trim().min(3, 'Código precisa de pelo menos 3 caracteres').max(30).regex(/^[A-Za-z0-9_-]+$/, 'Código só pode ter letras, números, - ou _'),
    type: z.enum(COUPON_TYPES),
    value: z.number().min(0).max(100000).default(0),
    active: z.boolean().default(true),
    startsAt: z.coerce.date().nullable().default(null),
    endsAt: z.coerce.date().nullable().default(null),
    minOrderValue: z.number().min(0).max(1000000).default(0),
    usageLimit: z.number().int().min(1).nullable().default(null),
    usageLimitPerUser: z.number().int().min(1).nullable().default(null),
    note: z.string().trim().max(200).default(''),
  })
  .superRefine((d, ctx) => {
    if (d.type === 'percentual' && (d.value <= 0 || d.value > 100)) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Percentual precisa ser entre 1 e 100' });
    if (d.type === 'fixo' && d.value <= 0) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Informe o valor do desconto em reais' });
    if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'A data final precisa ser depois da inicial' });
  });

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

app.get(
  '/api/admin/coupons',
  wrap(async (_req, res) => {
    const [coupons, usage] = await Promise.all([
      Coupon.find().sort({ createdAt: -1 }),
      Order.aggregate<{ _id: string; uses: number; discount: number }>([
        { $match: { couponCode: { $gt: '' }, status: { $ne: 'cancelado' } } },
        { $group: { _id: '$couponCode', uses: { $sum: 1 }, discount: { $sum: '$couponDiscount' } } },
      ]),
    ]);
    const byCode = new Map(usage.map((u) => [u._id, u]));
    res.json(
      coupons.map((c) => ({ ...c.toJSON(), uses: byCode.get(c.code)?.uses ?? 0, totalDiscount: round2(byCode.get(c.code)?.discount ?? 0) })),
    );
  }),
);

app.post(
  '/api/admin/coupons',
  wrap(async (req, res) => {
    const parsed = couponInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    try {
      const coupon = await Coupon.create({ ...parsed.data, code: normalizeCouponCode(parsed.data.code) });
      res.status(201).json({ ...coupon.toJSON(), uses: 0, totalDiscount: 0 });
    } catch (err) {
      if (isDuplicateKey(err)) return res.status(409).json({ message: 'Já existe um cupom com esse código' });
      throw err;
    }
  }),
);

app.patch(
  '/api/admin/coupons/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Cupom não encontrado' });
    const parsed = couponInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const coupon = await Coupon.findById(id);
    if (!coupon) return res.status(404).json({ message: 'Cupom não encontrado' });
    const code = normalizeCouponCode(parsed.data.code);
    // Os usos são contados pelo código gravado nos pedidos — trocar o código zeraria o histórico.
    if (code !== coupon.code && (await Order.exists({ couponCode: coupon.code }))) {
      return res.status(400).json({ message: 'Esse cupom já foi usado, então o código não pode mudar — crie um cupom novo' });
    }
    coupon.set({ ...parsed.data, code });
    try {
      await coupon.save();
    } catch (err) {
      if (isDuplicateKey(err)) return res.status(409).json({ message: 'Já existe um cupom com esse código' });
      throw err;
    }
    const [usage] = await Order.aggregate<{ uses: number; discount: number }>([
      { $match: { couponCode: coupon.code, status: { $ne: 'cancelado' } } },
      { $group: { _id: null, uses: { $sum: 1 }, discount: { $sum: '$couponDiscount' } } },
    ]);
    res.json({ ...coupon.toJSON(), uses: usage?.uses ?? 0, totalDiscount: round2(usage?.discount ?? 0) });
  }),
);

// Pedidos guardam o código como snapshot, então excluir o cupom não mexe em nenhum pedido.
app.delete(
  '/api/admin/coupons/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Cupom não encontrado' });
    const deleted = await Coupon.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ message: 'Cupom não encontrado' });
    res.json({ ok: true });
  }),
);

const adminSellerCommissionValue = z.number().min(0).max(1).nullable();

app.patch(
  '/api/admin/sellers/commission-bulk',
  wrap(async (req, res) => {
    const parsed = z.object({ customCommissionRate: adminSellerCommissionValue }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Porcentagem inválida (use 0% a 100%)' });
    const rate =
      parsed.data.customCommissionRate === null
        ? null
        : Math.round(parsed.data.customCommissionRate * 10000) / 10000;
    const result = await Seller.updateMany({ isOfficial: { $ne: true } }, { $set: { customCommissionRate: rate } });
    res.json({ ok: true, updatedCount: result.modifiedCount });
  }),
);

app.patch(
  '/api/admin/sellers/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const parsed = z
      .object({
        isOfficial: z.boolean().optional(),
        customCommissionRate: adminSellerCommissionValue.optional(),
        logoUrl: sellerLogoUrlSchema.optional(),
      })
      .refine(
        (v) => v.isOfficial !== undefined || v.customCommissionRate !== undefined || v.logoUrl !== undefined,
        'Dados inválidos',
      )
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Vendedor não encontrado' });
    if (parsed.data.isOfficial !== undefined) {
      // Só pode existir um vendedor oficial por vez — desliga qualquer outro antes de ligar este.
      if (parsed.data.isOfficial) await Seller.updateMany({ _id: { $ne: id }, isOfficial: true }, { isOfficial: false });
      seller.isOfficial = parsed.data.isOfficial;
    }
    if (parsed.data.customCommissionRate !== undefined) {
      seller.customCommissionRate =
        parsed.data.customCommissionRate === null
          ? null
          : Math.round(parsed.data.customCommissionRate * 10000) / 10000;
    }
    if (parsed.data.logoUrl !== undefined) {
      seller.logoUrl = parsed.data.logoUrl;
    }
    await seller.save();
    const commission = resolveSellerCommission(seller);
    res.json({
      ...seller.toJSON(),
      logoUrl: resolveSellerLogoUrl(seller),
      hasCustomLogo: Boolean(seller.logoUrl),
      commissionRatePercent: commission.rate,
      isCustomCommission: commission.isCustom,
    });
  }),
);

// Upload de logo de qualquer loja pelo admin (incluindo a loja oficial Itacaré TCG).
// Sobrescreve o mesmo publicId no Cloudinary (itacare-tcg/seller-logos/<id>) para não acumular arquivos órfãos.
app.post(
  '/api/admin/sellers/:id/logo',
  uploadLimiter,
  upload.single('file'),
  wrap(async (req, res) => {
    if (!cloudinaryEnabled) return res.status(503).json({ message: 'Upload de imagens ainda não configurado (Cloudinary).' });
    if (!req.file) return res.status(400).json({ message: 'Envie um arquivo de imagem em "file".' });
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const { url } = await uploadImage(req.file.buffer, 'itacare-tcg/seller-logos', String(seller._id));
    const logoUrl = url.replace('/upload/', '/upload/w_256,h_256,c_fill,g_auto,q_auto,f_auto/');
    seller.logoUrl = logoUrl;
    await seller.save();
    const commission = resolveSellerCommission(seller);
    res.status(201).json({
      ...seller.toJSON(),
      logoUrl: resolveSellerLogoUrl(seller),
      hasCustomLogo: Boolean(seller.logoUrl),
      commissionRatePercent: commission.rate,
      isCustomCommission: commission.isCustom,
    });
  }),
);

const manualSaleSchema = z.object({
  customerName: z.string().trim().min(2).max(80),
  customerContact: z.string().trim().max(120).default(''),
  status: z.enum(ORDER_STATUSES).default('entregue'),
  notes: z.string().trim().max(300).default(''),
  items: z
    .array(
      z.object({
        productId: z.string().refine((v) => mongoose.isValidObjectId(v), 'Produto inválido'),
        qty: z.number().int().min(1).max(999),
        price: z.number().min(0).max(1_000_000).optional(),
      }),
    )
    .min(1)
    .max(50),
});

const adminProductSchema = productSchema.extend({
  seller: z.string().refine((v) => mongoose.isValidObjectId(v), 'Vendedor inválido').optional(),
  status: z.enum(PRODUCT_STATUSES).default('ativo'),
});
const adminProductCreateSchema = adminProductSchema.superRefine(requireSinglePhoto);

const adminUserUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  nickname: z.string().trim().max(40).optional(),
  city: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(['user', 'admin']).optional(),
});

app.get(
  '/api/admin/orders',
  wrap(async (_req, res) => {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(200).populate('buyer', 'name email').lean();
    const allItems = orders.flatMap((o) => o.items);
    await enrichOrderItems(allItems as any[]);
    res.json(
      orders.map((o) => {
        const { _id, __v, buyer, ...rest } = o as Record<string, any>;
        const buyerObj = buyer && typeof buyer === 'object' ? { ...buyer, id: String(buyer._id ?? buyer.id) } : buyer;
        if (buyerObj && '_id' in buyerObj) delete buyerObj._id;
        return { ...rest, id: String(_id), buyer: buyerObj };
      }),
    );
  }),
);

app.post(
  '/api/admin/orders',
  wrap(async (req, res) => {
    const parsed = manualSaleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const { customerName, customerContact, status, notes, items } = parsed.data;

    const products = await Product.find({ _id: { $in: items.map((i) => i.productId) } }).populate('seller', 'name');
    const byId = new Map(products.map((p) => [String(p._id), p]));
    const lines = [];
    for (const it of items) {
      const p = byId.get(it.productId);
      if (!p) return res.status(400).json({ message: 'Produto não encontrado' });
      const seller = p.seller as unknown as { _id: unknown; name: string };
      lines.push({
        product: p._id,
        name: p.name,
        price: it.price ?? p.price,
        qty: it.qty,
        seller: seller._id,
        sellerName: seller.name,
        cardNumber: p.cardNumber || '',
        setName: p.setName || '',
        imageUrl: p.imageUrl || '',
        imageZoomUrl: p.imageZoomUrl || p.imageUrl || '',
        game: p.game || 'pokemon',
        rarity: p.rarity || '',
        condition: p.condition || '',
      });
    }

    // Mesma baixa atômica do checkout: se faltar estoque em alguma linha, desfaz as anteriores.
    const decremented: { id: unknown; qty: number }[] = [];
    const rollback = () =>
      Promise.all(decremented.map((d) => Product.updateOne({ _id: d.id }, stockRestorePipeline(d.qty), { updatePipeline: true })));
    for (const line of lines) {
      const r = await Product.updateOne(
        { _id: line.product, stock: { $gte: line.qty } },
        stockSalePipeline(line.qty),
        { updatePipeline: true },
      );
      if (r.modifiedCount === 0) {
        await rollback();
        return res.status(400).json({ message: `Estoque insuficiente para ${line.name}` });
      }
      decremented.push({ id: line.product, qty: line.qty });
    }

    const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
    try {
      const order = await Order.create({
        channel: 'manual',
        customerName,
        customerContact,
        status,
        notes,
        items: lines,
        deliveryId: 'manual',
        deliveryRegion: 'Venda presencial',
        deliveryFee: 0,
        subtotal,
        total: subtotal,
      });
      res.status(201).json(order.toJSON());
    } catch (err) {
      await rollback();
      throw err;
    }
  }),
);

app.patch(
  '/api/admin/orders/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const status = z.enum(ORDER_STATUSES).safeParse(req.body?.status);
    if (!status.success) return res.status(400).json({ message: 'Status inválido' });
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const wasDelivered = order.status === 'entregue';
    const wasCancelled = order.status === 'cancelado';
    if (status.data === 'cancelado' && !wasCancelled) {
      await restoreOrderStockIfDeducted(order);
    } else if (status.data !== 'pendente' && status.data !== 'cancelado' && order.stockDeducted === false) {
      const stockRes = await deductOrderStockIfNeeded(order);
      if (!stockRes.ok) {
        return res.status(409).json({
          message: `Não foi possível avançar o pedido: "${stockRes.failedName}" não tem mais estoque suficiente.`,
        });
      }
    }
    order.status = status.data;
    await order.save();
    // "released" por grupo garante que isso é seguro mesmo se o PATCH repetir — só processa de
    // novo o que ainda não foi liberado (ex.: um grupo cujo pagamento confirmou só depois).
    if (status.data === 'entregue' && !wasDelivered && order.channel !== 'manual') {
      await releaseDeliveredOrderGroups(order);
      if (order.buyer) {
        void notify(order.buyer, {
          icon: '⭐',
          title: 'Pedido entregue — avalie sua compra!',
          body: `Seu pedido #${String(order._id).slice(-6).toUpperCase()} foi entregue. Avalie o vendedor e ajude a comunidade.`,
          link: `/pedido/${order._id}`,
        });
        const buyer = await User.findById(order.buyer, 'name email').lean();
        if (buyer?.email) {
          void mails.orderDelivered(buyer.email, buyer.name, { id: String(order._id) });
        }
      }
    }
    res.json(order.toJSON());
  }),
);

// Gera a etiqueta dos Correios de verdade pra um grupo de pagamento (ver docs/entrega-correios.md
// pro fluxo completo explicado) — compra o frete usando o saldo da carteira do Melhor Envio e
// devolve código de rastreio + link da etiqueta. Só faz sentido pra entrega quotedByCep, com o
// grupo já pago, e uma vez só (não deixa comprar de novo se já tem rastreio).
app.post(
  '/api/admin/orders/:id/payment-groups/:sellerId/ship',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const sellerId = String(req.params.sellerId);
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(sellerId)) {
      return res.status(404).json({ message: 'Pedido não encontrado' });
    }
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === sellerId);
    if (!group) return res.status(404).json({ message: 'Grupo de pagamento não encontrado' });
    if (group.status !== 'pago') return res.status(400).json({ message: 'Só é possível gerar etiqueta depois do pagamento confirmado' });
    // Checa melhorEnvioId, não só trackingCode: o frete já foi pago mesmo se a etiqueta ainda
    // estiver processando (ver "pending" em buyShippingLabel) — sem isso, clicar de novo compraria
    // o frete uma segunda vez. Pra esses casos existe o botão "Verificar etiqueta" (endpoint abaixo).
    if (group.melhorEnvioId) return res.status(400).json({ message: 'O frete desse grupo já foi comprado — use "Verificar etiqueta" pra ver se já ficou pronta' });

    const settings = await getSettings();
    if (!settings.melhorEnvioToken) return res.status(400).json({ message: 'Configure o token do Melhor Envio em Configurações antes' });
    const delivery = settings.deliveryOptions.find((d) => d.id === order.deliveryId);
    if (!delivery?.quotedByCep) return res.status(400).json({ message: 'Essa entrega não usa Correios/Melhor Envio' });

    const buyer = await User.findById(order.buyer);
    if (!buyer) return res.status(404).json({ message: 'Comprador não encontrado' });
    if (!buyer.address?.zip || !buyer.address?.street) {
      return res.status(400).json({ message: 'Comprador não tem endereço completo cadastrado — peça pra ele completar o endereço no perfil' });
    }

    // O pacote sai fisicamente de onde o vendedor está, não de um endereço fixo — pra loja
    // oficial é o endereço da operação (Settings.origin*); pra vendedor avulso, a encomenda está
    // na casa/loja dele, então usa o endereço do próprio perfil (User.address), não o da loja.
    const seller = await Seller.findById(sellerId);
    if (!seller) return res.status(404).json({ message: 'Vendedor não encontrado' });
    let from: { name: string; document: string; phone: string; email: string; zip: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string };
    if (seller.isOfficial) {
      if (!settings.originZip || !settings.originStreet) {
        return res.status(400).json({ message: 'Endereço de origem da loja não está completo em Admin → Configurações' });
      }
      from = {
        name: settings.originName,
        document: settings.originDocument,
        phone: settings.originPhone,
        email: settings.originEmail,
        zip: settings.originZip,
        street: settings.originStreet,
        number: settings.originNumber,
        complement: settings.originComplement,
        neighborhood: settings.originNeighborhood,
        city: settings.originCity,
        state: settings.originState,
      };
    } else {
      const sellerUser = seller.userId ? await User.findById(seller.userId) : null;
      if (!sellerUser || !sellerUser.address?.zip || !sellerUser.address?.street) {
        return res.status(400).json({ message: 'Esse vendedor não tem endereço completo no perfil — peça pra ele preencher o endereço antes de gerar a etiqueta' });
      }
      from = {
        name: sellerUser.name,
        document: sellerUser.cpf || sellerUser.cnpj,
        phone: sellerUser.phone,
        email: sellerUser.email,
        zip: sellerUser.address.zip,
        street: sellerUser.address.street,
        number: sellerUser.address.number,
        complement: sellerUser.address.complement,
        neighborhood: sellerUser.address.neighborhood,
        city: sellerUser.city,
        state: sellerUser.address.state,
      };
    }

    const items = order.items.filter((it) => String(it.seller) === sellerId);
    const insuranceValue = round2(items.reduce((n, it) => n + it.price * it.qty, 0));

    try {
      const label = await buyShippingLabel({
        token: settings.melhorEnvioToken,
        sandbox: settings.melhorEnvioSandbox,
        from,
        to: {
          name: buyer.name,
          document: buyer.cpf || buyer.cnpj,
          phone: buyer.phone,
          email: buyer.email,
          zip: buyer.address.zip,
          street: buyer.address.street,
          number: buyer.address.number,
          complement: buyer.address.complement,
          neighborhood: buyer.address.neighborhood,
          city: buyer.city,
          state: buyer.address.state,
        },
        items: items.map((it) => ({ name: it.name, category: it.category, qty: it.qty, unitValue: it.price })),
        insuranceValue,
      });
      group.melhorEnvioId = label.melhorEnvioId;
      group.shippedAt = new Date();
      if (!label.pending) {
        group.trackingCode = label.trackingCode;
        group.labelUrl = label.labelUrl;
      }
      await order.save();
      if (seller.userId) {
        void notify(
          seller.userId,
          label.pending
            ? {
                icon: '📦',
                title: 'Frete pago — etiqueta sendo gerada',
                body: `Pedido #${id.slice(-6).toUpperCase()} — o Melhor Envio está processando, confira seu painel em alguns minutos.`,
                link: '/vender/painel',
              }
            : {
                icon: '📦',
                title: 'Etiqueta de envio pronta!',
                body: `Pedido #${id.slice(-6).toUpperCase()} — imprima a etiqueta e poste nos Correios.`,
                link: '/vender/painel',
              },
        );
      }
      res.json(await presentOrder(order));
    } catch (err) {
      res.status(502).json({ message: err instanceof Error ? err.message : 'Falha ao gerar etiqueta' });
    }
  }),
);

// Reconsulta um frete já comprado (melhorEnvioId existe, mas a etiqueta ainda não tinha ficado
// pronta da última vez — ver "pending" em buyShippingLabel/checkShipmentStatus). Não compra de
// novo, só pergunta pro Melhor Envio se já terminou de processar.
app.post(
  '/api/admin/orders/:id/payment-groups/:sellerId/refresh-tracking',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const sellerId = String(req.params.sellerId);
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(sellerId)) {
      return res.status(404).json({ message: 'Pedido não encontrado' });
    }
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === sellerId);
    if (!group) return res.status(404).json({ message: 'Grupo de pagamento não encontrado' });
    if (!group.melhorEnvioId) return res.status(400).json({ message: 'Esse grupo ainda não teve frete comprado' });
    if (group.trackingCode) return res.json(await presentOrder(order));

    const settings = await getSettings();
    if (!settings.melhorEnvioToken) return res.status(400).json({ message: 'Configure o token do Melhor Envio em Configurações antes' });
    const status = await checkShipmentStatus({ token: settings.melhorEnvioToken, sandbox: settings.melhorEnvioSandbox, melhorEnvioId: group.melhorEnvioId });
    if (status.ready) {
      group.trackingCode = status.trackingCode;
      group.labelUrl = status.labelUrl;
      await order.save();
    }
    res.json(await presentOrder(order));
  }),
);

// Pega um link de download da etiqueta sempre fresco — o link que o Melhor Envio devolve é um S3
// pré-assinado que expira em ~30min, então nunca dá pra confiar no `labelUrl` já salvo no banco
// se o admin voltar pra olhar o pedido horas/dias depois. Sempre reconsulta na hora do clique
// (nunca compra de novo — só pergunta o status de um frete que já existe).
app.post(
  '/api/admin/orders/:id/payment-groups/:sellerId/label-url',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const sellerId = String(req.params.sellerId);
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(sellerId)) {
      return res.status(404).json({ message: 'Pedido não encontrado' });
    }
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === sellerId);
    if (!group) return res.status(404).json({ message: 'Grupo de pagamento não encontrado' });
    if (!group.melhorEnvioId) return res.status(400).json({ message: 'Esse grupo ainda não teve frete comprado' });
    const settings = await getSettings();
    if (!settings.melhorEnvioToken) return res.status(400).json({ message: 'Configure o token do Melhor Envio em Configurações antes' });
    const status = await checkShipmentStatus({ token: settings.melhorEnvioToken, sandbox: settings.melhorEnvioSandbox, melhorEnvioId: group.melhorEnvioId });
    if (!status.labelUrl) return res.status(400).json({ message: 'A etiqueta ainda não está pronta pra download' });
    group.trackingCode = status.trackingCode;
    group.labelUrl = status.labelUrl;
    await order.save();
    res.json({ labelUrl: status.labelUrl });
  }),
);

// Marca que o vendedor REALMENTE levou o pacote na agência dos Correios — diferente de
// comprar a etiqueta (isso só gasta o saldo do Melhor Envio, pode ter acontecido dias antes).
// É esse campo (postedAt), não o da compra da etiqueta, que faz o pedido avançar pra "a_caminho"
// (ver maybeShipOrder em commission.ts). O admin pode marcar aqui no lugar de qualquer vendedor;
// o próprio vendedor também pode marcar pelo painel dele (ver PATCH /api/orders/:id/payment-groups/posted abaixo).
app.post(
  '/api/admin/orders/:id/payment-groups/:sellerId/posted',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const sellerId = String(req.params.sellerId);
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(sellerId)) {
      return res.status(404).json({ message: 'Pedido não encontrado' });
    }
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const group = order.paymentGroups.find((g) => String(g.seller) === sellerId);
    if (!group) return res.status(404).json({ message: 'Grupo de pagamento não encontrado' });
    if (!group.trackingCode) return res.status(400).json({ message: 'Esse grupo ainda não tem etiqueta pronta' });
    if (group.postedAt) return res.json(await presentOrder(order));
    group.postedAt = new Date();
    maybeShipOrder(order);
    await order.save();
    res.json(await presentOrder(order));
  }),
);

// Desfaz todo efeito colateral de um pedido (saldo do vendedor, extrato de comissão, avaliações,
// estoque) e apaga o documento — usado tanto pelo DELETE direto abaixo quanto pela exclusão em
// cascata de usuário (ver DELETE /api/admin/users/:id). Não mexe no pagamento em si no Mercado
// Pago (sem estorno automático) — é só pra limpar pedido de teste, nunca um "cancelar com
// reembolso" de pedido real.
async function reverseAndDeleteOrder(order: OrderDoc) {
  for (const group of order.paymentGroups) {
    if (group.method !== 'mercadopago' || group.status !== 'pago') continue;
    if (group.released) {
      const entries = await CommissionLedgerEntry.find({ order: order._id, seller: group.seller });
      const netReleased = round2(group.amount - entries.reduce((s, e) => s + e.commissionAmount, 0));
      const feeUnits = entries.reduce((s, e) => s + e.qty, 0);
      await Seller.updateOne({ _id: group.seller }, { $inc: { balanceAvailable: -netReleased, feeUnitsSold: -feeUnits } });
      await CommissionLedgerEntry.deleteMany({ order: order._id, seller: group.seller });
    } else {
      await Seller.updateOne({ _id: group.seller }, { $inc: { balancePending: -group.amount } });
    }
  }
  const reviews = await Review.find({ order: order._id });
  if (reviews.length) {
    await Review.deleteMany({ order: order._id });
    for (const sellerId of new Set(reviews.map((r) => String(r.seller)))) await recomputeSellerRating(sellerId);
  }
  await restoreOrderStockIfDeducted(order);
  await order.deleteOne();
}

app.delete(
  '/api/admin/orders/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const force = req.query.force === 'true';
    // Pedido online tem pagamento/comissão/repasse de verdade: por padrão só venda manual pode
    // ser apagada. ?force=true (admin confirmando de propósito — ex.: limpar pedido de teste).
    if (order.channel !== 'manual' && !force) {
      return res.status(400).json({ message: 'Só vendas manuais podem ser excluídas' });
    }
    await reverseAndDeleteOrder(order);
    res.json({ ok: true });
  }),
);

// Loja (vendedor) com pedido de verdade: por padrão só avisa (hasOrders) sem apagar nada.
// ?force=true desfaz o saldo/comissão desses pedidos e apaga tudo (produtos, avaliações, extrato,
// saques, a loja). Pedido com item de OUTRO vendedor junto (carrinho misto) não é tocado — recusa
// a exclusão forçada nesse caso em vez de arriscar apagar histórico de um vendedor diferente.
app.delete(
  '/api/admin/sellers/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Loja não encontrada' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada' });
    const force = req.query.force === 'true';
    const orders = await Order.find({ 'items.seller': seller._id });
    if (orders.length && !force) return res.json({ hasOrders: true });
    if (orders.length) {
      const mixed = orders.some((o) => o.items.some((it) => String(it.seller) !== id));
      if (mixed) {
        return res.status(400).json({ message: 'Essa loja tem pedido com item de outro vendedor junto — não dá pra forçar a exclusão com segurança.' });
      }
      for (const order of orders) await reverseAndDeleteOrder(order);
    }
    await Product.deleteMany({ seller: seller._id });
    await MypArchivedItem.deleteMany({ seller: seller._id });
    await Review.deleteMany({ seller: seller._id });
    await CommissionLedgerEntry.deleteMany({ seller: seller._id });
    await WithdrawalRequest.deleteMany({ seller: seller._id });
    await seller.deleteOne();
    res.json({ deleted: true });
  }),
);

// Permite ao admin desvincular a conta MYP de um lojista (ex: disputa de posse) sem tocar nos
// produtos já publicados na vitrine.
app.delete(
  '/api/admin/sellers/:id/myp-link',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Loja não encontrada' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Loja não encontrada' });
    abortSellerSync(String(seller._id));
    await Promise.all([
      Seller.updateOne({ _id: seller._id }, { $unset: { mypUsername: 1, mypLastSyncedAt: 1 } }),
      MypArchivedItem.deleteMany({ seller: seller._id }),
    ]);
    res.json({ ok: true });
  }),
);

const deliveryOptionInput = z.object({
  id: z.string().trim().min(1).max(40).regex(/^[a-z0-9-]+$/, 'Identificador inválido'),
  region: z.string().trim().min(2).max(80),
  time: z.string().trim().min(1).max(60),
  fee: z.number().min(0).max(10_000),
  freeAbove: z.number().min(0).max(100_000).nullable().optional(),
  description: z.string().trim().max(200).default(''),
  quotedByCep: z.boolean().default(false),
});

const partnerInput = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(80),
  imageUrl: z.string().trim().min(1).max(500),
  url: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !v || v.startsWith('http://') || v.startsWith('https://'), 'URL do parceiro deve começar com http:// ou https://')
    .default(''),
});

const settingsInput = z.object({
  deliveryOptions: z.array(deliveryOptionInput).min(1).max(20),
  partners: z.array(partnerInput).max(40).default([]),
  contactEmail: z.string().trim().email('E-mail inválido').or(z.literal('')),
  contactWhatsapp: z.string().trim().max(30),
  city: z.string().trim().max(80),
  instagramUrl: z
    .string()
    .trim()
    .max(200)
    .refine((v) => !v || v.startsWith('http://') || v.startsWith('https://'), 'URL do Instagram deve começar com http:// ou https://'),
  whatsappCommunityUrl: z
    .string()
    .trim()
    .max(200)
    .refine((v) => !v || v.startsWith('http://') || v.startsWith('https://'), 'Link da comunidade do WhatsApp deve começar com http:// ou https://'),
  melhorEnvioToken: z.string().trim().max(2000).default(''),
  melhorEnvioSandbox: z.boolean().default(true),
  originZip: z.string().trim().max(9).default(''),
  originName: z.string().trim().max(120).default(''),
  originDocument: z.string().trim().max(20).default(''),
  originPhone: z.string().trim().max(20).default(''),
  originEmail: z.string().trim().max(120).default(''),
  originStreet: z.string().trim().max(120).default(''),
  originNumber: z.string().trim().max(20).default(''),
  originComplement: z.string().trim().max(80).default(''),
  originNeighborhood: z.string().trim().max(80).default(''),
  originCity: z.string().trim().max(80).default(''),
  originState: z.string().trim().max(2).default(''),
  pickupAddress: z.string().trim().max(300).default('Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000'),
  pickupInstructions: z.string().trim().max(500).default('Retirada no balcão da loja. Apresente o comprovante ou número do pedido ao chegar.'),
  minOrderSubtotal: z.number().min(0).max(10000).default(10),
});

app.get(
  '/api/admin/settings',
  wrap(async (_req, res) => {
    res.json((await getSettings()).toJSON());
  }),
);

app.patch(
  '/api/admin/settings',
  wrap(async (req, res) => {
    const parsed = settingsInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const ids = parsed.data.deliveryOptions.map((d) => d.id);
    if (new Set(ids).size !== ids.length) return res.status(400).json({ message: 'Cada região precisa de um identificador único' });
    const settings = await getSettings({ fresh: true });
    settings.set({
      ...parsed.data,
      deliveryOptions: parsed.data.deliveryOptions.map((d) => ({ ...d, freeAbove: d.freeAbove ?? undefined })),
    });
    await settings.save();
    settingsCache = { expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS, doc: settings };
    res.json(settings.toJSON());
  }),
);

app.post(
  '/api/admin/products',
  wrap(async (req, res) => {
    const parsed = adminProductCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const own = (await ownSeller(req)) ?? (await Seller.findOne({ isOfficial: true }));
    const seller = own ?? (parsed.data.seller ? await Seller.findById(parsed.data.seller) : null);
    if (!seller) return res.status(400).json({ message: 'Vendedor oficial não encontrado. Configure sua loja antes de criar produtos.' });
    // Mesma invariante estoque↔status da edição (syncStatusWithStockEdit) — sem isso, dava pra
    // nascer com estoque 0 e status ativo: visível na vitrine, impossível de comprar.
    const status = parsed.data.stock === 0 ? 'inativo' : parsed.data.status;
    const product = await Product.create({ ...parsed.data, status, seller: seller._id });
    res.status(201).json(presentProduct(await product.populate('seller', 'name isOfficial')));
  }),
);

app.get(
  '/api/admin/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id).populate('seller', 'name isOfficial').lean();
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    res.json(presentProduct(doc));
  }),
);

app.patch(
  '/api/admin/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const parsed = adminProductSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const doc = await Product.findById(id);
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    const { seller: sellerId, ...fields } = sentKeysOnly(parsed.data, req.body);
    if (sellerId && sellerId !== String(doc.seller)) {
      const newSeller = await Seller.findById(sellerId);
      if (!newSeller) return res.status(400).json({ message: 'Vendedor não encontrado' });
      doc.seller = newSeller._id;
    }
    const previousStatus = doc.status;
    const previousStock = doc.stock;
    Object.assign(doc, fields);
    // Sempre checa a invariante, mesmo quando só `status` veio no corpo (ex.: aprovar/reativar
    // um anúncio esgotado sem tocar no estoque não pode deixá-lo 'ativo' com stock 0).
    syncStatusWithStockEdit(doc, previousStock);
    await doc.save();
    await doc.populate('seller', 'name email userId isOfficial');
    if (fields.status && previousStatus !== doc.status) {
      const seller = doc.seller as unknown as { name: string; email: string; userId?: string };
      void mails.productStatus(seller.email, seller.name, { name: doc.name, price: doc.price, category: doc.category }, doc.status);
      if (seller.userId) {
        const approved = doc.status === 'ativo';
        void notify(seller.userId, {
          icon: approved ? '✅' : '⏸️',
          title: approved ? 'Anúncio aprovado!' : `Anúncio ${doc.status}`,
          body: doc.name,
          link: '/vender/painel',
        });
      }
    }
    res.json(presentProduct(doc));
  }),
);

// Produto com pedidos não pode sumir por padrão (os pedidos guardam nome e preço, só o vínculo
// `item.product` fica órfão): nesse caso só arquiva. ?force=true (uso deliberado do admin, ex.:
// limpar produtos de teste com pedidos de teste) pula essa trava e apaga de qualquer forma.
app.delete(
  '/api/admin/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id);
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    const force = req.query.force === 'true';
    const hasOrders = !force && (await Order.exists({ 'items.product': doc._id }));
    if (hasOrders) {
      doc.status = 'inativo';
      await doc.save();
      return res.json({ archived: true });
    }
    await doc.deleteOne();
    res.json({ deleted: true });
  }),
);

const adminImportSetSchema = z.object({
  game: z.string().trim().default('pokemon'),
  setRef: z.string().trim().min(1),
  setName: z.string().trim().optional(),
  defaultPrice: z.number().min(0).max(1_000_000).optional(),
  condition: z.enum(CONDITIONS).default('NM'),
  status: z.enum(PRODUCT_STATUSES).default('inativo'),
  skipExisting: z.boolean().default(true),
});

app.post(
  '/api/admin/products/import-set',
  wrap(async (req, res) => {
    const parsed = adminImportSetSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const { game, setRef, setName: overrideSetName, defaultPrice, condition, status, skipExisting } = parsed.data;

    const own = (await ownSeller(req)) ?? (await Seller.findOne({ isOfficial: true }));
    if (!own) return res.status(400).json({ message: 'Vendedor oficial não encontrado. Configure sua loja antes de importar.' });

    // Busca todas as cartas oficiais da coleção (até 1000)
    const setResult = await searchCardsBySet(setRef, 1, 1000);
    if (!setResult || setResult.items.length === 0) {
      return res.status(404).json({ message: 'Nenhuma carta oficial encontrada para esta coleção.' });
    }

    const resolvedSetName = overrideSetName || setResult.setName;

    // Se skipExisting, consulta cartas já cadastradas para esse vendedor na mesma coleção
    const existingSet = new Set<string>();
    if (skipExisting) {
      const existingProducts = await Product.find({
        seller: own._id,
        setName: resolvedSetName,
      }).select('cardNumber condition');
      for (const p of existingProducts) {
        existingSet.add(`${(p.cardNumber || '').trim().toLowerCase()}|${p.condition}`);
      }
    }

    const toInsert: any[] = [];
    let skippedCount = 0;

    for (const card of setResult.items) {
      const cardNum = (card.number || '').trim();
      const key = `${cardNum.toLowerCase()}|${condition}`;
      if (skipExisting && existingSet.has(key)) {
        skippedCount++;
        continue;
      }

      const price = defaultPrice && defaultPrice > 0 ? defaultPrice : (card.marketPrice?.avg ?? 1.00);
      toInsert.push({
        name: card.name,
        description: `Carta oficial ${card.name} (${card.number}) da coleção ${resolvedSetName}.`,
        price,
        game: card.game || game || 'pokemon',
        category: 'single',
        type: 'colorless',
        condition,
        rarity: card.rarity || 'common',
        setName: resolvedSetName,
        cardNumber: card.number,
        stock: 0, // Rascunho sem estoque até o lojista preencher
        status, // 'inativo' por padrão
        soldCount: 0,
        imageUrl: card.imageUrl || '',
        imageZoomUrl: card.imageLarge || '',
        catalogRef: `card:${card.id}`,
        seller: own._id,
      });
    }

    if (toInsert.length > 0) {
      await Product.insertMany(toInsert);
    }

    res.status(201).json({
      totalCards: setResult.total,
      imported: toInsert.length,
      skipped: skippedCount,
      setName: resolvedSetName,
    });
  }),
);

const adminBulkActionSchema = z.object({
  action: z.enum(['activate', 'pause', 'adjust_price', 'delete']),
  ids: z.array(z.string().refine((id) => mongoose.isValidObjectId(id), 'ID inválido')).min(1),
  percent: z.number().min(-100).max(1000).optional(),
});

app.post(
  '/api/admin/products/bulk-action',
  wrap(async (req, res) => {
    const parsed = adminBulkActionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const { action, ids, percent } = parsed.data;

    if (action === 'activate') {
      // Nunca reativa em massa um anúncio esgotado — stock 0 some da listagem de propósito,
      // reposição tem que vir de um aumento de estoque explícito, não de um "ativar" cego.
      const result = await Product.updateMany({ _id: { $in: ids }, stock: { $gt: 0 } }, { $set: { status: 'ativo' } });
      return res.json({ ok: true, modifiedCount: result.modifiedCount });
    }

    if (action === 'pause') {
      const result = await Product.updateMany({ _id: { $in: ids } }, { $set: { status: 'inativo' } });
      return res.json({ ok: true, modifiedCount: result.modifiedCount });
    }

    if (action === 'delete') {
      const orderedProductIds = (
        await Order.find({ 'items.product': { $in: ids } }).distinct('items.product')
      ).map(String);
      const archiveIds = ids.filter((id) => orderedProductIds.includes(id));
      const deleteIds = ids.filter((id) => !orderedProductIds.includes(id));

      if (archiveIds.length > 0) {
        await Product.updateMany({ _id: { $in: archiveIds } }, { $set: { status: 'inativo' } });
      }
      if (deleteIds.length > 0) {
        await Product.deleteMany({ _id: { $in: deleteIds } });
      }
      return res.json({
        ok: true,
        deletedCount: deleteIds.length,
        archivedCount: archiveIds.length,
        modifiedCount: deleteIds.length + archiveIds.length,
      });
    }

    if (action === 'adjust_price') {
      if (typeof percent !== 'number' || Number.isNaN(percent)) {
        return res.status(400).json({ message: 'Informe o percentual de ajuste.' });
      }
      const products = await Product.find({ _id: { $in: ids } }).select('_id price');
      const ops = products.map((p) => {
        const factor = 1 + percent / 100;
        const newPrice = Math.max(0.01, round2(p.price * factor));
        return {
          updateOne: {
            filter: { _id: p._id },
            update: { $set: { price: newPrice } },
          },
        };
      });
      if (ops.length > 0) {
        await Product.bulkWrite(ops);
      }
      return res.json({ ok: true, modifiedCount: ops.length });
    }

    res.status(400).json({ message: 'Ação não reconhecida' });
  }),
);

app.get(
  '/api/admin/users/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Usuário não encontrado' });
    const user = await User.findById(id).select('-passwordHash');
    if (!user) return res.status(404).json({ message: 'Usuário não encontrado' });
    const [orders, seller] = await Promise.all([
      Order.find({ buyer: id }).sort({ createdAt: -1 }).limit(50),
      Seller.findOne({ userId: id }),
    ]);
    res.json({
      user: user.toJSON(),
      orders: orders.map((o) => o.toJSON()),
      seller: seller ? { id: String(seller._id), name: seller.name, isOfficial: seller.isOfficial } : null,
    });
  }),
);

app.patch(
  '/api/admin/users/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Usuário não encontrado' });
    const parsed = adminUserUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    if (parsed.data.role === 'user' && String(req.currentUser!._id) === id) {
      return res.status(400).json({ message: 'Você não pode remover o próprio acesso de admin' });
    }
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'Usuário não encontrado' });
    Object.assign(user, parsed.data);
    await user.save();
    res.json(user.toJSON());
  }),
);

// Usuário com loja ou pedido tem histórico de verdade: por padrão só desativa a conta (bloqueia
// login, ver /auth/login e loadUser em auth.ts). ?force=true (admin confirmando de propósito —
// ex.: limpar conta de teste) apaga tudo em cascata: pedidos como comprador (desfazendo saldo e
// avaliação de cada um, ver reverseAndDeleteOrder), avaliações feitas sobre outros vendedores, e
// a própria loja com produtos/comissão/saques se ela existir.
app.delete(
  '/api/admin/users/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Usuário não encontrado' });
    if (String(req.currentUser!._id) === id) return res.status(400).json({ message: 'Você não pode excluir a própria conta' });
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'Usuário não encontrado' });
    const force = req.query.force === 'true';
    const seller = await Seller.findOne({ userId: id });
    const hasOrders = await Order.exists({ buyer: id });
    if ((seller || hasOrders) && !force) {
      user.active = false;
      await user.save();
      return res.json({ archived: true });
    }

    const orders = await Order.find({ buyer: id });
    for (const order of orders) await reverseAndDeleteOrder(order);

    const reviewsAsBuyer = await Review.find({ buyer: id });
    if (reviewsAsBuyer.length) {
      await Review.deleteMany({ buyer: id });
      for (const sellerId of new Set(reviewsAsBuyer.map((r) => String(r.seller)))) await recomputeSellerRating(sellerId);
    }

    if (seller) {
      await Product.deleteMany({ seller: seller._id });
      await Review.deleteMany({ seller: seller._id });
      await CommissionLedgerEntry.deleteMany({ seller: seller._id });
      await WithdrawalRequest.deleteMany({ seller: seller._id });
      await seller.deleteOne();
    }
    await Notification.deleteMany({ user: id });
    await user.deleteOne();
    res.json({ deleted: true });
  }),
);

// Helpers de escape para injeção de SEO no HTML e XML
function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Nome/descrição de produto e bio de loja são texto livre do vendedor. JSON.stringify sozinho
// não escapa "</script>" — um nome de produto contendo essa sequência fecharia a tag cedo e
// injetaria HTML/script arbitrário na página (XSS armazenado). "<" é idêntico a "<" quando
// o JSON é parseado, mas não fecha nenhuma tag ao ser embutido cru dentro de <script>.
function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

// Cache em memória do sitemap (15 min) para evitar 2s+ por hit e picos 5xx no Render Free Tier
const SITEMAP_CACHE_TTL_MS = 15 * 60 * 1000;
let sitemapCache: { xml: string; expiresAt: number } | null = null;

// Endpoint dinâmico de sitemap.xml com produtos ativos, ofertas agrupadas, leilões e lojas
app.get('/sitemap.xml', async (_req, res) => {
  try {
    if (sitemapCache && sitemapCache.expiresAt > Date.now()) {
      res.header('Content-Type', 'application/xml; charset=utf-8');
      res.header('Cache-Control', 'public, max-age=3600, s-maxage=3600');
      return res.send(sitemapCache.xml);
    }

    const baseUrl = 'https://itacaretcg.com.br';
    const now = new Date().toISOString().split('T')[0];

    const staticPages = [
      { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
      { loc: `${baseUrl}/produtos`, priority: '0.9', changefreq: 'daily' },
      { loc: `${baseUrl}/lojas`, priority: '0.8', changefreq: 'daily' },
      { loc: `${baseUrl}/vender`, priority: '0.8', changefreq: 'weekly' },
      { loc: `${baseUrl}/busca`, priority: '0.8', changefreq: 'daily' },
      { loc: `${baseUrl}/leiloes`, priority: '0.8', changefreq: 'daily' },
      { loc: `${baseUrl}/colecoes`, priority: '0.8', changefreq: 'weekly' },
      { loc: `${baseUrl}/entrega`, priority: '0.7', changefreq: 'monthly' },
      { loc: `${baseUrl}/sobre`, priority: '0.6', changefreq: 'monthly' },
      { loc: `${baseUrl}/termos`, priority: '0.4', changefreq: 'monthly' },
      { loc: `${baseUrl}/privacidade`, priority: '0.4', changefreq: 'monthly' },
      { loc: `${baseUrl}/cookies`, priority: '0.4', changefreq: 'monthly' },
    ];

    const gameCollections = [
      ...TOP_GAMES.map((g) => g.id),
      'swunlimited',
    ].map((game) => ({
      loc: `${baseUrl}/colecoes/${game}`,
      priority: '0.7',
      changefreq: 'weekly',
    }));

    const [products, activeSellerIds, auctions] = await Promise.all([
      Product.find({ status: 'ativo', stock: { $gt: 0 } })
        .select('_id catalogRef price updatedAt createdAt')
        .sort({ updatedAt: -1 })
        .limit(2000)
        .lean(),
      Product.distinct('seller', { status: 'ativo', stock: { $gt: 0 } }),
      Auction.find({ status: { $in: ['active', 'scheduled'] } })
        .select('_id updatedAt createdAt')
        .sort({ endTime: 1 })
        .limit(200)
        .lean(),
    ]);

    const sellers = activeSellerIds.length
      ? await Seller.find({ _id: { $in: activeSellerIds } })
          .select('_id updatedAt createdAt')
          .sort({ updatedAt: -1 })
          .limit(500)
          .lean()
      : [];

    // Agrupa cartas com catalogRef em /produtos/ofertas/:catalogRef priorizando páginas de
    // maior valor de SEO (múltiplas ofertas e itens >= R$ 10) para proteger o crawl budget.
    const catalogRefMeta = new Map<string, { date: string; count: number; maxPrice: number }>();
    const standaloneProducts: typeof products = [];
    for (const prod of products) {
      const date = (prod.updatedAt || prod.createdAt || new Date()).toISOString().split('T')[0];
      const ref = typeof prod.catalogRef === 'string' ? prod.catalogRef.trim() : '';
      const price = Number(prod.price) || 0;
      if (ref) {
        const cur = catalogRefMeta.get(ref);
        if (!cur) {
          catalogRefMeta.set(ref, { date, count: 1, maxPrice: price });
        } else {
          cur.count += 1;
          if (price > cur.maxPrice) cur.maxPrice = price;
          if (date > cur.date) cur.date = date;
        }
      } else {
        standaloneProducts.push(prod);
      }
    }

    const sortedCatalogRefs = [...catalogRefMeta.entries()]
      .sort((a, b) => {
        const multiDiff = Number(b[1].count > 1) - Number(a[1].count > 1);
        if (multiDiff !== 0) return multiDiff;
        const valDiff = Number(b[1].maxPrice >= 10) - Number(a[1].maxPrice >= 10);
        if (valDiff !== 0) return valDiff;
        if (b[1].date !== a[1].date) return b[1].date.localeCompare(a[1].date);
        return b[1].maxPrice - a[1].maxPrice;
      })
      .slice(0, 400);

    const sortedStandalone = [...standaloneProducts]
      .sort((a, b) => {
        const valDiff = Number((Number(b.price) || 0) >= 10) - Number((Number(a.price) || 0) >= 10);
        if (valDiff !== 0) return valDiff;
        const da = (a.updatedAt || a.createdAt || new Date(0)).getTime();
        const db = (b.updatedAt || b.createdAt || new Date(0)).getTime();
        return db - da;
      })
      .slice(0, 200);

    const lines: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ];
    const pushUrl = (loc: string, lastmod: string, changefreq: string, priority: string) => {
      lines.push(
        '  <url>',
        `    <loc>${escapeHtml(loc)}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
      );
    };

    for (const p of staticPages) pushUrl(p.loc, now, p.changefreq, p.priority);
    for (const g of gameCollections) pushUrl(g.loc, now, g.changefreq, g.priority);

    for (const s of sellers) {
      const date = (s.updatedAt || s.createdAt || new Date()).toISOString().split('T')[0];
      pushUrl(`${baseUrl}/loja/${s._id}`, date, 'weekly', '0.7');
    }

    for (const a of auctions) {
      const date = (a.updatedAt || a.createdAt || new Date()).toISOString().split('T')[0];
      pushUrl(`${baseUrl}/leiloes/${a._id}`, date, 'daily', '0.8');
    }

    for (const [ref, meta] of sortedCatalogRefs) {
      pushUrl(`${baseUrl}/produtos/ofertas/${encodeURIComponent(ref)}`, meta.date, 'weekly', meta.count > 1 ? '0.8' : '0.7');
    }

    for (const prod of sortedStandalone) {
      const date = (prod.updatedAt || prod.createdAt || new Date()).toISOString().split('T')[0];
      pushUrl(`${baseUrl}/produtos/${prod._id}`, date, 'weekly', '0.7');
    }

    lines.push('</urlset>');
    const xml = lines.join('\n');
    sitemapCache = { xml, expiresAt: Date.now() + SITEMAP_CACHE_TTL_MS };

    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.send(xml);
  } catch (err) {
    console.error('[sitemap] Falha ao gerar sitemap dinâmico:', err);
    if (sitemapCache?.xml) {
      res.header('Content-Type', 'application/xml; charset=utf-8');
      res.header('Cache-Control', 'public, max-age=300');
      return res.send(sitemapCache.xml);
    }
    res.status(500).send('Erro ao gerar sitemap');
  }
});

// Verificação do Google Search Console: responde estritamente ao arquivo real do proprietário
app.get('/googlebbf20ab6fb0606b3.html', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send('google-site-verification: googlebbf20ab6fb0606b3.html\n');
});

// Rejeita com 404 qualquer outro arquivo google*.html para evitar testes de wildcard do Googlebot
app.get('/google*.html', (_req, res) => {
  res.status(404).send('Not found');
});

// Serve o frontend React SPA (em produção ou quando buildado em dist)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDist = path.resolve(__dirname, '../../frontend/dist');

const ALL_GAMES_MAP = new Map<string, string>([
  ...TOP_GAMES.map((g): [string, string] => [g.id, g.label]),
  ...EXTENDED_GAMES.map((g): [string, string] => [g.id, g.label]),
]);

const STATIC_ROUTES_SEO: Record<string, { title: string; desc: string; h1?: string }> = {
  '/': {
    title: 'Itacaré TCG | Marketplace de Cartas Pokémon e TCGs na Bahia',
    desc: 'Marketplace oficial de Trading Card Games em Itacaré e Costa do Cacau - Bahia. Compre e venda cartas avulsas, boosters e boxes de Pokémon, One Piece e Magic com segurança e envio para todo o Brasil.',
    h1: 'Itacaré TCG — Marketplace de Cartas Pokémon e Trading Card Games na Bahia',
  },
  '/produtos': {
    title: 'Catálogo de Cartas e Produtos Pokémon TCG | Itacaré TCG',
    desc: 'Encontre cartas avulsas, boosters, boxes e acessórios de Pokémon, One Piece, Magic e outros TCGs com os melhores preços no Itacaré TCG.',
    h1: 'Catálogo de Cartas e Produtos TCG',
  },
  '/lojas': {
    title: 'Lojas e Vendedores Verificados de TCG | Itacaré TCG',
    desc: 'Conheça todas as lojas e vendedores cadastrados no Itacaré TCG. Compre cartas avulsas e produtos lacrados com segurança e envio para todo o Brasil.',
    h1: 'Lojas e Vendedores do Itacaré TCG',
  },
  '/busca': {
    title: 'Busca de Cartas e Coleções TCG | Itacaré TCG',
    desc: 'Pesquise cartas avulsas, sets e produtos colecionáveis de Pokémon, One Piece e Magic no marketplace Itacaré TCG.',
    h1: 'Busca de Cartas e Coleções TCG',
  },
  '/busca/produtos': {
    title: 'Catálogo Global de Produtos Lacrados TCG | Itacaré TCG',
    desc: 'Explore boosters, boxes, decks e produtos lacrados de Pokémon, One Piece, Magic e outros TCGs disponíveis no Itacaré TCG.',
    h1: 'Catálogo Global de Produtos Lacrados',
  },
  '/leiloes': {
    title: 'Leilões de Cartas Raras Pokémon e TCG | Itacaré TCG',
    desc: 'Participe dos leilões de cartas raras, coleções e itens exclusivos de Pokémon e TCGs com lances em tempo real no Itacaré TCG.',
    h1: 'Leilões de Cartas Raras e TCG',
  },
  '/colecoes': {
    title: 'Coleções e Sets de Pokémon e Card Games | Itacaré TCG',
    desc: 'Navegue por todas as coleções e expansões de Pokémon TCG, One Piece, Magic, Lorcana e outros card games.',
    h1: 'Coleções e Expansões de Card Games',
  },
  '/vender': {
    title: 'Venda Cartas Pokémon e TCG no Itacaré TCG | Abra sua Loja',
    desc: 'Crie sua loja gratuita no Itacaré TCG e venda cartas avulsas, boosters e boxes de Pokémon, Magic e One Piece com recebimento direto via Mercado Pago e envio para todo o Brasil.',
    h1: 'Venda no Itacaré TCG — Abra sua Loja de Card Games',
  },
  '/entrega': {
    title: 'Prazos e Opções de Envio | Itacaré TCG',
    desc: 'Informações completas sobre prazos de entrega, frete e envio seguro para Itacaré, Bahia e todo o Brasil.',
    h1: 'Prazos e Opções de Entrega',
  },
  '/sobre': {
    title: 'Sobre o Itacaré TCG | Marketplace de Card Games na Bahia',
    desc: 'Conheça a história e a missão do Itacaré TCG, conectando jogadores e colecionadores de card games na Bahia e no Brasil.',
    h1: 'Sobre o Itacaré TCG',
  },
  '/termos': {
    title: 'Termos de Uso | Itacaré TCG',
    desc: 'Termos e condições gerais de uso da plataforma e marketplace Itacaré TCG.',
    h1: 'Termos de Uso',
  },
  '/privacidade': {
    title: 'Política de Privacidade | Itacaré TCG',
    desc: 'Saiba como seus dados pessoais são protegidos e tratados no Itacaré TCG conforme a LGPD.',
    h1: 'Política de Privacidade',
  },
  '/cookies': {
    title: 'Política de Cookies | Itacaré TCG',
    desc: 'Informações sobre o uso de cookies e tecnologias de rastreamento estritamente necessárias no Itacaré TCG.',
    h1: 'Política de Cookies',
  },
  '/roadmap': {
    title: 'Roadmap de Desenvolvimento | Itacaré TCG',
    desc: 'Acompanhe as próximas funcionalidades e novidades da plataforma Itacaré TCG.',
    h1: 'Roadmap do Itacaré TCG',
  },
};

const NOINDEX_PREFIXES = [
  '/admin',
  '/perfil',
  '/meu-perfil',
  '/carrinho',
  '/pedidos',
  '/pedido/',
  '/vender/painel',
  '/painel-vendedor',
  '/painel/',
  '/notificacoes',
  '/favoritos',
  '/entrar',
  '/cadastro',
  '/esqueci-senha',
  '/redefinir-senha',
];

function setMetaRobots(html: string, content: string): string {
  if (/<meta name="robots" content=".*?" \/>/.test(html)) {
    return html.replace(/<meta name="robots" content=".*?" \/>/, `<meta name="robots" content="${content}" />`);
  }
  return html.replace('</head>', `    <meta name="robots" content="${content}" />\n  </head>`);
}

function stripCanonical(html: string): string {
  return html.replace(/\s*<link rel="canonical" href=".*?" \/>/, '');
}

function applySeoMeta(
  html: string,
  opts: { title: string; desc: string; url?: string; image?: string; prerenderBody?: string },
): string {
  let out = html
    .replace(/<title>.*?<\/title>/, `<title>${escapeHtml(opts.title)}</title>`)
    .replace(/<meta name="title" content=".*?" \/>/, `<meta name="title" content="${escapeHtml(opts.title)}" />`)
    .replace(/<meta name="description" content=".*?" \/>/, `<meta name="description" content="${escapeHtml(opts.desc)}" />`)
    .replace(/<meta property="og:title" content=".*?" \/>/, `<meta property="og:title" content="${escapeHtml(opts.title)}" />`)
    .replace(/<meta property="og:description" content=".*?" \/>/, `<meta property="og:description" content="${escapeHtml(opts.desc)}" />`)
    .replace(/<meta name="twitter:title" content=".*?" \/>/, `<meta name="twitter:title" content="${escapeHtml(opts.title)}" />`)
    .replace(/<meta name="twitter:description" content=".*?" \/>/, `<meta name="twitter:description" content="${escapeHtml(opts.desc)}" />`);

  if (opts.url) {
    out = out
      .replace(/<link rel="canonical" href=".*?" \/>/, `<link rel="canonical" href="${escapeHtml(opts.url)}" />`)
      .replace(/<meta property="og:url" content=".*?" \/>/, `<meta property="og:url" content="${escapeHtml(opts.url)}" />`)
      .replace(/<meta name="twitter:url" content=".*?" \/>/, `<meta name="twitter:url" content="${escapeHtml(opts.url)}" />`);
  }
  if (opts.image) {
    out = out
      .replace(/<meta property="og:image" content=".*?" \/>/g, `<meta property="og:image" content="${escapeHtml(opts.image)}" />`)
      .replace(/<meta name="twitter:image" content=".*?" \/>/, `<meta name="twitter:image" content="${escapeHtml(opts.image)}" />`);
  }
  if (opts.prerenderBody) {
    out = out.replace(/<div id="root">[\s\S]*?<\/div>/, opts.prerenderBody.trim());
  }
  return out;
}

// Cache em memória do template index.html e do HTML SSR de produtos/ofertas/lojas (2 min)
// para evitar I/O de disco e picos 5xx no Render Free Tier durante rajadas do Googlebot.
const SSR_HTML_CACHE_TTL_MS = 120_000;
const SSR_HTML_CACHE_MAX = 250;
type SsrHtmlCacheEntry = { status: number; html?: string; redirect?: string; expiresAt: number };
const ssrHtmlCache = new Map<string, SsrHtmlCacheEntry>();
let cachedIndexHtml: string | null = null;

function getSsrCache(key: string): SsrHtmlCacheEntry | null {
  const hit = ssrHtmlCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    ssrHtmlCache.delete(key);
    return null;
  }
  return hit;
}

function setSsrCache(key: string, entry: Omit<SsrHtmlCacheEntry, 'expiresAt'>) {
  if (ssrHtmlCache.size >= SSR_HTML_CACHE_MAX) {
    const oldestKey = ssrHtmlCache.keys().next().value;
    if (oldestKey) ssrHtmlCache.delete(oldestKey);
  }
  ssrHtmlCache.set(key, { ...entry, expiresAt: Date.now() + SSR_HTML_CACHE_TTL_MS });
}

function sendNotFoundHtml(
  res: Response,
  html: string,
  title: string,
  message: string,
  statusCode: 404 | 410 = 404,
  cacheKey?: string,
) {
  let out = applySeoMeta(html, {
    title,
    desc: message,
    prerenderBody: `<div id="root"><article class="seo-prerender"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="https://itacaretcg.com.br/produtos">Explorar catálogo de cartas</a></p></article></div>`,
  });
  out = stripCanonical(setMetaRobots(out, 'noindex, follow'));
  if (cacheKey) setSsrCache(cacheKey, { status: statusCode, html: out });
  res.status(statusCode).setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Content-Type', 'text/html; charset=UTF-8');
  return res.send(out);
}

if (fs.existsSync(frontendDist)) {
  app.use(
    express.static(frontendDist, {
      index: false,
      maxAge: '1d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    // Chunk de uma build antiga não pode cair no index.html
    if (req.path.startsWith('/assets/')) return res.status(404).end();
    const indexPath = path.join(frontendDist, 'index.html');
    if (!fs.existsSync(indexPath)) return next();

    try {
      const rawCleanPath = req.path.replace(/\/+$/, '') || '/';
      const cleanPath = rawCleanPath.toLowerCase();

      // Unifica rota duplicada /vendedores -> /lojas via 301 permanente
      if (cleanPath === '/vendedores') {
        const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
        return res.redirect(301, `https://itacaretcg.com.br/lojas${qs}`);
      }

      // Redireciona slug legado /colecoes/starwars -> /colecoes/swunlimited (estava no sitemap antigo)
      if (cleanPath === '/colecoes/starwars') {
        return res.redirect(301, 'https://itacaretcg.com.br/colecoes/swunlimited');
      }

      if (!cachedIndexHtml) {
        let baseHtml = await fs.promises.readFile(indexPath, 'utf-8');
        // Se configurado no Render via GOOGLE_SITE_VERIFICATION, injeta na meta tag
        const googleVerification = process.env.GOOGLE_SITE_VERIFICATION;
        if (googleVerification) {
          baseHtml = baseHtml.replace(
            /<meta name="google-site-verification" content=".*?" \/>/,
            `<meta name="google-site-verification" content="${escapeHtml(googleVerification)}" />`,
          );
        }
        cachedIndexHtml = baseHtml;
      }
      let html = cachedIndexHtml;

      const ssrHit = getSsrCache(rawCleanPath);
      if (ssrHit) {
        if (ssrHit.redirect) return res.redirect(ssrHit.status, ssrHit.redirect);
        res.status(ssrHit.status).setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(ssrHit.html);
      }

      const isNoIndex = NOINDEX_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(p.endsWith('/') ? p : `${p}/`));

      // Bloqueia indexação de páginas de autenticação, conta, pedidos e painéis privados
      if (isNoIndex) {
        html = stripCanonical(setMetaRobots(html, 'noindex, nofollow'));
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Comparador de ofertas por carta/produto (/produtos/ofertas/:catalogRef) — DEVE vir antes de /produtos/:id
      if (cleanPath.startsWith('/produtos/ofertas/')) {
        const rawRef = rawCleanPath.slice('/produtos/ofertas/'.length).split('/')[0] || '';
        let catalogRef = rawRef;
        try {
          catalogRef = decodeURIComponent(rawRef);
        } catch {
          return sendNotFoundHtml(res, html, 'Ofertas não encontradas | Itacaré TCG', 'A referência de produto informada é inválida.');
        }
        if (!catalogRef) {
          return sendNotFoundHtml(res, html, 'Ofertas não encontradas | Itacaré TCG', 'Nenhuma referência de produto informada.');
        }

        const offers = await Product.find({ status: 'ativo', stock: { $gt: 0 }, catalogRef })
          .populate('seller', 'name ratingAvg ratingCount')
          .sort({ price: 1 })
          .limit(30)
          .lean();

        const canonicalUrl = `https://itacaretcg.com.br/produtos/ofertas/${encodeURIComponent(catalogRef)}`;
        if (offers.length > 0) {
          const first = offers[0];
          const minPrice = first.price.toFixed(2).replace('.', ',');
          const setPart = first.setName ? ` (${first.setName}${first.cardNumber ? ` ${first.cardNumber}` : ''})` : '';
          const pageTitle = `${first.name}${setPart} — Ofertas a partir de R$ ${minPrice} | Itacaré TCG`;
          const pageDesc = `Compare ${offers.length} oferta${offers.length > 1 ? 's' : ''} de ${first.name}${setPart} a partir de R$ ${minPrice} no Itacaré TCG. Envio seguro para todo o Brasil.`;
          const pageImg = first.imageUrl || 'https://itacaretcg.com.br/artes/og-banner.jpg';
          const offerLinks = offers
            .slice(0, 10)
            .map((o) => {
              const sName = (o.seller as { name?: string } | null)?.name || 'Vendedor';
              return `<li><a href="https://itacaretcg.com.br/produtos/${o._id}">${escapeHtml(o.name)} (${escapeHtml(o.condition || 'NM')}) — R$ ${o.price.toFixed(2).replace('.', ',')} por ${escapeHtml(sName)}</a></li>`;
            })
            .join('');
          const prerenderBody = `<div id="root"><article class="seo-prerender"><nav aria-label="breadcrumb"><a href="https://itacaretcg.com.br/">Início</a> &gt; <a href="https://itacaretcg.com.br/produtos">Produtos</a> &gt; <span>${escapeHtml(first.name)}</span></nav><h1>${escapeHtml(first.name)}${escapeHtml(setPart)}</h1><p>${escapeHtml(pageDesc)}</p>${first.imageUrl ? `<img src="${escapeHtml(first.imageUrl)}" alt="${escapeHtml(first.name)}" width="300" height="420" />` : ''}<ul>${offerLinks}</ul></article></div>`;
          const schemaOffers = buildOffersStructuredData(catalogRef, offers, 'https://itacaretcg.com.br');
          html = applySeoMeta(html, { title: pageTitle, desc: pageDesc, url: canonicalUrl, image: pageImg, prerenderBody });
          html = html.replace('</head>', `    <script type="application/ld+json" data-schema="product">${safeJsonLd(schemaOffers)}</script>\n  </head>`);
        } else {
          // Página válida de busca global sem estoque no momento: HTTP 200 mas noindex para evitar thin content
          const label = catalogRef.replace(/[:_-]+/g, ' ').trim();
          const pageTitle = `Ofertas de ${label} | Itacaré TCG`;
          const pageDesc = `Consulte ofertas e disponibilidade de ${label} no marketplace Itacaré TCG.`;
          html = applySeoMeta(html, {
            title: pageTitle,
            desc: pageDesc,
            url: canonicalUrl,
            prerenderBody: `<div id="root"><article class="seo-prerender"><h1>${escapeHtml(pageTitle)}</h1><p>${escapeHtml(pageDesc)}</p></article></div>`,
          });
          html = setMetaRobots(html, 'noindex, follow');
        }

        setSsrCache(rawCleanPath, { status: 200, html });
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Injeção dinâmica de SEO e pré-renderização semântica para Produtos (/produtos/:id)
      if (cleanPath.startsWith('/produtos/')) {
        const prodId = cleanPath.replace('/produtos/', '').split('/')[0]?.split('?')[0];
        if (!mongoose.isValidObjectId(prodId)) {
          return sendNotFoundHtml(res, html, 'Produto não encontrado | Itacaré TCG', 'Este anúncio não foi encontrado no Itacaré TCG.');
        }

        const prod = await Product.findById(prodId).populate('seller', 'name ratingAvg ratingCount').lean();
        if (!prod) {
          return sendNotFoundHtml(res, html, 'Produto não encontrado | Itacaré TCG', 'Este anúncio não está mais disponível no Itacaré TCG.', 410, rawCleanPath);
        }
        if (prod.status !== 'ativo') {
          const fallbackRef = typeof prod.catalogRef === 'string' ? prod.catalogRef.trim() : '';
          if (fallbackRef) {
            const redirectUrl = `https://itacaretcg.com.br/produtos/ofertas/${encodeURIComponent(fallbackRef)}`;
            setSsrCache(rawCleanPath, { status: 301, redirect: redirectUrl });
            return res.redirect(301, redirectUrl);
          }
          return sendNotFoundHtml(res, html, 'Produto não encontrado | Itacaré TCG', 'Este anúncio não está mais disponível no Itacaré TCG.', 410, rawCleanPath);
        }

        const seller = prod.seller as { _id?: unknown; name?: string; ratingAvg?: number; ratingCount?: number } | null;
        const sellerName = seller?.name || 'Itacaré TCG';
        const sellerIdStr = seller?._id ? String(seller._id) : '';
        const metaParts = [
          prod.cardNumber ? `#${prod.cardNumber}` : '',
          prod.setName ? `(${prod.setName})` : '',
          prod.condition ? `- ${prod.condition}` : '',
        ].filter(Boolean);
        const pageTitle = `${prod.name}${metaParts.length ? ` ${metaParts.join(' ')}` : ''} | Itacaré TCG`;
        const pageDesc = `Compre ${prod.name}${prod.setName ? ` (${prod.setName})` : ''} por R$ ${prod.price.toFixed(2).replace('.', ',')} no Itacaré TCG. Vendedor: ${sellerName}. Envio seguro para todo o Brasil.`;
        const pageImg = prod.imageUrl || 'https://itacaretcg.com.br/artes/og-banner.jpg';
        const prodCatalogRef = typeof prod.catalogRef === 'string' ? prod.catalogRef.trim() : '';
        // Quando o anúncio pertence a uma carta/produto do catálogo, consolida a canônica na página
        // agregada de ofertas (/produtos/ofertas/:catalogRef) — elimina duplicação 1-para-1 no Google.
        const canonicalUrl = prodCatalogRef
          ? `https://itacaretcg.com.br/produtos/ofertas/${encodeURIComponent(prodCatalogRef)}`
          : `https://itacaretcg.com.br/produtos/${prodId}`;

        const schemaProduct = buildProductStructuredData(prod, 'https://itacaretcg.com.br');
        const gameLabel = prod.game ? ALL_GAMES_MAP.get(prod.game) || prod.game : '';
        const prerenderBody = `
      <div id="root">
        <article class="seo-prerender">
          <nav aria-label="breadcrumb">
            <a href="https://itacaretcg.com.br/">Início</a> &gt; 
            <a href="https://itacaretcg.com.br/produtos">Produtos</a>${prod.game && ALL_GAMES_MAP.has(prod.game) ? ` &gt; <a href="https://itacaretcg.com.br/colecoes/${escapeHtml(prod.game)}">${escapeHtml(gameLabel)}</a>` : ''} &gt; 
            <span>${escapeHtml(prod.name)}</span>
          </nav>
          <h1>${escapeHtml(prod.name)}${prod.cardNumber ? ` ${escapeHtml(prod.cardNumber)}` : ''}</h1>
          <p><strong>Preço:</strong> R$ ${prod.price.toFixed(2).replace('.', ',')}</p>
          ${prod.setName ? `<p><strong>Coleção:</strong> ${escapeHtml(prod.setName)}${prod.cardNumber ? ` - ${escapeHtml(prod.cardNumber)}` : ''}</p>` : ''}
          ${prod.condition ? `<p><strong>Estado:</strong> ${escapeHtml(prod.condition)}</p>` : ''}
          ${gameLabel ? `<p><strong>Jogo:</strong> ${escapeHtml(gameLabel)}</p>` : ''}
          <p><strong>Vendedor:</strong> ${sellerIdStr ? `<a href="https://itacaretcg.com.br/loja/${escapeHtml(sellerIdStr)}">${escapeHtml(sellerName)}</a>` : escapeHtml(sellerName)}</p>
          ${prod.catalogRef ? `<p><a href="https://itacaretcg.com.br/produtos/ofertas/${encodeURIComponent(prod.catalogRef)}">Ver todas as ofertas desta carta</a></p>` : ''}
          ${prod.description ? `<p>${escapeHtml(prod.description)}</p>` : ''}
          ${prod.imageUrl ? `<img src="${escapeHtml(prod.imageUrl)}" alt="${escapeHtml(prod.name)}" width="300" height="420" />` : ''}
        </article>
      </div>`;

        html = applySeoMeta(html, { title: pageTitle, desc: pageDesc, url: canonicalUrl, image: pageImg, prerenderBody });
        html = html.replace('</head>', `    <script type="application/ld+json" data-schema="product">${safeJsonLd(schemaProduct)}</script>\n  </head>`);

        setSsrCache(rawCleanPath, { status: 200, html });
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Injeção dinâmica de SEO para Lojas (/loja/:id)
      if (cleanPath.startsWith('/loja/')) {
        const sellerId = cleanPath.replace('/loja/', '').split('/')[0]?.split('?')[0];
        if (!mongoose.isValidObjectId(sellerId)) {
          return sendNotFoundHtml(res, html, 'Loja não encontrada | Itacaré TCG', 'A loja informada não foi encontrada no Itacaré TCG.');
        }

        const s = await Seller.findById(sellerId).lean();
        if (!s) {
          return sendNotFoundHtml(res, html, 'Loja não encontrada | Itacaré TCG', 'A loja informada não foi encontrada no Itacaré TCG.');
        }

        const activeCount = await Product.countDocuments({ seller: s._id, status: 'ativo', stock: { $gt: 0 } });
        const pageTitle = `Loja ${s.name} | Itacaré TCG`;
        const pageDesc = s.bio || `Confira ${activeCount > 0 ? `${activeCount} ` : ''}cards e produtos da loja ${s.name} (${s.city || 'Brasil'}) no Itacaré TCG.`;
        const pageImg = s.logoUrl || 'https://itacaretcg.com.br/artes/og-banner.jpg';
        const canonicalUrl = `https://itacaretcg.com.br/loja/${sellerId}`;
        const prerenderBody = `<div id="root"><article class="seo-prerender"><nav aria-label="breadcrumb"><a href="https://itacaretcg.com.br/">Início</a> &gt; <a href="https://itacaretcg.com.br/lojas">Lojas</a> &gt; <span>${escapeHtml(s.name)}</span></nav><h1>Loja ${escapeHtml(s.name)}</h1><p>${escapeHtml(pageDesc)}</p>${s.city ? `<p><strong>Cidade:</strong> ${escapeHtml(s.city)}</p>` : ''}<p><strong>Anúncios ativos:</strong> ${activeCount}</p></article></div>`;

        html = applySeoMeta(html, { title: pageTitle, desc: pageDesc, url: canonicalUrl, image: pageImg, prerenderBody });

        const schemaStore = {
          '@context': 'https://schema.org',
          '@type': 'OnlineStore',
          name: s.name,
          url: canonicalUrl,
          image: pageImg,
          description: pageDesc,
          currenciesAccepted: 'BRL',
          paymentAccepted: 'Pix, Cartão de Crédito',
          priceRange: '$$',
          address: {
            '@type': 'PostalAddress',
            addressLocality: s.city || 'Itacaré',
            addressCountry: 'BR',
          },
        };
        html = html.replace('</head>', `    <script type="application/ld+json" data-schema="store">${safeJsonLd(schemaStore)}</script>\n  </head>`);

        setSsrCache(rawCleanPath, { status: 200, html });
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Injeção dinâmica de SEO para Leilões (/leiloes/:id)
      if (cleanPath.startsWith('/leiloes/')) {
        const auctionId = cleanPath.replace('/leiloes/', '').split('/')[0]?.split('?')[0];
        if (!mongoose.isValidObjectId(auctionId)) {
          return sendNotFoundHtml(res, html, 'Leilão não encontrado | Itacaré TCG', 'O leilão informado não foi encontrado.');
        }

        const auction = await Auction.findById(auctionId).lean();
        if (!auction || auction.status === 'draft' || auction.status === 'cancelled') {
          return sendNotFoundHtml(res, html, 'Leilão não encontrado | Itacaré TCG', 'Este leilão não está disponível.');
        }

        const priceStr = (auction.currentPrice || auction.startingPrice || 0).toFixed(2).replace('.', ',');
        const pageTitle = `Leilão: ${auction.title} | Itacaré TCG`;
        const pageDesc = auction.description || `Participe do leilão de ${auction.title}${auction.setName ? ` (${auction.setName})` : ''}. Lance atual: R$ ${priceStr} no Itacaré TCG.`;
        const pageImg = auction.photos?.[0] || 'https://itacaretcg.com.br/artes/og-banner.jpg';
        const canonicalUrl = `https://itacaretcg.com.br/leiloes/${auctionId}`;
        const prerenderBody = `<div id="root"><article class="seo-prerender"><nav aria-label="breadcrumb"><a href="https://itacaretcg.com.br/">Início</a> &gt; <a href="https://itacaretcg.com.br/leiloes">Leilões</a> &gt; <span>${escapeHtml(auction.title)}</span></nav><h1>${escapeHtml(auction.title)}</h1><p><strong>Lance atual:</strong> R$ ${priceStr}</p>${auction.setName ? `<p><strong>Coleção:</strong> ${escapeHtml(auction.setName)}</p>` : ''}<p>${escapeHtml(pageDesc)}</p></article></div>`;

        html = applySeoMeta(html, { title: pageTitle, desc: pageDesc, url: canonicalUrl, image: pageImg, prerenderBody });
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Injeção dinâmica de SEO para Coleções por jogo (/colecoes/:game)
      if (cleanPath.startsWith('/colecoes/')) {
        const gameSlug = cleanPath.replace('/colecoes/', '').split('/')[0]?.split('?')[0] || '';
        const gameLabel = ALL_GAMES_MAP.get(gameSlug);
        if (!gameLabel) {
          return sendNotFoundHtml(res, html, 'Coleção não encontrada | Itacaré TCG', 'O jogo informado não foi encontrado no catálogo do Itacaré TCG.');
        }

        const canonicalUrl = `https://itacaretcg.com.br/colecoes/${gameSlug}`;
        const pageTitle = `Coleções e Cartas de ${gameLabel} | Itacaré TCG`;
        const pageDesc = `Explore todas as coleções, expansões, cartas avulsas e produtos de ${gameLabel} disponíveis no marketplace Itacaré TCG.`;
        const prerenderBody = `<div id="root"><article class="seo-prerender"><nav aria-label="breadcrumb"><a href="https://itacaretcg.com.br/">Início</a> &gt; <a href="https://itacaretcg.com.br/colecoes">Coleções</a> &gt; <span>${escapeHtml(gameLabel)}</span></nav><h1>Coleções de ${escapeHtml(gameLabel)}</h1><p>${escapeHtml(pageDesc)}</p></article></div>`;

        html = applySeoMeta(html, { title: pageTitle, desc: pageDesc, url: canonicalUrl, prerenderBody });
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Detalhe de coleção/set (/busca/colecao/:setRef)
      if (cleanPath.startsWith('/busca/colecao/')) {
        const rawSetRef = rawCleanPath.slice('/busca/colecao/'.length).split('/')[0] || '';
        let setRef = rawSetRef;
        try {
          setRef = decodeURIComponent(rawSetRef);
        } catch {
          return sendNotFoundHtml(res, html, 'Coleção não encontrada | Itacaré TCG', 'A referência da coleção é inválida.');
        }
        const label = setRef.replace(/[:_-]+/g, ' ').trim();
        const canonicalUrl = `https://itacaretcg.com.br/busca/colecao/${encodeURIComponent(setRef)}`;
        const pageTitle = `Coleção ${label} | Itacaré TCG`;
        const pageDesc = `Veja a lista de cartas e ofertas da coleção ${label} no Itacaré TCG.`;
        const prerenderBody = `<div id="root"><article class="seo-prerender"><h1>Coleção ${escapeHtml(label)}</h1><p>${escapeHtml(pageDesc)}</p></article></div>`;

        html = applySeoMeta(html, { title: pageTitle, desc: pageDesc, url: canonicalUrl, prerenderBody });
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Injeção de metadados específicos para páginas institucionais e catálogo
      const staticMeta = STATIC_ROUTES_SEO[cleanPath];
      if (staticMeta) {
        const canonicalUrl = `https://itacaretcg.com.br${cleanPath === '/' ? '/' : cleanPath}`;
        const prerenderBody = `<div id="root"><article class="seo-prerender"><h1>${escapeHtml(staticMeta.h1 || staticMeta.title)}</h1><p>${escapeHtml(staticMeta.desc)}</p></article></div>`;
        html = applySeoMeta(html, { title: staticMeta.title, desc: staticMeta.desc, url: canonicalUrl, prerenderBody });

        // Páginas de busca interna com termo (?q=...) não devem ser indexadas pelo Google
        if (cleanPath === '/busca' && typeof req.query.q === 'string' && req.query.q.trim()) {
          html = setMetaRobots(html, 'noindex, follow');
        }

        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
        return res.send(html);
      }

      // Qualquer outra rota desconhecida retorna HTTP 404 real (evita Soft 404 no Google Search Console)
      return sendNotFoundHtml(res, html, 'Página não encontrada | Itacaré TCG', 'A página que você tentou acessar não existe no Itacaré TCG.');
    } catch (err) {
      console.error('[seo] Erro ao servir index.html dinâmico:', err);
      res.sendFile(indexPath);
    }
  });
}

app.all('/api/*', (_req, res) => {
  res.status(404).json({ message: 'Rota da API não encontrada' });
});

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  // Trava de integridade do modelo (ex.: carta avulsa perdendo a foto, ver models.ts): devolve a
  // mensagem pra quem editou em vez de "Erro interno", e continua logando pra gente ver.
  if (err instanceof mongoose.Error.ValidationError) {
    console.error(`[400] ${req.method} ${req.originalUrl}: validação do modelo barrou a gravação:`, err.message);
    return res.status(400).json({ message: Object.values(err.errors)[0]?.message ?? 'Dados inválidos' });
  }
  console.error(`[500] ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ message: 'Erro interno do servidor' });
});

// Rede de segurança do saldo de comissão: se ninguém marcar o pedido como entregue (comprador
// sumiu, admin esqueceu), o vendedor não fica preso pra sempre — libera sozinho depois de alguns
// dias (ver SAFETY_NET_DAYS em commission.ts). Roda no próprio processo (sem infra de cron nova):
// uma vez no boot e depois a cada 6h: suficiente pra um prazo medido em dias, não minutos.
// Junto dela roda a rede de segurança da ENTREGA: pedido "a caminho" que o comprador nunca
// confirmou vira "entregue" sozinho depois do mesmo prazo, contado da postagem (ver
// autoConfirmOverdueDeliveries).
function scheduleCommissionSafetyNet() {
  const run = () => {
    releaseOverdueOrders()
      .then(({ ordersChecked, groupsReleased }) => {
        if (groupsReleased > 0) console.log(`[commission] rede de segurança: ${groupsReleased} grupo(s) liberado(s) em ${ordersChecked} pedido(s) vencido(s).`);
      })
      .catch((err) => console.error('[commission] falha na rede de segurança:', err.message ?? err));
    autoConfirmOverdueDeliveries()
      .then(({ ordersConfirmed }) => {
        if (ordersConfirmed > 0) console.log(`[commission] rede de segurança: ${ordersConfirmed} pedido(s) marcado(s) como entregue sem confirmação do comprador.`);
      })
      .catch((err) => console.error('[commission] falha na rede de segurança de entrega:', err.message ?? err));
  };
  run();
  setInterval(run, 6 * 60 * 60 * 1000);
}

async function main() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('[db] MongoDB conectado');
  await seedIfEmpty();
  await backfillProductDefaults();
  scheduleCommissionSafetyNet();
  schedulePickupPaymentDeadline();
  startAuctionWorker();

  // Registro de metadados de deploy no boot da VPS (rastreabilidade sem flood; Deploy Sentinel centralizado)
  if (config.isProd || process.env.NODE_ENV === 'production') {
    try {
      let commit = process.env.GIT_COMMIT || '';
      if (!commit) {
        try {
          const { execSync } = await import('node:child_process');
          commit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
        } catch {}
      }
      const branch = process.env.GIT_BRANCH || 'main';
      if (mongoose.connection.readyState === 1) {
        const col = mongoose.connection.db?.collection('deploy_meta');
        if (col) {
          const now = Date.now();
          await col.updateOne(
            { _id: 'last_deploy' as any },
            { $set: { commit, branch, timestamp: now } },
            { upsert: true },
          );
        }
      }
    } catch (err) {
      console.warn('[boot] Falha ao registrar metadados de deploy:', err);
    }
  }

  app.listen(config.port, () => {
    console.log(`API Itacaré TCG rodando em http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Falha ao iniciar a API (verifique MONGODB_URI):', err.message ?? err);
  process.exit(1);
});
