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

export const SELLER_DELIVERY_RELEASE_DAYS = 5;

export function isGroupDisputed(group: { disputedAt?: Date | null; disputeResolvedAt?: Date | null }): boolean {
  return Boolean(group.disputedAt && !group.disputeResolvedAt);
}

export interface ReleaseGroupDeps {
  claimGroupRelease?: (orderId: unknown, sellerId: unknown) => Promise<boolean>;
  findSeller?: (sellerId: unknown) => Promise<{
    _id: unknown;
    isOfficial?: boolean;
    feeUnitsSold: number;
    customCommissionRate?: number | null;
  } | null>;
  createLedgerEntry?: (entry: {
    seller: unknown;
    order: unknown;
    product: unknown;
    productName: string;
    category: string;
    qty: number;
    grossAmount: number;
    ratePercent: number;
    commissionAmount: number;
  }) => Promise<unknown>;
  creditSellerBalance?: (sellerId: unknown, grossAmount: number, netReleased: number, feeUnits: number) => Promise<unknown>;
}

/**
 * Libera o saldo de UM grupo de pagamento, descontando a comissão apenas nos itens tarifados
 * (cartas avulsas = 0% de comissão) e gravando o extrato — com trava atômica no MongoDB
 * (`released: false -> true`) para impedir crédito duplicado em chamadas concorrentes.
 */
export async function releasePaymentGroupCommission(
  order: OrderDoc,
  group: OrderDoc['paymentGroups'][number],
  deps?: ReleaseGroupDeps,
) {
  if (group.method !== 'mercadopago' || group.status !== 'pago' || group.released) return;

  const claimGroupRelease =
    deps?.claimGroupRelease ??
    (async (orderId: unknown, sellerId: unknown) => {
      const updated = await Order.findOneAndUpdate(
        {
          _id: orderId,
          paymentGroups: { $elemMatch: { seller: sellerId, status: 'pago', released: false } },
        },
        { $set: { 'paymentGroups.$.released': true } },
        { returnDocument: 'after' },
      );
      return Boolean(updated);
    });

  const claimed = await claimGroupRelease(order._id, group.seller);
  if (!claimed) {
    group.released = true;
    return;
  }

  const findSeller = deps?.findSeller ?? ((id: unknown) => Seller.findById(id));
  const createLedgerEntry = deps?.createLedgerEntry ?? ((entry) => CommissionLedgerEntry.create(entry as any));
  const creditSellerBalance =
    deps?.creditSellerBalance ??
    ((sellerId: unknown, gross: number, net: number, units: number) =>
      Seller.updateOne(
        { _id: sellerId },
        { $inc: { balancePending: -gross, balanceAvailable: net, feeUnitsSold: units } },
      ));

  const seller = await findSeller(group.seller);
  if (!seller || seller.isOfficial) {
    group.released = true;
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
    await createLedgerEntry({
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
  await creditSellerBalance(group.seller, group.amount, netReleased, feeUnits);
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

export interface AutoReleaseDeps {
  findCandidateOrders?: (cutoff: Date) => Promise<OrderDoc[]>;
  releaseGroup?: (order: OrderDoc, group: OrderDoc['paymentGroups'][number]) => Promise<void>;
  notifyAutoReleased?: (order: OrderDoc, group: OrderDoc['paymentGroups'][number]) => Promise<void>;
}

/**
 * Sentinela de Escrow (5 dias): quando o vendedor marcou a entrega (`sellerDeliveredAt`), se o
 * comprador não confirmou nem abriu disputa em 5 dias, libera o saldo daquele vendedor
 * automaticamente. Se todos os grupos do pedido foram liberados, avança o pedido para `entregue`.
 */
export async function autoReleaseDeliveredGroups(
  deps?: AutoReleaseDeps,
): Promise<{ ordersChecked: number; groupsReleased: number }> {
  const cutoff = new Date(Date.now() - SELLER_DELIVERY_RELEASE_DAYS * 24 * 60 * 60 * 1000);
  const findCandidateOrders =
    deps?.findCandidateOrders ??
    ((cut: Date) =>
      Order.find({
        status: { $nin: ['cancelado'] },
        paymentGroups: {
          $elemMatch: {
            method: 'mercadopago',
            status: 'pago',
            released: false,
            sellerDeliveredAt: { $lte: cut },
          },
        },
      }));
  const releaseGroup = deps?.releaseGroup ?? ((o, g) => releasePaymentGroupCommission(o, g));

  const orders = await findCandidateOrders(cutoff);
  let groupsReleased = 0;

  for (const order of orders) {
    let touched = false;
    for (const group of order.paymentGroups) {
      if (group.method !== 'mercadopago' || group.status !== 'pago' || group.released) continue;
      if (!group.sellerDeliveredAt || new Date(group.sellerDeliveredAt).getTime() > cutoff.getTime()) continue;
      if (isGroupDisputed(group)) continue;

      await releaseGroup(order, group);
      groupsReleased += 1;
      touched = true;

      if (deps?.notifyAutoReleased) {
        await deps.notifyAutoReleased(order, group);
      } else {
        const seller = await Seller.findById(group.seller, 'userId name').lean();
        if (seller?.userId) {
          await Notification.create({
            user: seller.userId,
            icon: '💸',
            title: 'Saldo liberado para saque!',
            body: `O prazo de ${SELLER_DELIVERY_RELEASE_DAYS} dias após a entrega do pedido #${String(order._id).slice(-6).toUpperCase()} venceu sem contestação. Seu saldo já está disponível para saque.`,
            link: '/painel',
          }).catch(() => undefined);
        }
      }
    }

    if (touched) {
      if (order.status !== 'entregue' && order.paymentGroups.every((g) => g.released || g.method === 'pix_direto')) {
        order.status = 'entregue';
      }
      await order.save();
    }
  }

  return { ordersChecked: orders.length, groupsReleased };
}

// Rede de segurança: se o comprador nunca confirmar/o admin esquecer de marcar como entregue, o
// vendedor não fica refém disso pra sempre — mesmo modelo da LigaSegura (libera sozinho depois de
// um prazo). Só libera grupos cujo pagamento já foi confirmado e sem disputa aberta.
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
      if (isGroupDisputed(group)) continue;
      await releasePaymentGroupCommission(order, group);
      groupsReleased += 1;
    }
    await order.save();
  }
  return { ordersChecked: orders.length, groupsReleased };
}

export async function autoConfirmOverdueDeliveries(): Promise<{ ordersConfirmed: number }> {
  const cutoff = Date.now() - SAFETY_NET_DAYS * 24 * 60 * 60 * 1000;
  const orders = await Order.find({ status: 'a_caminho' });
  let ordersConfirmed = 0;
  for (const order of orders) {
    if (order.paymentGroups.some((g) => isGroupDisputed(g))) continue;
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
