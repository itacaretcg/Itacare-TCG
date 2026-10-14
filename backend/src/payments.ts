import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { Order } from './models.js';
import { createOfficialPreference, fetchPayment, mpEnabled } from './mercadopago.js';
import { notify } from './notify.js';

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export const paymentsRouter = Router();

const preferenceSchema = z.object({ orderId: z.string().refine((v) => mongoose.isValidObjectId(v)) });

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

    const group = order.paymentGroups.find((g) => g.method === 'mercadopago');
    if (!group) return res.status(404).json({ message: 'Este pedido não tem itens pagos via Mercado Pago' });
    if (group.status === 'pago') return res.status(409).json({ message: 'Este grupo já foi pago' });
    if (!mpEnabled) return res.status(503).json({ message: 'Pagamento via Mercado Pago indisponível no momento.' });

    const items = order.items
      .filter((i) => String(i.seller) === String(group.seller))
      .map((i) => ({ name: i.name, price: i.price, qty: i.qty }));
    // A fatia de frete desse grupo entra como um item à parte, pra o total cobrado no MP bater
    // exatamente com `group.amount` (subtotal + frete), não só a soma dos produtos.
    if (group.deliveryShare > 0) items.push({ name: 'Entrega', price: group.deliveryShare, qty: 1 });

    const { preferenceId, initPoint } = await createOfficialPreference({ id: String(order._id), items });
    group.mpPreferenceId = preferenceId;
    group.mpInitPoint = initPoint;
    await order.save();
    res.json({ initPoint });
  }),
);

paymentsRouter.post(
  '/mp/webhook',
  wrap(async (req, res) => {
    // Sempre responde 200 rápido pro MP não ficar retentando à toa — qualquer problema fica só
    // no log do servidor, nunca vira um erro devolvido pro MP.
    try {
      const type = (req.query.type as string | undefined) ?? (req.body as { type?: string } | undefined)?.type;
      const paymentId =
        (req.query['data.id'] as string | undefined) ?? (req.body as { data?: { id?: string } } | undefined)?.data?.id;
      if (!mpEnabled || type !== 'payment' || !paymentId) return res.json({ ok: true });

      // Nunca confiar no corpo do webhook: a verificação de verdade é essa chamada de volta pro
      // MP, autenticada com o nosso próprio access token.
      const payment = await fetchPayment(String(paymentId));
      if (!payment.externalReference || !mongoose.isValidObjectId(payment.externalReference)) return res.json({ ok: true });

      const order = await Order.findById(payment.externalReference);
      const group = order?.paymentGroups.find((g) => g.method === 'mercadopago');
      if (!order || !group || group.status === 'pago') return res.json({ ok: true });

      if (payment.status === 'approved') {
        group.status = 'pago';
        group.mpPaymentId = payment.id;
        group.paidAt = new Date();
        await order.save();
        if (order.buyer) {
          void notify(order.buyer, {
            icon: '💳',
            title: 'Pagamento confirmado!',
            body: `Recebemos seu pagamento via Mercado Pago — pedido #${String(order._id).slice(-6).toUpperCase()}`,
            link: `/pedido/${order._id}`,
          });
        }
      }
    } catch (err) {
      console.error('[payments] Falha ao processar webhook do Mercado Pago:', err);
    }
    res.json({ ok: true });
  }),
);
