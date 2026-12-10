import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { limiter, requireAuth } from './auth.js';
import { Auction, Order, Seller, User, type OrderDoc } from './models.js';
import { createOfficialPreference, createPixPayment, fetchPayment, mpEnabled } from './mercadopago.js';
import { getActiveGateway, type PaymentGateway } from './paymentGateway.js';
import { notify } from './notify.js';
import { maybeConfirmOrder, releasePaymentGroupCommission } from './commission.js';
import { deductOrderStockIfNeeded } from './orderStock.js';
import { mails } from './mail.js';
import { notifyDev } from './devAlert.js';

const MIN_PIX_WINDOW_MS = 2 * 60 * 1000;

export async function createUnifiedPixForOrder(
  order: OrderDoc,
  buyer: { name: string; email: string; cpf?: string },
  gateway: PaymentGateway = getActiveGateway(),
): Promise<{ ok: true; reused: boolean } | { ok: false; status: number; message: string }> {
  if (order.status === 'cancelado') {
    return { ok: false, status: 409, message: 'Este pedido foi cancelado — faça um novo pedido pelo carrinho.' };
  }
  if (order.payment?.status === 'pago' || order.paymentGroups?.every((g) => g.status === 'pago')) {
    return { ok: false, status: 409, message: 'Este pedido já foi pago.' };
  }
  if (!gateway.enabled) {
    return { ok: false, status: 503, message: 'Pagamento via Pix indisponível no momento.' };
  }
  if (!buyer.cpf) {
    return { ok: false, status: 400, message: 'Complete seu CPF no perfil antes de pagar com Pix.' };
  }

  const now = Date.now();
  if (
    order.payment?.pixQrCode &&
    order.payment.pixExpiresAt &&
    new Date(order.payment.pixExpiresAt).getTime() > now
  ) {
    return { ok: true, reused: true };
  }

  const expiresAt = order.expiresAt ? new Date(order.expiresAt) : new Date(now + 30 * 60 * 1000);
  if (expiresAt.getTime() - now < MIN_PIX_WINDOW_MS) {
    return {
      ok: false,
      status: 409,
      message: 'O prazo de reserva deste pedido está expirando. Faça um novo pedido pelo carrinho.',
    };
  }

  const [firstName, ...rest] = buyer.name.trim().split(/\s+/);
  const lastName = rest.join(' ') || firstName!;
  const externalReference = order.payment?.externalReference || String(order._id);

  const pix = await gateway.createPixCharge({
    externalReference,
    amount: order.total,
    description: `Pedido #${String(order._id).slice(-6).toUpperCase()} — Itacaré TCG`,
    payerEmail: buyer.email,
    payerFirstName: firstName!,
    payerLastName: lastName,
    payerCpf: buyer.cpf,
    expiresAt,
  });

  if (!order.payment) {
    (order as any).payment = { gateway: gateway.name, status: 'pendente', externalReference };
  }
  order.payment!.gateway = gateway.name;
  order.payment!.externalReference = externalReference;
  order.payment!.pixPaymentId = pix.paymentId;
  order.payment!.pixQrCode = pix.qrCode;
  order.payment!.pixExpiresAt = new Date(pix.expiresAt);
  await order.save();
  return { ok: true, reused: false };
}

