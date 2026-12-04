import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { limiter, requireAuth } from './auth.js';
import { Auction, Order, Seller, User } from './models.js';
import { createOfficialPreference, createPixPayment, fetchPayment, mpEnabled } from './mercadopago.js';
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

// Um pedido pode ter mais de um grupo pago via Mercado Pago (loja oficial + produto lacrado de
// outro vendedor no mesmo carrinho) — por isso precisa do sellerId, não só do orderId, pra saber
// qual "Pagar com Mercado Pago" o comprador clicou.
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
      // MP, autenticada com o nosso próprio access token.
      const payment = await fetchPayment(String(paymentId));
      if (!payment.externalReference) return res.json({ ok: true });
      // "<orderId>:<sellerId>" (ver preferenceSchema acima) — formato antigo "<orderId>" sozinho
      // ainda é aceito (pedidos criados antes dessa mudança), pegando o único grupo Mercado Pago.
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
