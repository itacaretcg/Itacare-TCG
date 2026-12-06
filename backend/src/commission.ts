import type { Category } from './data.js';
import { CommissionLedgerEntry, Notification, Order, Seller, User, type OrderDoc } from './models.js';
import { mails } from './mail.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

// Carta avulsa e deck ficam de fora da cobrança — ver decisão do dono do site: carta avulsa
// sempre livre de taxa (diferencial contra TCGplayer/Cardmarket, que cobram até de carta
// avulsa); produto lacrado e deck pagam, porque é onde o "scalper"/revendedor ganha margem.
export const FEE_CATEGORIES: Category[] = ['booster', 'box', 'acessorio', 'deck', 'set'];
export const isFeeCategory = (c: Category) => (FEE_CATEGORIES as string[]).includes(c);

/** Comissão decrescente por volume (unidades de produto lacrado/deck já entregues, soma
 * vitalícia do vendedor) — mesmo modelo usado por LigaSegura/MyPcards: começa em 10%, cai
 * 1 ponto a cada degrau, piso de 5%. Loja oficial não entra nessa conta (não paga comissão). */
const TIERS: { minUnits: number; rate: number }[] = [
  { minUnits: 0, rate: 0.1 },
  { minUnits: 10, rate: 0.09 },
  { minUnits: 25, rate: 0.08 },
  { minUnits: 50, rate: 0.07 },
  { minUnits: 100, rate: 0.06 },
  { minUnits: 200, rate: 0.05 },
];

export type CommissionTier = {
  rate: number;
  unitsForCurrent: number;
  nextTierAt: number | null;
  nextRate: number | null;
};

export function commissionTierForUnits(units: number): CommissionTier {
  let current = TIERS[0]!;
  for (const t of TIERS) if (units >= t.minUnits) current = t;
  const next = TIERS.find((t) => t.minUnits > current.minUnits);
  return { rate: current.rate, unitsForCurrent: current.minUnits, nextTierAt: next?.minUnits ?? null, nextRate: next?.rate ?? null };
}

export type ResolvedSellerCommission = CommissionTier & { isCustom: boolean };

export function resolveSellerCommission(seller: {
  feeUnitsSold: number;
  customCommissionRate?: number | null;
}): ResolvedSellerCommission {
  if (typeof seller.customCommissionRate === 'number' && Number.isFinite(seller.customCommissionRate)) {
    const clamped = Math.min(1, Math.max(0, Math.round(seller.customCommissionRate * 10000) / 10000));
    return {
      rate: clamped,
      isCustom: true,
      unitsForCurrent: seller.feeUnitsSold,
      nextTierAt: null,
      nextRate: null,
    };
  }
  return { ...commissionTierForUnits(seller.feeUnitsSold), isCustom: false };
}

/**
 * Libera o saldo de UM grupo de pagamento (produto lacrado/deck de vendedor comum), descontando
 * a comissão e gravando o extrato — só quando as duas condições já aconteceram: o Mercado Pago
 * confirmou o pagamento (group.status === 'pago') e o pedido foi marcado como entregue.
 * Essas duas coisas podem acontecer em qualquer ordem (confirmação de pagamento pode demorar mais
 * que a entrega, ou o contrário) — por isso isso é chamado tanto do webhook do Mercado Pago
 * (payments.ts) quanto de PATCH /api/admin/orders/:id (index.ts), e `group.released` garante que
 * só processa uma vez, não importa qual dos dois dispara primeiro.
 */
export async function releasePaymentGroupCommission(order: OrderDoc, group: OrderDoc['paymentGroups'][number]) {
  if (group.method !== 'mercadopago' || group.status !== 'pago' || group.released) return;
  const seller = await Seller.findById(group.seller);
  if (!seller || seller.isOfficial) {
    group.released = true; // loja oficial: dinheiro já é da própria plataforma, nada a liberar.
    return;
  }

  const feeItems = order.items.filter(
    (it) => String(it.seller) === String(group.seller) && (isFeeCategory(it.category as Category) || Boolean((it as any).isAuction)),
  );
  const tier = resolveSellerCommission(seller);

  let totalCommission = 0;
  for (const it of feeItems) {
    const isAuction = Boolean((it as any).isAuction);
    const rate = isAuction ? Number((it as any).auctionFeeRate ?? 0.05) : tier.rate;
    const grossAmount = round2(it.price * it.qty);
    const commissionAmount = round2(grossAmount * rate);
    totalCommission = round2(totalCommission + commissionAmount);
    await CommissionLedgerEntry.create({
      seller: group.seller,
      order: order._id,
      product: it.product,
      productName: it.name,
      category: isAuction ? 'leilao' : it.category,
      qty: it.qty,
      grossAmount,
      ratePercent: rate,
      commissionAmount,
    });
  }

  const feeUnits = feeItems.reduce((n, it) => n + it.qty, 0);
  const netReleased = round2(group.amount - totalCommission);
  await Seller.updateOne(
    { _id: group.seller },
    { $inc: { balancePending: -group.amount, balanceAvailable: netReleased, feeUnitsSold: feeUnits } },
  );
  group.released = true;
}

