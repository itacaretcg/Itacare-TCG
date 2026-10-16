import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import QRCode from 'qrcode';
import { authRouter, ensureAdmin, loadUser, requireAdmin, requireAuth } from './auth.js';
import { cloudinaryEnabled, uploadImage } from './cloudinary.js';
import { searchCards } from './cardSearch.js';
import { config } from './config.js';
import {
  CARD_TYPES,
  CATEGORIES,
  CONDITIONS,
  ORDER_STATUSES,
  PIX_KEY_TYPES,
  PRODUCT_STATUSES,
  RARITIES,
  deliveryOptions,
} from './data.js';
import { brl, mails } from './mail.js';
import { Order, Product, Seller, Settings, User } from './models.js';
import { notificationsRouter } from './notifications.js';
import { notify } from './notify.js';
import { paymentsRouter } from './payments.js';
import { buildPixPayload, isValidPixKey } from './pix.js';
import { backfillProductDefaults, seedIfEmpty } from './seed.js';

const app = express();
// Atrás de um proxy reverso (Render, nginx etc.), sem isso o Express vê o IP do proxy em vez do
// cliente, e o rate-limiter por IP de auth.ts passaria a tratar todo mundo como o mesmo IP.
if (config.isProd) app.set('trust proxy', 1);
app.use(cors({ origin: config.siteUrl, credentials: true }));
app.use(express.json());
app.use(loadUser);
app.use('/api/auth', authRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/payments', paymentsRouter);

// Encaminha erros de handlers async para o middleware de erro.
const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Devolve o produto com `seller` como {id, name} (o que o frontend espera).
const presentProduct = (doc: any) => {
  const { seller, ...rest } = doc.toJSON();
  const isPopulated = seller && typeof seller === 'object' && 'name' in seller;
  return {
    ...rest,
    seller: isPopulated ? seller.name : 'Vendedor',
    sellerId: isPopulated ? String(seller._id ?? seller.id) : String(seller),
    sellerIsOfficial: isPopulated ? Boolean(seller.isOfficial) : false,
  };
};

// Calcula o QR do Pix na hora da leitura em vez de guardar a imagem no banco: o texto
// "copia e cola" (pixPayload) é tudo que precisa ficar salvo, a imagem é derivada dele.
const presentOrder = async (doc: InstanceType<typeof Order>) => {
  const json = doc.toJSON() as ReturnType<typeof doc.toJSON> & { paymentGroups: { method: string; pixPayload?: string }[] };
  const paymentGroups = await Promise.all(
    json.paymentGroups.map(async (g) => {
      if (g.method !== 'pix_direto' || !g.pixPayload) return g;
      const pixQrDataUrl = await QRCode.toDataURL(g.pixPayload).catch(() => undefined);
      return { ...g, pixQrDataUrl };
    }),
  );
  return { ...json, paymentGroups };
};

const clampInt = (v: unknown, def: number, min: number, max: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 });
});

const SORTS: Record<string, Record<string, 1 | -1>> = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
};

app.get(
  '/api/products',
  wrap(async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const filter: Record<string, unknown> = { status: 'ativo' };
    if (q.category) filter.category = String(q.category);
    if (q.type) filter.type = String(q.type);
    if (q.condition) filter.condition = String(q.condition);
    if (q.rarity) filter.rarity = String(q.rarity);
    if (q.sellerId && mongoose.isValidObjectId(q.sellerId)) filter.seller = q.sellerId;
    if (q.q?.trim()) {
      const rx = new RegExp(escapeRegex(q.q.trim()), 'i');
      filter.$or = [{ name: rx }, { description: rx }, { setName: rx }];
    }
    const min = q.minPrice ? Number(q.minPrice) : undefined;
    const max = q.maxPrice ? Number(q.maxPrice) : undefined;
    if (Number.isFinite(min) || Number.isFinite(max)) {
      filter.price = {
        ...(Number.isFinite(min) ? { $gte: min } : {}),
        ...(Number.isFinite(max) ? { $lte: max } : {}),
      };
    }

    const page = clampInt(q.page, 1, 1, 10_000);
    const pageSize = clampInt(q.limit, 24, 1, 60);
    const sort = SORTS[q.sort ?? ''] ?? SORTS.newest!;

    const [items, total] = await Promise.all([
      Product.find(filter)
        .sort(sort)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate('seller', 'name isOfficial'),
      Product.countDocuments(filter),
    ]);

    res.json({
      items: items.map(presentProduct),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    });
  }),
);

