import type { Types } from 'mongoose';
import type { CouponType } from './data.js';
import { Coupon, Order, type CouponDoc } from './models.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

export const normalizeCouponCode = (code: string) => code.trim().toUpperCase();

export type CouponRule = { type: CouponType; value: number };

/**
 * Quanto o cupom abate, olhando só a fatia da loja oficial do carrinho: o dinheiro dela já é da
 * plataforma (ver commission.ts/payments.ts), então o desconto nunca reduz o que um vendedor
 * terceiro recebe. "frete_gratis" zera só a parte do frete que caberia à loja oficial.
 */
export function computeCouponDiscount(
  rule: CouponRule,
  official: { subtotal: number; deliveryShare: number },
): { itemsDiscount: number; shippingDiscount: number } {
  if (rule.type === 'frete_gratis') return { itemsDiscount: 0, shippingDiscount: round2(official.deliveryShare) };
  const raw = rule.type === 'percentual' ? (official.subtotal * Math.min(rule.value, 100)) / 100 : rule.value;
  return { itemsDiscount: round2(Math.max(0, Math.min(raw, official.subtotal))), shippingDiscount: 0 };
}

/** Reparte `total` entre os grupos proporcionalmente a `weights`, sem passar do teto de cada um;
 * a sobra de arredondamento vai pro maior grupo (mesma regra do rateio de frete no checkout). */
export function splitProportionally(total: number, weights: number[]): number[] {
  const sum = weights.reduce((n, w) => n + w, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const parts = weights.map((w) => round2((total * w) / sum));
  const gap = round2(total - round2(parts.reduce((n, p) => n + p, 0)));
  if (gap !== 0) {
    let biggest = 0;
    for (let k = 1; k < weights.length; k++) if (weights[k]! > weights[biggest]!) biggest = k;
    parts[biggest] = round2(parts[biggest]! + gap);
  }
  return parts;
}

export type CouponCheck = { ok: true; coupon: CouponDoc } | { ok: false; message: string; pendingOrderId?: string };

/** Regras que não dependem de quais itens são da loja oficial: ativo, validade, mínimo e limites.
 * Usos contam pedidos não cancelados — cancelar um pedido devolve o uso sozinho. */
// shortcut: contagem sem lock — dois checkouts simultâneos podem passar 1 uso do limite. Aceitável
// pra campanha manual; se virar "relâmpago" com limite apertado, trocar por contador atômico.
export async function checkCoupon(code: string, buyerId: Types.ObjectId, subtotal: number, now = new Date()): Promise<CouponCheck> {
  const coupon = await Coupon.findOne({ code: normalizeCouponCode(code) });
  if (!coupon || !coupon.active) return { ok: false, message: 'Cupom inválido ou inativo' };
  if (coupon.startsAt && now < coupon.startsAt) return { ok: false, message: 'Este cupom ainda não está valendo' };
  if (coupon.endsAt && now > coupon.endsAt) return { ok: false, message: 'Este cupom expirou' };
  if (coupon.minOrderValue > 0 && subtotal < coupon.minOrderValue) {
    return { ok: false, message: `Este cupom vale para pedidos a partir de R$ ${coupon.minOrderValue.toFixed(2).replace('.', ',')}` };
  }
  const used = { couponCode: coupon.code, status: { $ne: 'cancelado' as const } };
  if (coupon.usageLimit != null && (await Order.countDocuments(used)) >= coupon.usageLimit) {
    return { ok: false, message: 'Este cupom já atingiu o limite de usos' };
  }
  if (coupon.usageLimitPerUser != null && (await Order.countDocuments({ ...used, buyer: buyerId })) >= coupon.usageLimitPerUser) {
    // Uso "gasto" num pedido ainda não pago: aponta o pedido em vez de um "já usou" seco — o
    // comprador pode pagar por lá (o desconto continua) ou esperar o cancelamento automático.
    const pending = await Order.findOne({ couponCode: coupon.code, buyer: buyerId, status: 'pendente' }, '_id').sort({ createdAt: -1 });
    if (pending) {
      return {
        ok: false,
        message: `Você já tem o pedido #${String(pending._id).slice(-6).toUpperCase()} com este cupom esperando pagamento. Finalize o pagamento por lá — o desconto continua valendo.`,
        pendingOrderId: String(pending._id),
      };
    }
    return { ok: false, message: 'Você já usou este cupom o máximo de vezes permitido' };
  }
  return { ok: true, coupon };
}

export const NOT_ELIGIBLE_MESSAGE = 'Este cupom vale só para produtos vendidos pela loja oficial Itacaré TCG';
export const FREE_SHIPPING_NOT_APPLICABLE = 'O frete dos itens da loja oficial já está grátis neste pedido';

/** Desconto final ou o motivo de não aplicar (nada da loja oficial no carrinho, frete já zerado). */
export function resolveCouponDiscount(
  rule: CouponRule,
  official: { subtotal: number; deliveryShare: number },
): { ok: true; itemsDiscount: number; shippingDiscount: number } | { ok: false; message: string } {
  if (official.subtotal <= 0) return { ok: false, message: NOT_ELIGIBLE_MESSAGE };
  const d = computeCouponDiscount(rule, official);
  if (d.itemsDiscount + d.shippingDiscount <= 0) {
    return { ok: false, message: rule.type === 'frete_gratis' ? FREE_SHIPPING_NOT_APPLICABLE : 'Este cupom não gera desconto neste pedido' };
  }
  return { ok: true, ...d };
}