/** Avança o pedido de "pendente" pra "confirmado" sozinho quando TODOS os grupos de pagamento
 * já estão pagos — o resto do fluxo ("a caminho"/"entregue") continua manual, porque depende de
 * despacho real. Chamado tanto do webhook do Mercado Pago (payments.ts) quanto da confirmação
 * manual de Pix direto (index.ts), sempre antes do `order.save()` de cada um. */
export function maybeConfirmOrder(order: OrderDoc) {
  if (order.status !== 'pendente') return;
  if (order.paymentGroups.every((g) => g.status === 'pago')) order.status = 'confirmado';
}

/** Avança "confirmado" pra "a caminho" sozinho quando TODOS os grupos do pedido já foram
 * POSTADOS de verdade (`postedAt`, confirmado pelo vendedor — ver PATCH .../payment-groups/posted
 * em index.ts). Não usa `shippedAt` (isso é só a etiqueta ter sido comprada, que pode acontecer
 * dias antes do vendedor realmente ir à agência) — "a caminho" só reflete o pacote tendo saído de
 * fato. Entregas sem Correios (retirada/entrega local em Itacaré) nunca setam `postedAt`, então
 * nunca avançam por aqui — ficam manuais no admin, como sempre foram. Chamado do endpoint de
 * marcar como postado (index.ts), antes do `order.save()`. */
export function maybeShipOrder(order: OrderDoc) {
  if (order.status !== 'confirmado') return;
  if (order.paymentGroups.every((g) => g.postedAt)) order.status = 'a_caminho';
}

/** Chamado pra todo o pedido quando ele é marcado como entregue — libera todos os grupos que já
 * estão pagos (os ainda não pagos ficam pra quando o webhook confirmar, ver releasePaymentGroupCommission). */
export async function releaseDeliveredOrderGroups(order: OrderDoc) {
  for (const group of order.paymentGroups) await releasePaymentGroupCommission(order, group);
  await order.save();
}

// Rede de segurança: se o comprador nunca confirmar/o admin esquecer de marcar como entregue, o
// vendedor não fica refém disso pra sempre — mesmo modelo da LigaSegura (libera sozinho depois de
// um prazo). Só libera grupos cujo pagamento já foi confirmado (nunca libera dinheiro que nunca
// chegou) e nunca muda o status do pedido — só o saldo.
const SAFETY_NET_DAYS = 15;

export async function releaseOverdueOrders(): Promise<{ ordersChecked: number; groupsReleased: number }> {
  const cutoff = new Date(Date.now() - SAFETY_NET_DAYS * 24 * 60 * 60 * 1000);
  const orders = await Order.find({
    status: { $nin: ['entregue', 'cancelado'] },
    createdAt: { $lte: cutoff },
    paymentGroups: { $elemMatch: { method: 'mercadopago', status: 'pago', released: false } },
  });
  let groupsReleased = 0;
  for (const order of orders) {
    for (const group of order.paymentGroups) {
      if (group.method !== 'mercadopago' || group.status !== 'pago' || group.released) continue;
      await releasePaymentGroupCommission(order, group);
      groupsReleased += 1;
    }
    await order.save();
  }
  return { ordersChecked: orders.length, groupsReleased };
}

// Rede de segurança da ENTREGA (diferente da de cima, que só cobre o saldo): se o comprador nunca
// confirmar "recebi, sem problemas" depois que o vendedor postou, o pedido ficaria preso em
// "a caminho" pra sempre — aqui ele vira "entregue" sozinho depois do mesmo prazo de
// SAFETY_NET_DAYS contado da data de postagem real (`postedAt`, não da criação do pedido nem da
// compra da etiqueta). Usa o `postedAt` mais recente entre os grupos; sem nenhum `postedAt`
// (pedido que foi pra "a caminho" manualmente, ex. entrega local sem Correios), cai pra
// `updatedAt` como aproximação.
export async function autoConfirmOverdueDeliveries(): Promise<{ ordersConfirmed: number }> {
  const cutoff = Date.now() - SAFETY_NET_DAYS * 24 * 60 * 60 * 1000;
  const orders = await Order.find({ status: 'a_caminho' });
  let ordersConfirmed = 0;
  for (const order of orders) {
    const postedDates = order.paymentGroups.map((g) => g.postedAt?.getTime()).filter((t): t is number => !!t);
    const postedAt = postedDates.length ? Math.max(...postedDates) : order.updatedAt.getTime();
    if (postedAt > cutoff) continue;
    order.status = 'entregue';
    await releaseDeliveredOrderGroups(order);
    if (order.buyer) {
      await Notification.create({
        user: order.buyer,
        icon: '⭐',
        title: 'Pedido entregue — avalie sua compra!',
        body: `Seu pedido #${String(order._id).slice(-6).toUpperCase()} foi concluído como entregue. Avalie o vendedor e ajude a comunidade.`,
        link: `/pedido/${order._id}`,
      }).catch(() => undefined);
      const buyer = await User.findById(order.buyer, 'name email').lean();
      if (buyer?.email) {
        void mails.orderDelivered(buyer.email, buyer.name, { id: String(order._id) });
      }
    }
    ordersConfirmed += 1;
  }
  return { ordersConfirmed };
}