app.get('/api/products/featured', wrap(async (_req, res) => {
  const docs = await Product.find({ status: 'ativo' }).sort({ createdAt: 1 }).limit(4).populate('seller', 'name isOfficial');
  res.json(docs.map(presentProduct));
}));

app.get('/api/products/latest', wrap(async (_req, res) => {
  const docs = await Product.find({ status: 'ativo' }).sort({ createdAt: -1 }).limit(3).populate('seller', 'name isOfficial');
  res.json(docs.map(presentProduct));
}));

app.get(
  '/api/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id).populate('seller', 'name isOfficial');
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    res.json(presentProduct(doc));
  }),
);

const DEFAULT_CONTACT_EMAIL = 'itacaretcg@gmail.com';

async function getSettings() {
  const existing = await Settings.findOne({ key: 'platform' });
  if (existing) return existing;
  return Settings.create({
    key: 'platform',
    deliveryOptions,
    contactEmail: DEFAULT_CONTACT_EMAIL,
    city: 'Itacaré, Bahia',
  });
}

function publicSettings(s: Awaited<ReturnType<typeof getSettings>>) {
  return {
    contactEmail: s.contactEmail,
    contactWhatsapp: s.contactWhatsapp,
    city: s.city,
    instagramUrl: s.instagramUrl,
    whatsappCommunityUrl: s.whatsappCommunityUrl,
  };
}

app.get(
  '/api/site',
  wrap(async (_req, res) => {
    res.json(publicSettings(await getSettings()));
  }),
);

app.get(
  '/api/delivery',
  wrap(async (_req, res) => {
    const settings = await getSettings();
    res.json(settings.deliveryOptions.map((d) => d.toJSON()));
  }),
);

app.get(
  '/api/stats',
  wrap(async (_req, res) => {
    const [products, sellers, orders] = await Promise.all([
      Product.countDocuments({ status: 'ativo' }),
      Seller.countDocuments(),
      Order.countDocuments(),
    ]);
    res.json({ products, sellers, orders });
  }),
);

app.get('/api/meta', (_req, res) => {
  res.json({ categories: CATEGORIES, types: CARD_TYPES, conditions: CONDITIONS, rarities: RARITIES });
});

// ---- Vendedores (loja vinculada à conta) ----
const sellerSchema = z.object({
  city: z.string().trim().min(2, 'Informe sua cidade').max(80),
  bio: z.string().trim().max(400).default(''),
  pixKey: z.string().trim().max(80).refine((v) => v === '' || isValidPixKey(v), 'Chave Pix inválida').default(''),
  pixKeyType: z.enum(PIX_KEY_TYPES).default('random'),
});

app.post(
  '/api/sellers',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = sellerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const user = req.currentUser!;
    if (await Seller.exists({ userId: user._id })) {
      return res.status(409).json({ message: 'Você já tem uma loja cadastrada' });
    }
    if (await Seller.exists({ email: user.email })) {
      return res.status(409).json({ message: 'Já existe uma loja com este e-mail' });
    }
    const seller = await Seller.create({ name: user.name, email: user.email, city: parsed.data.city, bio: parsed.data.bio, userId: user._id });
    void mails.sellerWelcome(seller.name, seller.email);
    void notify(user._id, { icon: '🏪', title: 'Sua loja está no ar!', body: 'Agora você já pode anunciar seus cards.', link: '/vender/painel' });
    res.status(201).json(seller);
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
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const seller = await Seller.findOne({ userId: req.currentUser!._id });
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    if (parsed.data.city !== undefined) seller.city = parsed.data.city;
    if (parsed.data.bio !== undefined) seller.bio = parsed.data.bio;
    if (parsed.data.pixKey !== undefined) seller.pixKey = parsed.data.pixKey;
    if (parsed.data.pixKeyType !== undefined) seller.pixKeyType = parsed.data.pixKeyType;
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
    const parsed = z.object({ logoUrl: z.string().trim().max(500) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(404).json({ message: 'Você ainda não tem uma loja' });
    seller.logoUrl = parsed.data.logoUrl;
    await seller.save();
    res.json(seller);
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
    res.json({ ...seller.toJSON(), products: products.map(presentProduct), totalSold });
  }),
);

