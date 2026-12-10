import mongoose from 'mongoose';
import { CommissionLedgerEntry, Order, type OrderDoc } from './models.js';
import { restoreOrderStockIfDeducted } from './orderStock.js';
import { getActiveGateway, type PaymentGateway } from './paymentGateway.js';

export const MAX_CONCURRENT_PENDING_ORDERS = 2;
export const ORDER_RESERVATION_MS = 30 * 60 * 1000;

export type CancelActor = 'buyer' | 'seller' | 'admin' | 'expired';

export interface LifecycleDeps {
  gateway?: PaymentGateway;
  restoreStock?: (order: OrderDoc) => Promise<boolean>;
  hasLedgerEntry?: (orderId: unknown) => Promise<boolean>;
  saveOrder?: (order: OrderDoc) => Promise<unknown>;
  deleteOrder?: (order: OrderDoc) => Promise<unknown>;
}

function resolveDeps(deps?: LifecycleDeps) {
  return {
    gateway: deps?.gateway ?? getActiveGateway(),
    restoreStock: deps?.restoreStock ?? restoreOrderStockIfDeducted,
    hasLedgerEntry:
      deps?.hasLedgerEntry ??
      (async (orderId: unknown) => Boolean(await CommissionLedgerEntry.exists({ order: orderId as any }))),
    saveOrder: deps?.saveOrder ?? ((order: OrderDoc) => order.save()),
    deleteOrder: deps?.deleteOrder ?? ((order: OrderDoc) => order.deleteOne()),
  };
}

export async function checkBuyerPendingLimit(
  countPending: () => Promise<number>,
): Promise<{ ok: true } | { ok: false; status: 429; message: string }> {
  const count = await countPending();
  if (count >= MAX_CONCURRENT_PENDING_ORDERS) {
    return {
      ok: false,
      status: 429,
      message: `Você já tem ${MAX_CONCURRENT_PENDING_ORDERS} pedidos aguardando pagamento. Finalize ou cancele um deles antes de criar um novo pedido.`,
    };
  }
  return { ok: true };
}

function isOrderPaid(order: OrderDoc): boolean {
  if (order.payment?.status === 'pago') return true;
  return order.paymentGroups.some((g) => g.status === 'pago');
}

/**
 * Cancela um pedido pendente com proteção contra race condition:
 * 1. Recusa se já estiver pago ou cancelado.
 * 2. Consulta o gateway (quando ativo) — se houver pagamento aprovado/em análise, aborta com 409.
 * 3. Invalida eventual QR Pix pendente no gateway para que o banco recuse pagamentos tardios.
 * 4. Devolve o estoque atomicamente e grava o estado final.
 */
export async function cancelOrderSafely(
  order: OrderDoc,
  actor: CancelActor,
  deps?: LifecycleDeps,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  if (order.status === 'cancelado') {
    return { ok: false, status: 409, message: 'Este pedido já está cancelado.' };
  }
  if (order.status !== 'pendente' || isOrderPaid(order)) {
    return { ok: false, status: 409, message: 'Pedidos já pagos ou em andamento não podem ser cancelados por aqui.' };
  }

  const d = resolveDeps(deps);
  if (d.gateway.enabled) {
    const refs = new Set<string>();
    if (order.payment?.externalReference) refs.add(order.payment.externalReference);
    else refs.add(String(order._id));
    for (const g of order.paymentGroups) {
      if (g.method === 'mercadopago') refs.add(`${order._id}:${g.seller}`);
    }

    for (const ref of refs) {
      try {
        const hasOpen = await d.gateway.hasOpenOrApprovedPayment(ref);
        if (hasOpen) {
          return {
            ok: false,
            status: 409,
            message: 'Já existe um pagamento em processamento ou aprovado para este pedido.',
          };
        }
      } catch (err) {
        console.error(`[orderLifecycle] Falha ao consultar gateway para ${ref}:`, (err as Error).message ?? err);
        if (actor === 'expired') {
          return { ok: false, status: 503, message: 'Não foi possível validar o pagamento no gateway.' };
        }
      }
    }

    if (order.payment?.pixPaymentId) {
      await d.gateway.cancelPendingPayment(order.payment.pixPaymentId);
    }
    for (const g of order.paymentGroups) {
      if (g.mpPixPaymentId) {
        await d.gateway.cancelPendingPayment(g.mpPixPaymentId);
      }
    }
  }

  await d.restoreStock(order);
  order.status = 'cancelado';
  order.cancelledAt = new Date();
  order.cancelledBy = actor;
  if (order.payment) {
    order.payment.status = 'cancelado';
  }
  for (const g of order.paymentGroups) {
    if (g.status === 'pendente') g.status = 'falhou';
  }
  await d.saveOrder(order);
  return { ok: true };
}

/**
 * Exclui (admin) ou oculta (comprador/vendedor) um pedido que nunca foi pago.
 * Pedidos com pagamento aprovado ou lançamento em CommissionLedgerEntry são bloqueados (409).
 */
export async function deleteOrHideOrder(
  order: OrderDoc,
  actor: { role: 'buyer' | 'seller' | 'admin'; sellerId?: string },
  deps?: LifecycleDeps,
): Promise<{ ok: true; mode: 'hidden' | 'deleted' } | { ok: false; status: number; message: string }> {
  const d = resolveDeps(deps);
  if (isOrderPaid(order) || (await d.hasLedgerEntry(order._id))) {
    return {
      ok: false,
      status: 409,
      message: 'Pedidos pagos fazem parte do histórico financeiro e não podem ser excluídos.',
    };
  }

  if (order.status === 'pendente') {
    const cancelRes = await cancelOrderSafely(order, actor.role, deps);
    if (!cancelRes.ok) return cancelRes;
  } else if (order.status !== 'cancelado') {
    return {
      ok: false,
      status: 409,
      message: 'Apenas pedidos pendentes sem pagamento ou cancelados podem ser excluídos.',
    };
  }

  if (actor.role === 'admin') {
    await d.deleteOrder(order);
    return { ok: true, mode: 'deleted' };
  }

  if (actor.role === 'buyer') {
    order.hiddenByBuyer = true;
    await d.saveOrder(order);
    return { ok: true, mode: 'hidden' };
  }

  if (actor.role === 'seller' && actor.sellerId) {
    const already = (order.hiddenBySellers ?? []).some((id) => String(id) === String(actor.sellerId));
    if (!already) {
      order.hiddenBySellers = [...(order.hiddenBySellers ?? []), new mongoose.Types.ObjectId(actor.sellerId)] as any;
      await d.saveOrder(order);
    }
    return { ok: true, mode: 'hidden' };
  }

  return { ok: false, status: 400, message: 'Ator inválido para exclusão.' };
}

/**
 * Sentinela de 30 min para pedidos do Checkout Único (`order.expiresAt <= now`):
 * cancela no gateway, devolve estoque à vitrine e marca `cancelledBy = 'expired'`.
 */
export async function cancelStaleUnifiedOrders(
  onCancelled?: (order: OrderDoc) => Promise<void> | void,
  deps?: LifecycleDeps,
): Promise<number> {
  const now = new Date();
  const orders = await Order.find({
    status: 'pendente',
    expiresAt: { $lte: now },
    channel: { $ne: 'manual' },
    'items.isAuction': { $ne: true },
  });
  let cancelled = 0;
  for (const order of orders) {
    const res = await cancelOrderSafely(order, 'expired', deps);
    if (res.ok) {
      cancelled += 1;
      if (onCancelled) await onCancelled(order);
    }
  }
  return cancelled;
}
