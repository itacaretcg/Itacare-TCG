import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { z } from 'zod';
import { limiter, requireAuth } from './auth.js';
import { config } from './config.js';
import { Auction, Order, Seller, User } from './models.js';
import {
  buildSellerOAuthUrl,
  createOfficialPreference,
  createPixPayment,
  decryptMpToken,
  encryptMpToken,
  exchangeSellerOAuthCode,
  fetchPayment,
  mpEnabled,
  mpOAuthEnabled,
  refreshSellerOAuthToken,
} from './mercadopago.js';
import { notify } from './notify.js';
import { maybeConfirmOrder, releasePaymentGroupCommission } from './commission.js';
import { deductOrderStockIfNeeded } from './orderStock.js';
import { mails } from './mail.js';
import { notifyDev } from './devAlert.js';

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export const paymentsRouter = Router();
const webhookLimiter = limiter(60, 60 * 1000);
const REFRESH_MARGIN_MS = 7 * 24 * 60 * 60 * 1000; // renova token OAuth se faltar <7 dias

/** Resolve o access_token do Mercado Pago de um lojista conectado via OAuth, renovando se preciso. */
async function resolveSellerMpAccessToken(sellerId: string): Promise<{ accessToken: string; directSeller: boolean } | null> {
  if (!mongoose.isValidObjectId(sellerId)) return null;
  const seller = await Seller.findById(sellerId).select('+mpAccessTokenEnc +mpRefreshTokenEnc');
  if (!seller || seller.isOfficial || !seller.mpConnected || !seller.mpAccessTokenEnc) return null;

  let accessToken = decryptMpToken(seller.mpAccessTokenEnc);
  const expiresAt = seller.mpTokenExpiresAt ? new Date(seller.mpTokenExpiresAt).getTime() : 0;

  if (expiresAt > 0 && expiresAt - Date.now() < REFRESH_MARGIN_MS && seller.mpRefreshTokenEnc) {
    try {
      const currentRefresh = decryptMpToken(seller.mpRefreshTokenEnc);
      const renewed = await refreshSellerOAuthToken(currentRefresh);
      seller.mpAccessTokenEnc = encryptMpToken(renewed.accessToken);
      seller.mpRefreshTokenEnc = encryptMpToken(renewed.refreshToken);
      seller.mpTokenExpiresAt = renewed.expiresAt;
      if (renewed.userId) seller.mpUserId = renewed.userId;
      await seller.save();
      accessToken = renewed.accessToken;
    } catch (err) {
      console.error(`[payments] Falha ao renovar token OAuth do vendedor ${sellerId}:`, err);
    }
  }
  return { accessToken, directSeller: true };
}

// ---- OAuth do Mercado Pago para lojistas (recebimento direto na conta MP do vendedor) ----
paymentsRouter.get(
  '/mp/oauth/status',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await Seller.findOne({ userId: req.currentUser!._id });
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    res.json({
      oauthAvailable: mpOAuthEnabled,
      connected: Boolean(seller.mpConnected),
      mpUserId: seller.mpUserId || '',
      connectedAt: seller.mpConnectedAt || null,
      isOfficial: Boolean(seller.isOfficial),
    });
  }),
);

paymentsRouter.get(
  '/mp/oauth/start',
  requireAuth,
  wrap(async (req, res) => {
    if (!mpOAuthEnabled) {
      return res.status(503).json({ message: 'Conexão com Mercado Pago ainda não está habilitada no servidor.' });
    }
    const seller = await Seller.findOne({ userId: req.currentUser!._id });
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes de conectar o Mercado Pago.' });
    const state = jwt.sign(
      { purpose: 'mp_oauth', sellerId: String(seller._id), userId: String(req.currentUser!._id) },
      config.jwtSecret,
      { expiresIn: '15m' },
    );
    res.json({ url: buildSellerOAuthUrl(state) });
  }),
);

paymentsRouter.get(
  '/mp/oauth/callback',
  wrap(async (req, res) => {
    const panelUrl = `${config.siteUrl.replace(/\/+$/, '')}/vender/painel`;
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const mpError = typeof req.query.error === 'string' ? req.query.error.trim() : '';

    if (mpError || !code || !state) {
      return res.redirect(`${panelUrl}?mp=cancelled`);
    }

    try {
      const decoded = jwt.verify(state, config.jwtSecret) as {
        purpose?: string;
        sellerId?: string;
        userId?: string;
      };
      if (decoded.purpose !== 'mp_oauth' || !decoded.sellerId || !mongoose.isValidObjectId(decoded.sellerId)) {
        return res.redirect(`${panelUrl}?mp=error`);
      }

      const seller = await Seller.findById(decoded.sellerId).select('+mpAccessTokenEnc +mpRefreshTokenEnc');
      if (!seller || String(seller.userId) !== decoded.userId) {
        return res.redirect(`${panelUrl}?mp=error`);
      }

      const tokens = await exchangeSellerOAuthCode(code);
      seller.mpConnected = true;
      seller.mpUserId = tokens.userId;
      seller.mpAccessTokenEnc = encryptMpToken(tokens.accessToken);
      seller.mpRefreshTokenEnc = encryptMpToken(tokens.refreshToken);
      seller.mpTokenExpiresAt = tokens.expiresAt;
      seller.mpConnectedAt = new Date();
      await seller.save();

      return res.redirect(`${panelUrl}?mp=connected`);
    } catch (err) {
      console.error('[payments] Falha no callback OAuth do Mercado Pago:', err);
      return res.redirect(`${panelUrl}?mp=error`);
    }
  }),
);