// ---- Produtos do vendedor logado ----
const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(''),
  price: z.number().positive().max(1_000_000),
  category: z.enum(CATEGORIES),
  type: z.enum(CARD_TYPES),
  condition: z.enum(CONDITIONS).default('NM'),
  rarity: z.enum(RARITIES).default('common'),
  setName: z.string().trim().max(80).default(''),
  cardNumber: z.string().trim().max(20).default(''),
  stock: z.number().int().min(1).max(9999).default(1),
  imageUrl: z.string().max(500).default(''),
  imageZoomUrl: z.string().max(500).default(''),
});

app.get(
  '/api/cards/search',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = z.string().trim().min(1).max(80).safeParse(req.query.q);
    if (!parsed.success) return res.json([]);
    res.json(await searchCards(parsed.data));
  }),
);

const ownSeller = async (req: Request) => Seller.findOne({ userId: req.currentUser!._id });

// Novos anúncios entram como "pendente" até o admin aprovar.
app.post(
  '/api/products',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const seller = await ownSeller(req);
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes de anunciar' });
    const product = await Product.create({ ...parsed.data, seller: seller._id, status: 'pendente' });
    void mails.productPending(
      { name: product.name, price: product.price, category: product.category, condition: product.condition, rarity: product.rarity, setName: product.setName },
      seller.name,
    );
    void User.find({ role: 'admin' }, '_id').then((admins) => {
      for (const admin of admins) {
        void notify(admin._id, { icon: '📋', title: 'Novo anúncio para revisar', body: `${product.name} está aguardando aprovação.`, link: '/admin' });
      }
    });
    res.status(201).json(presentProduct(await product.populate('seller', 'name')));
  }),
);

app.get(
  '/api/products/mine/list',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await ownSeller(req);
    if (!seller) return res.json([]);
    const docs = await Product.find({ seller: seller._id }).sort({ createdAt: -1 }).populate('seller', 'name');
    res.json(docs.map(presentProduct));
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
    Object.assign(product, parsed.data);
    await product.save();
    res.json(presentProduct(await product.populate('seller', 'name')));
  }),
);

// "Excluir" apenas desativa o anúncio: pedidos antigos continuam referenciando o produto.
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
    product.status = 'inativo';
    await product.save();
    res.json({ ok: true });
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
    res.json(items);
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

// ---- Pedidos (checkout com pagamento combinado na entrega/Pix) ----
const checkoutSchema = z.object({
  items: z
    .array(z.object({ productId: z.string().refine((v) => mongoose.isValidObjectId(v)), qty: z.number().int().min(1).max(99) }))
    .min(1, 'Carrinho vazio'),
  deliveryId: z.enum(['itacare', 'costa']),
  notes: z.string().trim().max(300).default(''),
});