export async function createUnifiedCheckoutForOrder(
  order: OrderDoc,
  gateway: PaymentGateway = getActiveGateway(),
): Promise<{ ok: true; initPoint: string } | { ok: false; status: number; message: string }> {
  if (order.status === 'cancelado') {
    return { ok: false, status: 409, message: 'Este pedido foi cancelado — faça um novo pedido pelo carrinho.' };
  }
  if (order.payment?.status === 'pago') {
    return { ok: false, status: 409, message: 'Este pedido já foi pago.' };
  }
  if (!gateway.enabled) {
    return { ok: false, status: 503, message: 'Pagamento via cartão indisponível no momento.' };
  }

  let items = order.items.map((i) => ({ name: i.name, price: i.price, qty: i.qty }));
  if (order.deliveryFee > 0) items.push({ name: 'Entrega', price: order.deliveryFee, qty: 1 });
  if ((order.couponDiscount ?? 0) > 0) {
    items = [{ name: `Pedido #${String(order._id).slice(-6).toUpperCase()} (cupom ${order.couponCode})`, price: order.total, qty: 1 }];
  }

  const externalReference = order.payment?.externalReference || String(order._id);
  const { preferenceId, initPoint } = await gateway.createCheckoutPreference({
    orderId: String(order._id),
    externalReference,
    items,
  });

  if (!order.payment) {
    (order as any).payment = { gateway: gateway.name, status: 'pendente', externalReference };
  }
  order.payment!.preferenceId = preferenceId;
  order.payment!.initPoint = initPoint;
  await order.save();
  return { ok: true, initPoint };
}

export interface UnifiedWebhookDeps {
  claimOrderPayment?: (orderId: string, paymentId: string, paidAt: Date) => Promise<OrderDoc | null>;
  deductStock?: (order: OrderDoc) => Promise<{ ok: true; deductedNow: boolean } | { ok: false; failedName: string }>;
  findSellerById?: (sellerId: unknown) => Promise<{ _id: unknown; isOfficial?: boolean; userId?: unknown } | null>;
  creditSellerPending?: (sellerId: unknown, amount: number) => Promise<unknown>;
  releaseCommission?: (order: OrderDoc, group: OrderDoc['paymentGroups'][number]) => Promise<unknown>;
  markAuctionsPaid?: (orderId: unknown) => Promise<unknown>;
  notifySuccess?: (order: OrderDoc) => Promise<void>;
  notifyAlert?: (html: string) => void;
}

