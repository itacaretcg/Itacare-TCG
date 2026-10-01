import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { authRouter, ensureAdmin, loadUser, requireAdmin, requireAuth } from './auth.js';
import { cloudinaryEnabled, uploadImage } from './cloudinary.js';
import { config } from './config.js';
import {
  CARD_TYPES,
  CATEGORIES,
  CONDITIONS,
  ORDER_STATUSES,
  PRODUCT_STATUSES,
  RARITIES,
  deliveryOptions,
  monthlySales,
} from './data.js';
import { brl, mails } from './mail.js';
import { Order, Product, Seller, User } from './models.js';
import { notificationsRouter } from './notifications.js';
import { notify } from './notify.js';
import { backfillProductDefaults, seedIfEmpty } from './seed.js';

const app = express();
app.use(cors({ origin: config.siteUrl, credentials: true }));
app.use(express.json());
app.use(loadUser);
app.use('/api/auth', authRouter);
app.use('/api/notifications', notificationsRouter);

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
  return { ...rest, seller: isPopulated ? seller.name : 'Vendedor', sellerId: isPopulated ? String(seller._id ?? seller.id) : String(seller) };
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
        .populate('seller', 'name'),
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
  const docs = await Product.find({ status: 'ativo' }).sort({ createdAt: 1 }).limit(4).populate('seller', 'name');
  res.json(docs.map(presentProduct));
}));

app.get('/api/products/latest', wrap(async (_req, res) => {
  const docs = await Product.find({ status: 'ativo' }).sort({ createdAt: -1 }).limit(3).populate('seller', 'name');
  res.json(docs.map(presentProduct));
}));

app.get(
  '/api/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id).populate('seller', 'name');
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    res.json(presentProduct(doc));
  }),
);

app.get('/api/delivery', (_req, res) => {
  res.json(deliveryOptions);
});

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

// Vitrine pública de um vendedor.
app.get(
  '/api/sellers/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const seller = await Seller.findById(id);
    if (!seller) return res.status(404).json({ message: 'Vendedor não encontrado' });
    const products = await Product.find({ seller: seller._id, status: 'ativo' }).sort({ createdAt: -1 }).populate('seller', 'name');
    res.json({ ...seller.toJSON(), products: products.map(presentProduct) });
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
  stock: z.number().int().min(1).max(9999).default(1),
});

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
      populate: { path: 'seller', select: 'name' },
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
    const delivery = deliveryOptions.find((d) => d.id === parsed.data.deliveryId);
    if (!delivery) return res.status(400).json({ message: 'Opção de entrega inválida' });

    // Uma linha por produto (o cliente pode ter mandado duplicatas por engano).
    const merged = new Map<string, number>();
    for (const it of parsed.data.items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.qty);

    const decremented: { id: string; qty: number }[] = [];
    const resolvedItems: { product: string; name: string; price: number; qty: number; seller: string; sellerName: string; sellerEmail: string; sellerUserId?: string }[] = [];

    for (const [productId, qty] of merged) {
      const updated = await Product.findOneAndUpdate(
        { _id: productId, status: 'ativo', stock: { $gte: qty } },
        { $inc: { stock: -qty, soldCount: qty } },
        { new: true },
      ).populate('seller', 'name email userId');
      if (!updated) {
        // Desfaz o que já foi debitado antes de falhar, para não perder estoque de graça.
        await Promise.all(decremented.map((d) => Product.updateOne({ _id: d.id }, { $inc: { stock: d.qty, soldCount: -d.qty } })));
        const failed = await Product.findById(productId);
        return res.status(409).json({ message: `Estoque insuficiente para "${failed?.name ?? 'um dos itens'}"` });
      }
      decremented.push({ id: String(updated._id), qty });
      const seller = updated.seller as unknown as { _id: unknown; name: string; email: string; userId?: string };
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
      });
    }

    const subtotal = resolvedItems.reduce((n, i) => n + i.price * i.qty, 0);
    const deliveryFee = subtotal >= delivery.freeAbove ? 0 : delivery.fee;
    const total = subtotal + deliveryFee;

    const order = await Order.create({
      buyer: req.currentUser!._id,
      items: resolvedItems.map(({ sellerEmail, sellerUserId, ...i }) => i),
      deliveryId: delivery.id,
      deliveryRegion: delivery.region,
      deliveryFee,
      subtotal,
      total,
      notes: parsed.data.notes,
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
    const bySeller = new Map<string, { name: string; email: string; userId?: string; items: typeof resolvedItems }>();
    for (const i of resolvedItems) {
      const entry = bySeller.get(i.seller) ?? { name: i.sellerName, email: i.sellerEmail, userId: i.sellerUserId, items: [] };
      entry.items.push(i);
      bySeller.set(i.seller, entry);
    }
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
    res.json(order.toJSON());
  }),
);

// ---- Admin (somente usuários com role "admin") ----
app.use('/api/admin', requireAdmin);

app.get(
  '/api/admin/stats',
  wrap(async (_req, res) => {
    const [newUsers, ordersCount, revenueAgg, pendingProducts] = await Promise.all([
      User.countDocuments(),
      Order.countDocuments(),
      Order.aggregate<{ _id: null; total: number }>([{ $group: { _id: null, total: { $sum: '$total' } } }]),
      Product.countDocuments({ status: 'pendente' }),
    ]);
    res.json({
      monthlySales: Math.round(revenueAgg[0]?.total ?? 0),
      newUsers,
      deliveries: ordersCount,
      pendingProducts,
      salesSeries: monthlySales,
      usersSeries: [8, 12, 9, 22, 14, 25],
      deliveriesSeries: [12, 18, 15, 30, 22, 36],
    });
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

app.get(
  '/api/admin/orders',
  wrap(async (_req, res) => {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(200).populate('buyer', 'name email');
    res.json(orders.map((o) => o.toJSON()));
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

app.patch(
  '/api/admin/products/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    const status = z.enum(PRODUCT_STATUSES).safeParse(req.body?.status);
    if (!status.success) return res.status(400).json({ message: 'Status inválido' });
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Produto não encontrado' });
    const doc = await Product.findById(id).populate('seller', 'name email userId');
    if (!doc) return res.status(404).json({ message: 'Produto não encontrado' });
    const changed = doc.status !== status.data;
    doc.status = status.data;
    await doc.save();
    const seller = doc.seller as unknown as { name: string; email: string; userId?: string };
    if (changed) {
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
