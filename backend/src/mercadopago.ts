import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { config } from './config.js';

// Mesmo padrão do cloudinary.ts: "enabled" checado em tempo de execução, nunca derruba o boot da
// API — sem token configurado, as funções abaixo lançam e a rota que as chama devolve um 503
// limpo em vez de deixar o front quebrar.
export const mpEnabled = Boolean(config.mercadoPago.accessToken);
const client = mpEnabled ? new MercadoPagoConfig({ accessToken: config.mercadoPago.accessToken }) : null;

export async function createOfficialPreference(order: {
  id: string;
  // "<orderId>:<sellerId>" — um pedido pode ter mais de um grupo pago via Mercado Pago (loja
  // oficial + produto lacrado de outro vendedor no mesmo carrinho), então só o id do pedido não
  // basta pra identificar qual grupo esse pagamento específico cobre (ver webhook em payments.ts).
  externalReference: string;
  items: { name: string; price: number; qty: number }[];
}): Promise<{ preferenceId: string; initPoint: string }> {
  if (!client) throw new Error('Mercado Pago não configurado (defina MP_ACCESS_TOKEN).');
  const preference = new Preference(client);
  const result = await preference.create({
    body: {
      items: order.items.map((item, i) => ({
        id: `${order.id}-${i}`,
        title: item.name,
        quantity: item.qty,
        unit_price: item.price,
        currency_id: 'BRL',
      })),
      external_reference: order.externalReference,
      back_urls: {
        success: `${config.siteUrl}/pedido/${order.id}`,
        pending: `${config.siteUrl}/pedido/${order.id}`,
        failure: `${config.siteUrl}/pedido/${order.id}`,
      },
      auto_return: 'approved',
      notification_url: `${config.apiUrl}/api/payments/mp/webhook`,
    },
  });
  if (!result.id || !result.init_point) throw new Error('Mercado Pago não devolveu uma preference válida.');
  return { preferenceId: result.id, initPoint: result.init_point };
}

/**
 * Pix via Mercado Pago, "Checkout Transparente": chama a API de Payments direto com
 * `payment_method_id: 'pix'` e devolve o QR Code pronto — o comprador nunca sai do nosso site
 * (diferente de createOfficialPreference, que redireciona pra tela hospedada do Checkout Pro).
 * Essa chamada direta sempre oferece Pix, independente do que a tela hospedada decidiria mostrar.
 */
export async function createPixPayment(order: {
  externalReference: string;
  amount: number;
  description: string;
  payerEmail: string;
  payerFirstName: string;
  payerLastName: string;
  payerCpf: string;
  expirationMinutes?: number;
  expiresAt?: Date;
}): Promise<{ paymentId: string; qrCode: string; expiresAt: string }> {
  if (!client) throw new Error('Mercado Pago não configurado (defina MP_ACCESS_TOKEN).');
  const payment = new Payment(client);
  const ttlMinutes = Math.max(15, Math.min(order.expirationMinutes ?? 30, 48 * 60));
  const expiresAt = order.expiresAt
    ? order.expiresAt.toISOString()
    : new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
  const result = await payment.create({
    body: {
      transaction_amount: Math.round(order.amount * 100) / 100,
      description: order.description,
      payment_method_id: 'pix',
      date_of_expiration: expiresAt,
      payer: {
        email: order.payerEmail,
        first_name: order.payerFirstName,
        last_name: order.payerLastName,
        identification: { type: 'CPF', number: order.payerCpf.replace(/\D/g, '') },
      },
      external_reference: order.externalReference,
      notification_url: `${config.apiUrl}/api/payments/mp/webhook`,
    },
  });
  const qrCode = result.point_of_interaction?.transaction_data?.qr_code;
  if (!result.id || !qrCode) throw new Error('Mercado Pago não devolveu o QR Code do Pix.');
  return { paymentId: String(result.id), qrCode, expiresAt };
}

/**
 * Cancela um pagamento pendente (ex.: QR Pix ainda não pago) diretamente no Mercado Pago para que
 * o banco recuse qualquer tentativa tardia de pagamento após desistência/cancelamento do pedido.
 * Retorna `true` se foi cancelado ou já estava inativo/expirado; `false` se já estiver aprovado
 * ou se o gateway falhar de forma inesperada.
 */
export async function cancelPendingPayment(paymentId: string): Promise<boolean> {
  if (!client || !paymentId) return false;
  try {
    const payment = new Payment(client);
    await payment.cancel({ id: paymentId });
    return true;
  } catch (err) {
    try {
      const current = await fetchPayment(paymentId);
      if (['cancelled', 'rejected', 'refunded', 'charged_back'].includes(current.status)) return true;
      if (['approved', 'in_process', 'authorized'].includes(current.status)) return false;
    } catch {
      // Se nem a consulta respondeu, loga e retorna false por segurança.
    }
    console.error(`[mercadopago] Falha ao cancelar pagamento ${paymentId}:`, (err as Error).message ?? err);
    return false;
  }
}

/** Algum pagamento desse grupo ainda pode virar (ou já virou) dinheiro? Boleto esperando
 * compensação, cartão em análise, ou aprovado com webhook perdido — nesses casos o pedido NÃO pode
 * ser cancelado por falta de pagamento (ver cancelStaleMercadoPagoOrders em index.ts). */
export async function hasOpenOrApprovedPayment(externalReference: string): Promise<boolean> {
  if (!client) throw new Error('Mercado Pago não configurado (defina MP_ACCESS_TOKEN).');
  const result = await new Payment(client).search({ options: { external_reference: externalReference } });
  return (result.results ?? []).some((p) => ['pending', 'in_process', 'authorized', 'approved'].includes(p.status ?? ''));
}

export async function fetchPayment(paymentId: string): Promise<{ id: string; status: string; externalReference?: string }> {
  if (!client) throw new Error('Mercado Pago não configurado (defina MP_ACCESS_TOKEN).');
  const payment = new Payment(client);
  const result = await payment.get({ id: paymentId });
  return { id: String(result.id), status: result.status ?? '', externalReference: result.external_reference };
}
