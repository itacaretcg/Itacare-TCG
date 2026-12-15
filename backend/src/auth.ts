import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { AccountGuardError, validateRegistrationEmail, validateRegistrationPhone } from './accountGuard.js';
import { recordRegistration } from './securitySentinel.js';
import { config } from './config.js';
import { isValidCnpj, isValidCpf, onlyDigits } from './cpf.js';
import { mails } from './mail.js';
import { User, Seller, Product, type UserDoc } from './models.js';
import { notify } from './notify.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      currentUser?: UserDoc;
    }
  }
}

const COOKIE = 'itacare_session';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_MS = 30 * 60 * 1000;

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function verifyPassword(password: string, stored: string) {
  const [saltHex, keyHex] = stored.split(':');
  if (!saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// Hash descartável: login de e-mail inexistente gasta o mesmo tempo que um real.
const DUMMY_HASH = await hashPassword('dummy-password-for-timing');

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

const readCookie = (req: Request, name: string) => {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
};

// `ver` amarra o cookie à geração atual da senha: trocar a senha (ou pedir redefinição)
// incrementa tokenVersion no banco, e qualquer cookie antigo passa a falhar aqui.
const startSession = (res: Response, user: UserDoc) => {
  const token = jwt.sign({ sub: String(user._id), ver: user.tokenVersion }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: SESSION_MS,
    path: '/',
  });
};

/** Carrega o usuário da sessão (se houver) em req.currentUser. Sempre segue adiante. */
export const loadUser: RequestHandler = async (req, _res, next) => {
  try {
    const token = readCookie(req, COOKIE);
    if (token) {
      const payload = jwt.verify(token, config.jwtSecret) as { sub: string; ver?: number };
      const user = await User.findById(payload.sub);
      if (user && user.active && (payload.ver ?? 0) === user.tokenVersion) req.currentUser = user;
    }
  } catch {
    /* token inválido/expirado: segue como visitante */
  }
  next();
};

export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.currentUser) return res.status(401).json({ message: 'Faça login para continuar' });
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!req.currentUser) return res.status(401).json({ message: 'Faça login para continuar' });
  if (req.currentUser.role !== 'admin') return res.status(403).json({ message: 'Acesso restrito a administradores' });
  next();
};

export async function getAuctioneerQualification(userId: unknown, role?: string) {
  if (role === 'admin') {
    return { isAuctioneer: true, isSeller: true, sellerProductCount: 25, sellerId: null, sellerName: 'Itacaré TCG Oficial' };
  }
  const seller: any = await Seller.findOne({ userId: userId as any });
  if (!seller) {
    return { isAuctioneer: false, isSeller: false, sellerProductCount: 0, sellerId: null, sellerName: '' };
  }
  const count = await Product.countDocuments({ seller: seller._id, status: 'ativo' });
  return {
    isAuctioneer: count >= 25,
    isSeller: true,
    sellerProductCount: count,
    sellerId: seller._id,
    sellerName: seller.name,
  };
}

export async function presentUser(user: UserDoc | null) {
  if (!user) return null;
  const qual = await getAuctioneerQualification(user._id, user.role);
  const json = user.toJSON();
  return {
    ...json,
    isAuctioneer: qual.isAuctioneer,
    isSeller: qual.isSeller,
    sellerProductCount: qual.sellerProductCount,
  };
}

export const requireAuctioneer: RequestHandler = async (req, res, next) => {
  if (!req.currentUser) return res.status(401).json({ message: 'Faça login para continuar' });
  if (req.currentUser.role === 'admin') return next();

  const seller: any = await Seller.findOne({ userId: req.currentUser._id as any });
  if (!seller) {
    return res.status(403).json({ message: 'Apenas lojistas com loja ativa podem gerenciar leilões.' });
  }
  const activeCount = await Product.countDocuments({ seller: seller._id, status: 'ativo' });
  if (activeCount < 25) {
    return res.status(403).json({
      message: `Para se tornar um Leiloeiro Oficial, você precisa ter no mínimo 25 produtos ativos cadastrados na sua loja (atualmente você possui ${activeCount}/25).`,
      sellerProductCount: activeCount,
      minRequired: 25,
    });
  }
  (req as any).seller = seller;
  next();
};

/** Limite simples em memória por IP (suficiente para uma instância só). */
// Teto por instância de limiter — rotas públicas (busca, sem login) recebem IP de qualquer
// visitante, então o Map de hits cresceria sem limite com IPs que passaram só uma vez.
const MAX_LIMITER_ENTRIES = 5000;

export const limiter = (max: number, windowMs: number, message = 'Muitas tentativas. Aguarde alguns minutos.'): RequestHandler => {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      if (hits.size >= MAX_LIMITER_ENTRIES) hits.delete(hits.keys().next().value!);
      hits.set(key, { n: 1, reset: now + windowMs });
      return next();
    }
    if (++entry.n > max) {
      return res.status(429).json({ message });
    }
    next();
  };
};