export async function processUnifiedApprovedPayment(
  orderId: string,
  paymentId: string,
  deps?: UnifiedWebhookDeps,
): Promise<{ processed: boolean }> {
  const now = new Date();
  const claimOrderPayment =
    deps?.claimOrderPayment ??
    ((id, pId, paidAt) =>
      Order.findOneAndUpdate(
        { _id: id, 'payment.status': { $ne: 'pago' } },
        { $set: { 'payment.status': 'pago', 'payment.paymentId': pId, 'payment.paidAt': paidAt } },
        { returnDocument: 'after' },
      ));

  const order = await claimOrderPayment(orderId, paymentId, now);
  if (!order) return { processed: false };

  const deductStock = deps?.deductStock ?? deductOrderStockIfNeeded;
  const findSellerById = deps?.findSellerById ?? ((id) => Seller.findById(id));
  const creditSellerPending =
    deps?.creditSellerPending ??
    ((sellerId, amount) => Seller.updateOne({ _id: sellerId }, { $inc: { balancePending: amount } }));
  const releaseCommission = deps?.releaseCommission ?? releasePaymentGroupCommission;
  const markAuctionsPaid =
    deps?.markAuctionsPaid ??
    ((id) => Auction.updateMany({ orderId: id as any }, { $set: { paymentStatus: 'paid' } }));
  const notifyAlert = deps?.notifyAlert ?? ((msg) => void notifyDev(msg));

  const stockRes = await deductStock(order);

  for (const group of order.paymentGroups) {
    if (group.status === 'pago') continue;
    group.status = 'pago';
    group.mpPaymentId = paymentId;
    group.paidAt = now;
    const seller = await findSellerById(group.seller);
    if (seller && !seller.isOfficial) {
      await creditSellerPending(group.seller, group.amount);
    }
    if (order.status === 'entregue') {
      await releaseCommission(order, group);
    }
  }

  maybeConfirmOrder(order);
  await order.save();

  if (order.items.some((i) => Boolean((i as { isAuction?: boolean }).isAuction))) {
    await markAuctionsPaid(order._id);
  }

  if (!stockRes.ok) {
    console.error(`[payments] Pagamento único ${paymentId} aprovado sem estoque para "${stockRes.failedName}" no pedido ${order._id}`);
    notifyAlert(
      `<b>⚠️ Pagamento aprovado sem estoque suficiente</b>\nPedido #${String(order._id).slice(-6).toUpperCase()} — R$ ${order.total.toFixed(2)}\nItem esgotado: ${stockRes.failedName}\nPagamento ${paymentId}. Conferir ou estornar.`,
    );
  }
  if (order.status === 'cancelado') {
    console.error(`[payments] Pagamento único ${paymentId} aprovado em pedido CANCELADO ${order._id}`);
    notifyAlert(
      `<b>💸 Pagamento aprovado em pedido cancelado</b>\nPedido #${String(order._id).slice(-6).toUpperCase()} — R$ ${order.total.toFixed(2)}\nPagamento ${paymentId}. Conferir estoque ou estornar.`,
    );
  }

  if (deps?.notifySuccess) {
    await deps.notifySuccess(order);
  } else {
    if (order.buyer) {
      void notify(order.buyer, {
        icon: '💳',
        title: 'Pagamento confirmado!',
        body: `Recebemos seu pagamento — pedido #${String(order._id).slice(-6).toUpperCase()} confirmado.`,
        link: `/pedido/${order._id}`,
      });
      const buyer = await User.findById(order.buyer);
      if (buyer) {
        void mails.paymentConfirmed(buyer.email, buyer.name, {
          id: String(order._id),
          sellerName: order.paymentGroups.map((g) => g.sellerName).join(', '),
          amount: order.total,
          items: order.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
        });
      }
    }
    for (const group of order.paymentGroups) {
      const seller = await findSellerById(group.seller);
      if (seller?.userId) {
        void notify(seller.userId as any, {
          icon: '💰',
          title: 'Venda paga — separe o pedido!',
          body: `Pedido #${String(order._id).slice(-6).toUpperCase()} (R$ ${group.amount.toFixed(2)}) teve pagamento confirmado. Prepare o envio/entrega.`,
          link: '/painel',
        });
      }
    }
  }

  return { processed: true };
}

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export const paymentsRouter = Router();
const webhookLimiter = limiter(60, 60 * 1000);

const unifiedOrderSchema = z.object({
  orderId: z.string().refine((v) => mongoose.isValidObjectId(v)),
});

// Checkout Único — 1 Pix dinâmico (30 min no banco) para o pedido inteiro (multi-loja).
paymentsRouter.post(
  '/pix',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = unifiedOrderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const order = await Order.findById(parsed.data.orderId);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const isOwner = String(order.buyer) === String(req.currentUser!._id);
    if (!isOwner && req.currentUser!.role !== 'admin') return res.status(404).json({ message: 'Pedido não encontrado' });

    const result = await createUnifiedPixForOrder(order, req.currentUser!);
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ ok: true, reused: result.reused });
  }),
);

// Checkout Único — 1 Checkout Pro (cartão/saldo MP) para o pedido inteiro (multi-loja).
paymentsRouter.post(
  '/checkout',
  requireAuth,
  wrap(async (req, res) => {
    const parsed = unifiedOrderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const order = await Order.findById(parsed.data.orderId);
    if (!order) return res.status(404).json({ message: 'Pedido não encontrado' });
    const isOwner = String(order.buyer) === String(req.currentUser!._id);
    if (!isOwner && req.currentUser!.role !== 'admin') return res.status(404).json({ message: 'Pedido não encontrado' });

    const result = await createUnifiedCheckoutForOrder(order);
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ initPoint: result.initPoint });
  }),
);