app.post(
  '/api/orders',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const delivery = (await getSettings()).deliveryOptions.find((d) => d.id === parsed.data.deliveryId);
    if (!delivery) return res.status(400).json({ message: 'Opção de entrega inválida' });

    // Uma linha por produto (o cliente pode ter mandado duplicatas por engano).
    const merged = new Map<string, number>();
    for (const it of parsed.data.items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.qty);

    const decremented: { id: string; qty: number }[] = [];
    const resolvedItems: {
      product: string; name: string; price: number; qty: number; seller: string; sellerName: string;
      sellerEmail: string; sellerUserId?: string; sellerCity: string; sellerIsOfficial: boolean; sellerPixKey: string;
    }[] = [];

    for (const [productId, qty] of merged) {
      const updated = await Product.findOneAndUpdate(
        { _id: productId, status: 'ativo', stock: { $gte: qty } },
        { $inc: { stock: -qty, soldCount: qty } },
        { new: true },
      ).populate('seller', 'name email userId city isOfficial pixKey');
      if (!updated) {
        // Desfaz o que já foi debitado antes de falhar, para não perder estoque de graça.
        await Promise.all(decremented.map((d) => Product.updateOne({ _id: d.id }, { $inc: { stock: d.qty, soldCount: -d.qty } })));
        const failed = await Product.findById(productId);
        return res.status(409).json({ message: `Estoque insuficiente para "${failed?.name ?? 'um dos itens'}"` });
      }
      decremented.push({ id: String(updated._id), qty });
      const seller = updated.seller as unknown as { _id: unknown; name: string; email: string; userId?: string; city: string; isOfficial: boolean; pixKey: string };
      // Preço vem sempre do servidor: o corpo da requisição nunca define o valor cobrado.
      resolvedItems.push({
        product: String(updated._id),
        name: updated.name,
        price: updated.price,
        qty,
        seller: String(seller._id),
        sellerName: seller.name,
        sellerEmail: seller.email,
        sellerUserId: seller.userId ? String(seller.userId) : undefined,
        sellerCity: seller.city,
        sellerIsOfficial: seller.isOfficial,
        sellerPixKey: seller.pixKey,
      });
    }

    const subtotal = resolvedItems.reduce((n, i) => n + i.price * i.qty, 0);
    const deliveryFee = delivery.freeAbove != null && subtotal >= delivery.freeAbove ? 0 : delivery.fee;
    const total = subtotal + deliveryFee;

    // Um grupo de pagamento por vendedor: o dinheiro de cada um vai pra um lugar diferente
    // (Mercado Pago da plataforma, ou Pix direto do próprio vendedor), então cada grupo carrega
    // sua fatia proporcional do frete e, se for o caso, já sai com o BR Code Pix pronto.
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const bySeller = new Map<string, { name: string; email: string; userId?: string; city: string; isOfficial: boolean; pixKey: string; items: typeof resolvedItems }>();
    for (const i of resolvedItems) {
      const entry = bySeller.get(i.seller) ?? { name: i.sellerName, email: i.sellerEmail, userId: i.sellerUserId, city: i.sellerCity, isOfficial: i.sellerIsOfficial, pixKey: i.sellerPixKey, items: [] };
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
    const paymentGroups = groupsRaw.map((g, idx) => {
      const deliveryShare = shares[idx]!;
      const amount = round2(g.groupSubtotal + deliveryShare);
      const base = { seller: g.sellerId, sellerName: g.info.name, subtotal: g.groupSubtotal, deliveryShare, amount };
      if (g.info.isOfficial) return { ...base, method: 'mercadopago' as const };
      const pixPayload = g.info.pixKey
        ? buildPixPayload({ pixKey: g.info.pixKey, merchantName: g.info.name, merchantCity: g.info.city, amount })
        : '';
      return { ...base, method: 'pix_direto' as const, pixKey: g.info.pixKey, pixPayload };
    });

    const order = await Order.create({
      buyer: req.currentUser!._id,
      items: resolvedItems.map(({ sellerEmail, sellerUserId, sellerCity, sellerIsOfficial, sellerPixKey, ...i }) => i),
      deliveryId: delivery.id,
      deliveryRegion: delivery.region,
      deliveryFee,
      subtotal,
      total,
      notes: parsed.data.notes,
      paymentGroups,
    });

    void mails.orderConfirmation(req.currentUser!.email, req.currentUser!.name, {
      id: String(order._id),
      total,
      subtotal,
      deliveryFee,
      deliveryRegion: delivery.region,
      deliveryTime: delivery.time,
      notes: parsed.data.notes,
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
    res.json(orders.map((o) => o.toJSON()));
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
  const docs = await Product.find().sort({ createdAt: -1 }).populate('seller', 'name');
  res.json(docs.map(presentProduct));
}));

app.get(
  '/api/admin/sellers',
  wrap(async (_req, res) => {
    const [sellers, counts] = await Promise.all([
      Seller.find().sort({ createdAt: -1 }),
      Product.aggregate<{ _id: unknown; n: number }>([{ $group: { _id: '$seller', n: { $sum: 1 } } }]),
    ]);
    const byId = new Map(counts.map((c) => [String(c._id), c.n]));
    res.json(sellers.map((s) => ({ ...s.toJSON(), products: byId.get(String(s._id)) ?? 0 })));
  }),
);

app.patch(
  '/api/admin/sellers/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const isOfficial = z.boolean().safeParse(req.body?.isOfficial);
    if (!isOfficial.success) return res.status(400).json({ message: 'Dados inválidos' });
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Vendedor não encontrado' });
    // Só pode existir um vendedor oficial por vez — desliga qualquer outro antes de ligar este.
    if (isOfficial.data) await Seller.updateMany({ _id: { $ne: id }, isOfficial: true }, { isOfficial: false });
    seller.isOfficial = isOfficial.data;
    await seller.save();
    res.json(seller.toJSON());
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
  seller: z.string().refine((v) => mongoose.isValidObjectId(v), 'Vendedor inválido'),
  status: z.enum(PRODUCT_STATUSES).default('ativo'),
});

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
    const orders = await Order.find().sort({ createdAt: -1 }).limit(500).populate('buyer', 'name email');
    res.json(orders.map((o) => o.toJSON()));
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
      lines.push({ product: p._id, name: p.name, price: it.price ?? p.price, qty: it.qty, seller: seller._id, sellerName: seller.name });
    }

    // Mesma baixa atômica do checkout: se faltar estoque em alguma linha, desfaz as anteriores.
    const decremented: { id: unknown; qty: number }[] = [];
    const rollback = () =>
      Promise.all(decremented.map((d) => Product.updateOne({ _id: d.id }, { $inc: { stock: d.qty, soldCount: -d.qty } })));
    for (const line of lines) {
      const r = await Product.updateOne({ _id: line.product, stock: { $gte: line.qty } }, { $inc: { stock: -line.qty, soldCount: line.qty } });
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
    order.status = status.data;
    await order.save();
    res.json(order.toJSON());
  }),
);