paymentsRouter.delete(
  '/mp/oauth/disconnect',
  requireAuth,
  wrap(async (req, res) => {
    const seller = await Seller.findOne({ userId: req.currentUser!._id }).select('+mpAccessTokenEnc +mpRefreshTokenEnc');
    if (!seller) return res.status(400).json({ message: 'Cadastre sua loja antes' });
    seller.mpConnected = false;
    seller.mpUserId = '';
    seller.mpAccessTokenEnc = '';
    seller.mpRefreshTokenEnc = '';
    seller.mpTokenExpiresAt = undefined;
    seller.mpConnectedAt = undefined;
    await seller.save();
    res.json({ ok: true });
  }),
);

// Um pedido pode ter mais de um grupo pago via Mercado Pago (loja oficial + lojista com MP conectado)
const preferenceSchema = z.object({
  orderId: z.string().refine((v) => mongoose.isValidObjectId(v)),
  sellerId: z.string().refine((v) => mongoose.isValidObjectId(v)),
});

paymentsRouter.post(
  '/mp/preference',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = preferenceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const order = await Order.findById(parsed.data.orderId);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const isOwner = String(order.buyer) === String(req.currentUser!._id);
    if (!isOwner && req.currentUser!.role !== 'admin') return res.status(404).json({ message: 'Pedido não encontrado' });

    const group = order.paymentGroups.find((g) => g.method === 'mercadopago' && String(g.seller) === parsed.data.sellerId);
    if (!group) return res.status(404).json({ message: 'Este vendedor não tem itens pagos via Mercado Pago neste pedido' });
    if (group.status === 'pago') return res.status(409).json({ message: 'Este grupo já foi pago' });
    if (order.status === 'cancelado') return res.status(409).json({ message: 'Este pedido foi cancelado — faça um novo pedido pelo carrinho.' });

    const sellerCred = await resolveSellerMpAccessToken(String(group.seller));
    if (!sellerCred && !mpEnabled) {
      return res.status(503).json({ message: 'Pagamento via Mercado Pago indisponível no momento.' });
    }

    let items = order.items
      .filter((i) => String(i.seller) === String(group.seller))
      .map((i) => ({ name: i.name, price: i.price, qty: i.qty }));
    if (group.deliveryShare > 0) items.push({ name: 'Entrega', price: group.deliveryShare, qty: 1 });
    if ((group.discount ?? 0) > 0) {
      items = [{ name: `Pedido #${String(order._id).slice(-6).toUpperCase()} (cupom ${order.couponCode})`, price: group.amount, qty: 1 }];
    }

    const { preferenceId, initPoint } = await createOfficialPreference({
      id: String(order._id),
      externalReference: `${order._id}:${group.seller}`,
      items,
      payerEmail: req.currentUser?.email,
      payerName: req.currentUser?.name,
      accessToken: sellerCred?.accessToken,
      webhookSellerId: sellerCred ? String(group.seller) : undefined,
    });
    group.mpPreferenceId = preferenceId;
    group.mpInitPoint = initPoint;
    await order.save();
    res.json({ initPoint });
  }),
);

paymentsRouter.post(
  '/mp/pix',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = preferenceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const order = await Order.findById(parsed.data.orderId);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const isOwner = String(order.buyer) === String(req.currentUser!._id);
    if (!isOwner && req.currentUser!.role !== 'admin') return res.status(404).json({ message: 'Pedido não encontrado' });

    const group = order.paymentGroups.find((g) => g.method === 'mercadopago' && String(g.seller) === parsed.data.sellerId);
    if (!group) return res.status(404).json({ message: 'Este vendedor não tem itens pagos via Mercado Pago neste pedido' });
    if (group.status === 'pago') return res.status(409).json({ message: 'Este grupo já foi pago' });
    if (order.status === 'cancelado') return res.status(409).json({ message: 'Este pedido foi cancelado — faça um novo pedido pelo carrinho.' });

    const sellerCred = await resolveSellerMpAccessToken(String(group.seller));
    if (!sellerCred && !mpEnabled) {
      return res.status(503).json({ message: 'Pagamento via Mercado Pago indisponível no momento.' });
    }

    const buyer = req.currentUser!;
    if (!buyer.cpf) return res.status(400).json({ message: 'Complete seu CPF no perfil antes de pagar com Pix' });
    const [firstName, ...rest] = buyer.name.trim().split(/\s+/);
    const lastName = rest.join(' ') || firstName!;

    const pix = await createPixPayment({
      externalReference: `${order._id}:${group.seller}`,
      amount: group.amount,
      description: `Pedido #${String(order._id).slice(-6).toUpperCase()} — ${group.sellerName}`,
      payerEmail: buyer.email,
      payerFirstName: firstName!,
      payerLastName: lastName,
      payerCpf: buyer.cpf,
      accessToken: sellerCred?.accessToken,
      webhookSellerId: sellerCred ? String(group.seller) : undefined,
    });
    group.mpPixPaymentId = pix.paymentId;
    group.mpPixQrCode = pix.qrCode;
    group.mpPixExpiresAt = new Date(pix.expiresAt);
    await order.save();
    res.json({ ok: true });
  }),
);

