import crypto from 'node:crypto';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { config } from './config.js';

// Mesmo padrão do cloudinary.ts: "enabled" checado em tempo de execução, nunca derruba o boot da
// API — sem token configurado, as funções abaixo lançam e a rota que as chama devolve um 503
// limpo em vez de deixar o front quebrar.
export const mpEnabled = Boolean(config.mercadoPago.accessToken);
export const mpOAuthEnabled = Boolean(
  config.mercadoPago.clientId && config.mercadoPago.clientSecret && config.encryptionKey,
);

const platformClient = mpEnabled ? new MercadoPagoConfig({ accessToken: config.mercadoPago.accessToken }) : null;

function resolveClient(accessToken?: string): MercadoPagoConfig {
  if (accessToken) return new MercadoPagoConfig({ accessToken });
  if (!platformClient) throw new Error('Mercado Pago não configurado (defina MP_ACCESS_TOKEN).');
  return platformClient;
}

function getEncryptionKey(): Buffer {
  if (!config.encryptionKey) {
    throw new Error('ENCRYPTION_KEY não configurada para cifrar credenciais do Mercado Pago.');
  }
  return crypto.createHash('sha256').update(config.encryptionKey).digest();
}

export function encryptMpToken(plain: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptMpToken(encoded: string): string {
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de token criptografado inválido.');
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(parts[1]!, 'hex');
  const tag = Buffer.from(parts[2]!, 'hex');
  const data = Buffer.from(parts[3]!, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function buildSellerOAuthUrl(state: string): string {
  if (!mpOAuthEnabled) throw new Error('OAuth do Mercado Pago não configurado.');
  const params = new URLSearchParams({
    client_id: config.mercadoPago.clientId,
    response_type: 'code',
    platform_id: 'mp',
    state,
    redirect_uri: config.mercadoPago.oauthRedirectUri,
  });
  return `https://auth.mercadopago.com.br/authorization?${params.toString()}`;
}

export type MpOAuthTokens = {
  accessToken: string;
  refreshToken: string;
  userId: string;
  expiresAt: Date;
};

async function postMpOAuth(body: Record<string, string>): Promise<MpOAuthTokens> {
  if (!mpOAuthEnabled) throw new Error('OAuth do Mercado Pago não configurado.');
  const res = await fetch('https://api.mercadopago.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    user_id?: string | number;
    expires_in?: number;
    message?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token || !json.refresh_token) {
    throw new Error(json.error_description || json.message || 'Falha na autenticação OAuth do Mercado Pago.');
  }
  const expiresInSec = Number(json.expires_in) || 15552000; // 180 dias padrão MP
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    userId: json.user_id != null ? String(json.user_id) : '',
    expiresAt: new Date(Date.now() + expiresInSec * 1000),
  };
}

export function exchangeSellerOAuthCode(code: string): Promise<MpOAuthTokens> {
  return postMpOAuth({
    client_id: config.mercadoPago.clientId,
    client_secret: config.mercadoPago.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.mercadoPago.oauthRedirectUri,
  });
}

export function refreshSellerOAuthToken(refreshToken: string): Promise<MpOAuthTokens> {
  return postMpOAuth({
    client_id: config.mercadoPago.clientId,
    client_secret: config.mercadoPago.clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
}

function buildWebhookUrl(webhookSellerId?: string): string {
  const base = `${config.apiUrl.replace(/\/+$/, '')}/api/payments/mp/webhook`;
  return webhookSellerId ? `${base}?sellerId=${encodeURIComponent(webhookSellerId)}` : base;
}

export async function createOfficialPreference(order: {
  id: string;
  // "<orderId>:<sellerId>" — um pedido pode ter mais de um grupo pago via Mercado Pago (loja
  // oficial + produto lacrado ou lojista com MP conectado no mesmo carrinho).
  externalReference: string;
  items: { name: string; price: number; qty: number }[];
  payerEmail?: string;
  payerName?: string;
  accessToken?: string;
  webhookSellerId?: string;
}): Promise<{ preferenceId: string; initPoint: string }> {
  const mp = resolveClient(order.accessToken);
  const preference = new Preference(mp);
  const result = await preference.create({
    body: {
      items: order.items.map((item, i) => ({
        id: `${order.id}-${i}`,
        title: item.name,
        quantity: item.qty,
        unit_price: item.price,
        currency_id: 'BRL',
      })),
      ...(order.payerEmail ? { payer: { email: order.payerEmail, ...(order.payerName ? { name: order.payerName } : {}) } } : {}),
      external_reference: order.externalReference,
      back_urls: {
        success: `${config.siteUrl}/pedido/${order.id}`,
        pending: `${config.siteUrl}/pedido/${order.id}`,
        failure: `${config.siteUrl}/pedido/${order.id}`,
      },
      auto_return: 'approved',
      notification_url: buildWebhookUrl(order.webhookSellerId),
    },
  });
  if (!result.id || !result.init_point) throw new Error('Mercado Pago não devolveu uma preference válida.');
  return { preferenceId: result.id, initPoint: result.init_point };
}

/**
 * Pix via Mercado Pago, "Checkout Transparente": chama a API de Payments direto com
 * `payment_method_id: 'pix'` e devolve o QR Code pronto — o comprador nunca sai do nosso site
 * (diferente de createOfficialPreference, que redireciona pra tela hospedada do Checkout Pro).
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
  accessToken?: string;
  webhookSellerId?: string;
}): Promise<{ paymentId: string; qrCode: string; expiresAt: string }> {
  const mp = resolveClient(order.accessToken);
  const payment = new Payment(mp);
  const ttlMinutes = Math.max(15, Math.min(order.expirationMinutes ?? 30, 48 * 60));
  const expiresAt = new Date(Date.now() + ttlMinutes * 1000 * 60).toISOString();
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
      notification_url: buildWebhookUrl(order.webhookSellerId),
    },
  });
  const qrCode = result.point_of_interaction?.transaction_data?.qr_code;
  if (!result.id || !qrCode) throw new Error('Mercado Pago não devolveu o QR Code do Pix.');
  return { paymentId: String(result.id), qrCode, expiresAt };
}

/** Algum pagamento desse grupo ainda pode virar (ou já virou) dinheiro? */
export async function hasOpenOrApprovedPayment(externalReference: string, accessToken?: string): Promise<boolean> {
  const mp = resolveClient(accessToken);
  const result = await new Payment(mp).search({ options: { external_reference: externalReference } });
  return (result.results ?? []).some((p) => ['pending', 'in_process', 'authorized', 'approved'].includes(p.status ?? ''));
}

export async function fetchPayment(
  paymentId: string,
  accessToken?: string,
): Promise<{ id: string; status: string; externalReference?: string }> {
  const mp = resolveClient(accessToken);
  const payment = new Payment(mp);
  const result = await payment.get({ id: paymentId });
  return { id: String(result.id), status: result.status ?? '', externalReference: result.external_reference };
}