export const searchLimiter = limiter(40, 60 * 1000, 'Muitas buscas consecutivas. Aguarde um momento.');
export const productLimiter = limiter(240, 60 * 1000, 'Muitas requisições ao catálogo. Aguarde um momento.');
export const quoteLimiter = limiter(25, 60 * 1000, 'Muitas cotações de frete. Aguarde um momento.');
export const orderLimiter = limiter(15, 15 * 60 * 1000, 'Muitos pedidos iniciados em sequência. Aguarde alguns minutos.');
export const bulkCreateLimiter = limiter(10, 10 * 60 * 1000, 'Muitos cadastros em lote em sequência. Aguarde alguns minutos.');
export const uploadLimiter = limiter(30, 10 * 60 * 1000, 'Muitos envios de imagem em sequência. Aguarde alguns minutos.');


const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome'),
  email: z.string().trim().email('E-mail inválido'),
  password: z.string().min(8, 'A senha precisa ter ao menos 8 caracteres').max(72, 'Senha muito longa'),
});
const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(72) });
const addressSchema = z.object({
  street: z.string().trim().max(120).default(''),
  number: z.string().trim().max(20).default(''),
  complement: z.string().trim().max(60).default(''),
  neighborhood: z.string().trim().max(80).default(''),
  state: z.string().trim().max(2).default(''),
  zip: z.string().trim().max(9).default(''),
});
const profileSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe seu nome'),
    nickname: z.string().trim().max(40).default(''),
    city: z.string().trim().max(80).default(''),
    phone: z.string().trim().max(20).default(''),
    birthDate: z.string().trim().default(''),
    bio: z.string().trim().max(300).default(''),
    accountType: z.enum(['fisica', 'juridica']).default('fisica'),
    cpf: z.string().trim().default('').refine((v) => v === '' || isValidCpf(v), 'CPF inválido'),
    cnpj: z.string().trim().default('').refine((v) => v === '' || isValidCnpj(v), 'CNPJ inválido'),
    companyName: z.string().trim().max(120).default(''),
    address: addressSchema.default({ street: '', number: '', complement: '', neighborhood: '', state: '', zip: '' }),
  })
  .refine((v) => v.accountType !== 'juridica' || v.cnpj !== '', { message: 'Informe o CNPJ', path: ['cnpj'] });
const avatarSchema = z.object({ avatarUrl: z.string().trim().url('URL de imagem inválida').max(500) });
const deleteAccountSchema = z.object({ password: z.string().min(1, 'Informe sua senha') });
const passwordSchema = z.object({
  current: z.string().min(1, 'Informe a senha atual'),
  next: z.string().min(8, 'A nova senha precisa ter ao menos 8 caracteres').max(72, 'Senha muito longa'),
});
const forgotSchema = z.object({ email: z.string().trim().email() });
const resetSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(8, 'A senha precisa ter ao menos 8 caracteres').max(72, 'Senha muito longa'),
});

const firstError = (err: z.ZodError) => err.issues[0]?.message ?? 'Dados inválidos';

export const authRouter = Router();
const authLimit = limiter(10, 15 * 60 * 1000);
// Mais restrito: evita que alguém use "esqueci a senha" para spamar a caixa de outra pessoa.
const resetLimit = limiter(6, 15 * 60 * 1000);

authRouter.post(
  '/register',
  authLimit,
  wrap(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: firstError(parsed.error) });
    const email = parsed.data.email.toLowerCase();
    try {
      await validateRegistrationEmail(email);
    } catch (err: any) {
      if (err instanceof AccountGuardError) {
        recordRegistration({
          email,
          phone: '',
          ip: req.ip ?? 'unknown',
          blockedReason: err.message,
        });
        return res.status(err.status).json({ message: err.message });
      }
      throw err;
    }
    if (await User.exists({ email })) return res.status(409).json({ message: 'E-mail já cadastrado' });
    const user = await User.create({
      name: parsed.data.name,
      email,
      passwordHash: await hashPassword(parsed.data.password),
    });
    recordRegistration({
      email: user.email,
      phone: user.phone || '',
      ip: req.ip ?? 'unknown',
    });
    startSession(res, user);
    void mails.userWelcome(user.name, user.email);
    void notify(user._id, { icon: '🎴', title: 'Bem-vindo ao Itacaré TCG!', body: 'Explore o catálogo e monte sua lista de desejos.', link: '/produtos' });
    res.status(201).json({ user: await presentUser(user) });
  }),
);

authRouter.post(
  '/login',
  authLimit,
  wrap(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Informe e-mail e senha' });
    const user = await User.findOne({ email: parsed.data.email.toLowerCase() });
    const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ message: 'E-mail ou senha inválidos' });
    if (!user.active) return res.status(403).json({ message: 'Esta conta foi desativada.' });
    startSession(res, user);
    res.json({ user: await presentUser(user) });
  }),
);

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', async (req, res) => {
  res.json({ user: await presentUser(req.currentUser ?? null) });
});