app.delete(
  '/api/admin/orders/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Pedido não encontrado' });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    // Pedidos online têm histórico com o cliente e pagamento: só venda manual pode ser apagada.
    if (order.channel !== 'manual') return res.status(400).json({ message: 'Só vendas manuais podem ser excluídas' });
    await Promise.all(
      order.items.map((it) => Product.updateOne({ _id: it.product }, { $inc: { stock: it.qty, soldCount: -it.qty } })),
    );
    await order.deleteOne();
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
});

const settingsInput = z.object({
  deliveryOptions: z.array(deliveryOptionInput).min(1).max(20),
  contactEmail: z.string().trim().email('E-mail inválido').or(z.literal('')),
  contactWhatsapp: z.string().trim().max(30),
  city: z.string().trim().max(80),
  instagramUrl: z.string().trim().max(200),
  whatsappCommunityUrl: z.string().trim().max(200),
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
    const settings = await getSettings();
    settings.set({
      ...parsed.data,
      deliveryOptions: parsed.data.deliveryOptions.map((d) => ({ ...d, freeAbove: d.freeAbove ?? undefined })),
    });
    await settings.save();
    res.json(settings.toJSON());
  }),
);

app.post(
  '/api/admin/products',
  wrap(async (req, res) => {
    const parsed = adminProductSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    const seller = await Seller.findById(parsed.data.seller);
    if (!seller) return res.status(400).json({ message: 'Vendedor não encontrado' });
    const product = await Product.create({ ...parsed.data, seller: seller._id });
    res.status(201).json(presentProduct(await product.populate('seller', 'name')));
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
    const { seller: sellerId, ...fields } = parsed.data;
    if (sellerId && sellerId !== String(doc.seller)) {
      const newSeller = await Seller.findById(sellerId);
      if (!newSeller) return res.status(400).json({ message: 'Vendedor não encontrado' });
      doc.seller = newSeller._id;
    }
    const previousStatus = doc.status;
    Object.assign(doc, fields);
    await doc.save();
    await doc.populate('seller', 'name email userId');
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

// Produto com pedidos não pode sumir (os pedidos guardam nome e preço): nesse caso só arquiva.
app.delete(
  '/api/admin/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id);
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    const hasOrders = await Order.exists({ 'items.product': doc._id });
    if (hasOrders) {
      doc.status = 'inativo';
      await doc.save();
      return res.json({ archived: true });
    }
    await doc.deleteOne();
    res.json({ deleted: true });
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

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ message: 'Erro interno do servidor' });
});

async function main() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('[db] MongoDB conectado');
  await seedIfEmpty();
  await backfillProductDefaults();
  await ensureAdmin();
  app.listen(config.port, () => {
    console.log(`API Itacaré TCG rodando em http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Falha ao iniciar a API (verifique MONGODB_URI):', err.message ?? err);
  process.exit(1);
});