// Um pedido pode ter mais de um grupo pago via Mercado Pago (legado: pedidos antigos sem
// `order.payment`). Mantido apenas para retrocompatibilidade.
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
    if (!mpEnabled) return res.status(503).json({ message: 'Pagamento via Mercado Pago indisponível no momento.' });

    let items = order.items
      .filter((i) => String(i.seller) === String(group.seller))
      .map((i) => ({ name: i.name, price: i.price, qty: i.qty }));
    // A fatia de frete desse grupo entra como um item à parte, pra o total cobrado no MP bater
    // exatamente com `group.amount` (subtotal + frete), não só a soma dos produtos.
    if (group.deliveryShare > 0) items.push({ name: 'Entrega', price: group.deliveryShare, qty: 1 });
    // O MP não aceita item com preço negativo: com cupom, cobra o grupo numa linha só já com desconto.
    if ((group.discount ?? 0) > 0) {
      items = [{ name: `Pedido #${String(order._id).slice(-6).toUpperCase()} (cupom ${order.couponCode})`, price: group.amount, qty: 1 }];
    }

    const { preferenceId, initPoint } = await createOfficialPreference({
      id: String(order._id),
      externalReference: `${order._id}:${group.seller}`,
      items,
    });
    group.mpPreferenceId = preferenceId;
    group.mpInitPoint = initPoint;
    await order.save();
    res.json({ initPoint });
  }),
);

// Pix via Mercado Pago — "Checkout Transparente" (API de Payments direto, ver createPixPayment em
// mercadopago.ts): gera o QR Code na hora e devolve pro front desenhar na própria tela do pedido,
// sem redirecionar pra tela hospedada do Mercado Pago (essa não garante oferecer Pix como opção).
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
    if (!mpEnabled) return res.status(503).json({ message: 'Pagamento via Mercado Pago indisponível no momento.' });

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
    // Sempre responde 200 rápido pro MP não ficar retentando à toa — qualquer problema fica só
    // no log do servidor, nunca vira um erro devolvido pro MP.
    try {
      const type = (req.query.type as string | undefined) ?? (req.body as { type?: string } | undefined)?.type;
      const rawPaymentId =
        (req.query['data.id'] as string | undefined) ?? (req.body as { data?: { id?: string } } | undefined)?.data?.id;
      if (!mpEnabled || type !== 'payment' || !rawPaymentId) return res.json({ ok: true });
      const paymentId = String(rawPaymentId).trim();
      // Sanitização básica do ID do pagamento para rejeitar payloads maliciosos
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(paymentId)) return res.json({ ok: true });

      // Nunca confiar no corpo do webhook: a verificação de verdade é essa chamada de volta pro
      // gateway, autenticada com o nosso próprio access token.
      const gateway = getActiveGateway();
      const payment = await gateway.fetchPayment(String(paymentId));
      if (!payment.externalReference) return res.json({ ok: true });

      // Checkout Único (novo): externalReference = "<orderId>" sem ":".
      // Legado: "<orderId>:<sellerId>" (ou pedido antigo sem order.payment).
      if (!payment.externalReference.includes(':')) {
        const orderId = payment.externalReference;
        if (!mongoose.isValidObjectId(orderId)) return res.json({ ok: true });
        const existing = await Order.findById(orderId, 'payment');
        if (existing?.payment) {
          if (payment.status === 'approved') {
            await processUnifiedApprovedPayment(orderId, payment.id);
          }
          return res.json({ ok: true });
        }
      }

      // Fluxo legado ("<orderId>:<sellerId>" ou pedido antigo sem `order.payment`).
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
        if (seller && !seller.isOfficial) {
          await Seller.updateOne({ _id: group.seller }, { $inc: { balancePending: group.amount } });
        }
        // Se o pedido já tinha sido marcado como entregue antes da confirmação do pagamento
        // chegar (demora normal do MP), libera na hora em vez de esperar um novo PATCH.
        if (order.status === 'entregue') await releasePaymentGroupCommission(order, group);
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
        // Dinheiro caiu num pedido já cancelado (estoque já devolvido à vitrine): precisa de
        // decisão humana — separar o produto se ainda houver, ou estornar pelo painel do MP.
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