authRouter.patch(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: firstError(parsed.error) });
    const user = req.currentUser!;
    user.name = parsed.data.name;
    user.nickname = parsed.data.nickname;
    user.city = parsed.data.city;
    if (parsed.data.phone) {
      try {
        parsed.data.phone = validateRegistrationPhone(parsed.data.phone);
      } catch (err: any) {
        if (err instanceof AccountGuardError) {
          return res.status(err.status).json({ message: err.message });
        }
        throw err;
      }
    }
    user.phone = parsed.data.phone;
    user.bio = parsed.data.bio;
    user.accountType = parsed.data.accountType;
    user.cpf = parsed.data.cpf ? onlyDigits(parsed.data.cpf) : '';
    user.cnpj = parsed.data.cnpj ? onlyDigits(parsed.data.cnpj) : '';
    user.companyName = parsed.data.companyName;
    user.address = parsed.data.address;
    if (parsed.data.birthDate) {
      const d = new Date(parsed.data.birthDate);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ message: 'Data de nascimento inválida' });
      user.birthDate = d;
    } else {
      user.birthDate = undefined;
    }
    await user.save();
    res.json({ user });
  }),
);

authRouter.patch(
  '/me/avatar',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = avatarSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: firstError(parsed.error) });
    const user = req.currentUser!;
    user.avatarUrl = parsed.data.avatarUrl;
    await user.save();
    res.json({ user });
  }),
);

authRouter.post(
  '/me/password',
  requireAuth,
  authLimit,
  wrap(async (req, res) => {
    const parsed = passwordSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: firstError(parsed.error) });
    const user = req.currentUser!;
    if (!(await verifyPassword(parsed.data.current, user.passwordHash))) {
      return res.status(400).json({ message: 'Senha atual incorreta' });
    }
    user.passwordHash = await hashPassword(parsed.data.next);
    // Derruba qualquer outra sessão aberta (outro navegador/dispositivo) — só esta continua válida,
    // porque reemitimos o cookie logo abaixo já com a nova versão.
    user.tokenVersion += 1;
    await user.save();
    startSession(res, user);
    res.json({ ok: true });
  }),
);

// Exclui a conta (pede a senha atual de novo, pra evitar que uma sessão esquecida aberta em
// outro lugar apague a conta sem querer). Pedidos e loja/anúncios já existentes ficam como estão
// — só o login é removido — para preservar o histórico de vendas de quem comprou do vendedor.
authRouter.delete(
  '/me',
  requireAuth,
  authLimit,
  wrap(async (req, res) => {
    const parsed = deleteAccountSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: firstError(parsed.error) });
    const user = req.currentUser!;
    if (!(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return res.status(400).json({ message: 'Senha incorreta' });
    }
    await User.deleteOne({ _id: user._id });
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  }),
);

// "Esqueci minha senha": sempre responde de forma genérica, exista ou não o e-mail,
// para não revelar quais e-mails têm conta cadastrada.
authRouter.post(
  '/forgot-password',
  resetLimit,
  wrap(async (req, res) => {
    const parsed = forgotSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Informe um e-mail válido' });
    const user = await User.findOne({ email: parsed.data.email.toLowerCase() });
    if (user) {
      const token = crypto.randomBytes(32).toString('hex');
      user.set('resetTokenHash', sha256(token));
      user.set('resetTokenExpires', new Date(Date.now() + RESET_TOKEN_MS));
      await user.save();
      // Nunca deriva a base do link de Origin/Referer (headers que o cliente controla livremente
      // fora de contexto de navegador) — sempre o domínio fixo configurado no servidor, senão um
      // e-mail legítimo pode apontar pra um link de phishing com o token real embutido.
      void mails.passwordReset(user.name, user.email, `${config.siteUrl}/redefinir-senha/${token}`);
    }
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/reset-password',
  resetLimit,
  wrap(async (req, res) => {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: firstError(parsed.error) });
    const user = await User.findOne({ resetTokenHash: sha256(parsed.data.token) }).select('+resetTokenHash +resetTokenExpires');
    const expiresAt: Date | null | undefined = user?.get('resetTokenExpires');
    if (!user || !expiresAt || expiresAt < new Date()) {
      return res.status(400).json({ message: 'Link inválido ou expirado. Peça uma nova redefinição.' });
    }
    user.passwordHash = await hashPassword(parsed.data.password);
    user.set('resetTokenHash', undefined);
    user.set('resetTokenExpires', undefined);
    user.tokenVersion += 1; // token de uso único + derruba sessões antigas
    await user.save();
    startSession(res, user);
    res.json({ user });
  }),
);