paymentsRouter.post(
  '/mp/webhook',
  webhookLimiter,
  wrap(async (req, res) => {
    // Sempre responde 200 rápido pro MP não ficar retentando à toa
    try {
      const type = (req.query.type as string | undefined) ?? (req.body as { type?: string } | undefined)?.type;
      const rawPaymentId =
        (req.query['data.id'] as string | undefined) ?? (req.body as { data?: { id?: string } } | undefined)?.data?.id;
      if (type !== 'payment' || !rawPaymentId) return res.json({ ok: true });
      const paymentId = String(rawPaymentId).trim();
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(paymentId)) return res.json({ ok: true });

      const querySellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId.trim() : '';
      const sellerCred = querySellerId ? await resolveSellerMpAccessToken(querySellerId) : null;
      if (!sellerCred && !mpEnabled) return res.json({ ok: true });

      // Nunca confiar no corpo do webhook: valida direto na API do MP com o token correspondente
      const payment = await fetchPayment(String(paymentId), sellerCred?.accessToken);
      if (!payment.externalReference) return res.json({ ok: true });
      const [orderId, sellerId] = payment.externalReference.split(':');
      if (!orderId || !mongoose.isValidObjectId(orderId)) return res.json({ ok: true });

      const order = await Order.findById(orderId);
      const group = sellerId
        ? order?.paymentGroups.find((g) => g.method === 'mercadopago' && String(g.seller) === sellerId)
        : order?.paymentGroups.find((g) => g.method === 'mercadopago');
      if (!order || !group || group.status === 'pago') return res.json({ ok: true });

      if (payment.status === 'approved') {
        const stockRes = await deductOrderStockIfNeeded(order);
        group.status = 'pago';
        group.mpPaymentId = payment.id;
        group.paidAt = new Date();
        const seller = await Seller.findById(group.seller);
        // Se foi pago direto na conta MP do próprio lojista (OAuth), o dinheiro já caiu direto
        // na conta dele — não retém saldo na plataforma nem gera pendência de repasse.
        if (sellerCred?.directSeller) {
          group.released = true;
        } else if (seller && !seller.isOfficial) {
          await Seller.updateOne({ _id: group.seller }, { $inc: { balancePending: group.amount } });
          if (order.status === 'entregue') await releasePaymentGroupCommission(order, group);
        } else if (order.status === 'entregue') {
          await releasePaymentGroupCommission(order, group);
        }
        maybeConfirmOrder(order);
        await order.save();
        if (order.items.some((i) => Boolean((i as { isAuction?: boolean }).isAuction))) {
          await Auction.updateMany({ orderId: order._id }, { $set: { paymentStatus: 'paid' } });
        }
        if (!stockRes.ok) {
          console.error(`[payments] Pagamento ${payment.id} aprovado mas sem estoque para "${stockRes.failedName}" no pedido ${order._id}`);
          void notifyDev(
            `<b>⚠️ Pagamento aprovado sem estoque suficiente</b>\nPedido #${String(order._id).slice(-6).toUpperCase()} — ${group.sellerName} — R$ ${group.amount.toFixed(2)}\nItem esgotado: ${stockRes.failedName}\nPagamento MP ${payment.id}. Conferir ou estornar.`,
          );
        }
        if (order.status === 'cancelado') {
          console.error(`[payments] Pagamento ${payment.id} aprovado em pedido CANCELADO ${order._id}`);
          void notifyDev(
            `<b>💸 Pagamento aprovado em pedido cancelado</b>\nPedido #${String(order._id).slice(-6).toUpperCase()} — ${group.sellerName} — R$ ${group.amount.toFixed(2)}\nPagamento MP ${payment.id}. Conferir estoque ou estornar.`,
          );
        }
        if (order.buyer) {
          void notify(order.buyer, {
            icon: '💳',
            title: 'Pagamento confirmado!',
            body: `Recebemos seu pagamento via Mercado Pago — pedido #${String(order._id).slice(-6).toUpperCase()}`,
            link: `/pedido/${order._id}`,
          });
          const buyer = await User.findById(order.buyer);
          if (buyer) {
            const items = order.items
              .filter((i) => String(i.seller) === String(group.seller))
              .map((i) => ({ name: i.name, qty: i.qty, price: i.price }));
            void mails.paymentConfirmed(buyer.email, buyer.name, {
              id: String(order._id),
              sellerName: group.sellerName,
              amount: group.amount,
              items,
            });
          }
        }
      }
    } catch (err) {
      console.error('[payments] Falha ao processar webhook do Mercado Pago:', err);
    }
    res.json({ ok: true });
  }),
);
