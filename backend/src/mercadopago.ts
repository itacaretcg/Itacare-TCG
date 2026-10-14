import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { config } from './config.js';

// Mesmo padrão do cloudinary.ts: "enabled" checado em tempo de execução, nunca derruba o boot da
// API — sem token configurado, as funções abaixo lançam e a rota que as chama devolve um 503
// limpo em vez de deixar o front quebrar.
export const mpEnabled = Boolean(config.mercadoPago.accessToken);
const client = mpEnabled ? new MercadoPagoConfig({ accessToken: config.mercadoPago.accessToken }) : null;

export async function createOfficialPreference(order: {
  id: string;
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
      external_reference: order.id,
      back_urls: {
        success: `${config.siteUrl}/pedido/${order.id}`,
        pending: `${config.siteUrl}/pedido/${order.id}`,
        failure: `${config.siteUrl}/pedido/${order.id}`,
      },
      auto_return: 'approved',
      notification_url: `${config.siteUrl}/api/payments/mp/webhook`,
    },
  });
  if (!result.id || !result.init_point) throw new Error('Mercado Pago não devolveu uma preference válida.');
  return { preferenceId: result.id, initPoint: result.init_point };
}

export async function fetchPayment(paymentId: string): Promise<{ id: string; status: string; externalReference?: string }> {
  if (!client) throw new Error('Mercado Pago não configurado (defina MP_ACCESS_TOKEN).');
  const payment = new Payment(client);
  const result = await payment.get({ id: paymentId });
  return { id: String(result.id), status: result.status ?? '', externalReference: result.external_reference };
}
