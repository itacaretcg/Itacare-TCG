// Frete pelos Correios via Melhor Envio — agregador gratuito que fala com os Correios por baixo,
// sem precisar de contrato/cartão de postagem próprio (ver painel admin, aba Configurações, pra
// colar o token e o endereço de origem). Dois níveis de uso, bem diferentes na API deles:
//   1. Cotação (quoteCorreios) — só CEP de origem/destino, não custa nada, não compra nada.
//   2. Comprar o frete de verdade (buyShippingLabel) — exige endereço completo dos dois lados,
//      debita da carteira do Melhor Envio e devolve etiqueta + código de rastreio. Ver
//      docs/entrega-correios.md pro fluxo completo explicado.
import { config } from './config.js';

const onlyDigits = (s: string) => s.replace(/\D/g, '');

const MELHOR_ENVIO_UA = process.env.MELHOR_ENVIO_USER_AGENT || `Itacare TCG (${config.brevo.senderEmail || 'contato@itacaretcg.com.br'})`;

export type PackageItem = { category: string; qty: number };
type PackageSpec = { height: number; width: number; length: number; weight: number };

// Peso/tamanho típico por categoria — até existir medida real por produto, é a melhor estimativa
// sem dar trabalho de cadastro extra pro vendedor. Ajustável aqui se o perfil de venda mudar.
// Dimensões em cm, peso em kg. Os valores de "single"/"booster" mantêm o tamanho mínimo que a
// Correios costuma aceitar pra um envelope pequeno — não dá pra descer mais que isso.
const CATEGORY_PACKAGE: Record<string, PackageSpec> = {
  single: { height: 4, width: 12, length: 16, weight: 0.02 },
  booster: { height: 4, width: 12, length: 16, weight: 0.06 },
  deck: { height: 5, width: 13, length: 18, weight: 0.25 },
  acessorio: { height: 5, width: 15, length: 20, weight: 0.2 },
  box: { height: 13, width: 16, length: 22, weight: 0.7 },
};
// Ordem de "quão grande é a caixa" — quando o carrinho mistura categorias, assume que tudo cabe
// junto na caixa da categoria mais graúda presente (ex.: box + single = cabe na caixa de box).
const CATEGORY_RANK: Record<string, number> = { single: 0, booster: 1, deck: 2, acessorio: 3, box: 4 };

/** Pacote pra cotar/comprar frete de um carrinho ou grupo de itens — peso é a soma real de tudo;
 * tamanho é o da maior categoria presente (não soma dimensão, assume que empacota junto). */
export function packageForItems(items: PackageItem[]): PackageSpec {
  if (items.length === 0) return CATEGORY_PACKAGE.single!;
  let weight = 0;
  let biggest = items[0]!.category;
  for (const it of items) {
    const spec = CATEGORY_PACKAGE[it.category] ?? CATEGORY_PACKAGE.single!;
    weight += spec.weight * it.qty;
    if ((CATEGORY_RANK[it.category] ?? 0) > (CATEGORY_RANK[biggest] ?? 0)) biggest = it.category;
  }
  const dims = CATEGORY_PACKAGE[biggest] ?? CATEGORY_PACKAGE.single!;
  return { height: dims.height, width: dims.width, length: dims.length, weight: Math.max(weight, 0.05) };
}

const baseUrl = (sandbox: boolean) => (sandbox ? 'https://sandbox.melhorenvio.com.br' : 'https://melhorenvio.com.br');

type RawService = { id: number; name: string; price: string; delivery_time: number; error?: string };

async function fetchQuotes(base: string, token: string, fromZip: string, toZip: string, pkg: PackageSpec): Promise<RawService[]> {
  const res = await fetch(`${base}/api/v2/me/shipment/calculate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': MELHOR_ENVIO_UA,
    },
    body: JSON.stringify({ from: { postal_code: onlyDigits(fromZip) }, to: { postal_code: onlyDigits(toZip) }, package: pkg }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Cotação falhou (${res.status})`);
  return res.json();
}

export type CorreiosQuote = { price: number; days: number; serviceName: string };

/** Só estima preço/prazo — usada pela calculadora do carrinho e pelo checkout. Nunca lança: erro
 * ou indisponibilidade vira `null`, e quem chamou cai pro valor fixo cadastrado em Settings. */
export async function quoteCorreios(params: {
  token: string;
  sandbox: boolean;
  fromZip: string;
  toZip: string;
  items?: PackageItem[];
}): Promise<CorreiosQuote | null> {
  const { token, sandbox, fromZip, toZip, items = [] } = params;
  if (!token || onlyDigits(fromZip).length !== 8 || onlyDigits(toZip).length !== 8) return null;
  try {
    const services = await fetchQuotes(baseUrl(sandbox), token, fromZip, toZip, packageForItems(items));
    const valid = services.filter((s) => !s.error && Number(s.price) > 0);
    if (valid.length === 0) return null;
    // PAC é o serviço mais barato dos Correios na +maioria+ dos casos — pega o mais barato
    // entre os válidos, que normalmente é ele mesmo.
    const cheapest = valid.reduce((best, s) => (Number(s.price) < Number(best.price) ? s : best));
    return { price: Math.round(Number(cheapest.price) * 100) / 100, days: cheapest.delivery_time, serviceName: cheapest.name };
  } catch {
    return null; // rede fora, token inválido, sandbox fora do ar etc. — nunca derruba o checkout.
  }
}

export type ShippingAddress = {
  name: string;
  document: string; // CPF ou CNPJ
  phone: string;
  email: string;
  zip: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string; // UF, 2 letras
};

export type PurchasedLabel = { trackingCode: string; labelUrl: string; melhorEnvioId: string; pending: boolean };

const meHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'User-Agent': MELHOR_ENVIO_UA,
});

async function meRequest(base: string, token: string, path: string, body: unknown) {
  const res = await fetch(`${base}/api/v2${path}`, {
    method: 'POST',
    headers: meHeaders(token),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    // A API do Melhor Envio devolve `message` (erro geral) ou `errors` (campo a campo) — repassa
    // a mensagem deles direto pro admin, que entende muito mais do que um "erro genérico" nosso.
    const detail = json?.errors ? JSON.stringify(json.errors) : (json?.message ?? `Erro ${res.status}`);
    throw new Error(`Melhor Envio: ${detail}`);
  }
  return json;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lê o rastreio/etiqueta de um envio já comprado — usado tanto pelo polling logo após comprar
 * quanto por quem quiser checar de novo mais tarde (ver "atualizar rastreio" no admin), já que
 * gerar a etiqueta é assíncrono do lado do Melhor Envio (não sai pronto na hora da compra). */
export async function checkShipmentStatus(params: { token: string; sandbox: boolean; melhorEnvioId: string }) {
  const { token, sandbox, melhorEnvioId } = params;
  const res = await fetch(`${baseUrl(sandbox)}/api/v2/me/orders/${melhorEnvioId}`, {
    headers: meHeaders(token),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return { trackingCode: '', labelUrl: '', ready: false };
  const o = await res.json().catch(() => null);
  const trackingCode: string = o?.tracking ?? o?.self_tracking ?? '';
  // `files` vem como objeto numerado ("1", "2"...), não array — cada entrada tem jpeg/zpl/pdf.
  // O link é um S3 pré-assinado com validade curta (~30min); guardamos como "último conhecido",
  // mas pode expirar — nesse caso "Verificar etiqueta" de novo gera um link novo (não compra de novo).
  const firstFile = o?.files && typeof o.files === 'object' ? Object.values(o.files)[0] : null;
  const labelUrl: string = (firstFile as { pdf?: string } | null)?.pdf ?? '';
  return { trackingCode, labelUrl, ready: Boolean(trackingCode) };
}

const addressPayload = (a: ShippingAddress) => ({
  name: a.name,
  phone: onlyDigits(a.phone),
  email: a.email,
  document: onlyDigits(a.document),
  address: a.street,
  complement: a.complement ?? '',
  number: a.number,
  district: a.neighborhood,
  city: a.city,
  state_abbr: a.state,
  country_id: 'BR',
  postal_code: onlyDigits(a.zip),
});

/**
 * Compra o frete de verdade e gera a etiqueta — 3 chamadas em sequência na API do Melhor Envio
 * (carrinho → checkout, que debita da carteira → gerar etiqueta, que devolve o PDF e o rastreio).
 * Recota na hora pra pegar um `service` válido (o da tela pode ter expirado ou o preço mudado).
 * Lança erro com a mensagem da própria API em qualquer passo (sem saldo, endereço inválido,
 * token sandbox vs. produção trocado etc.) — quem chama decide o que fazer, isso aqui não
 * silencia nada porque é uma ação explícita do admin, não um fallback automático.
 */
export async function buyShippingLabel(params: {
  token: string;
  sandbox: boolean;
  from: ShippingAddress;
  to: ShippingAddress;
  items: { name: string; category: string; qty: number; unitValue: number }[];
  insuranceValue: number;
}): Promise<PurchasedLabel> {
  const { token, sandbox, from, to, items, insuranceValue } = params;
  const base = baseUrl(sandbox);
  const pkg = packageForItems(items);

  const services = await fetchQuotes(base, token, from.zip, to.zip, pkg);
  const valid = services.filter((s) => !s.error && Number(s.price) > 0);
  if (valid.length === 0) throw new Error('Nenhum serviço de frete disponível pra esse CEP agora.');
  const cheapest = valid.reduce((best, s) => (Number(s.price) < Number(best.price) ? s : best));

  const cartItem = await meRequest(base, token, '/me/cart', {
    service: cheapest.id,
    from: addressPayload(from),
    to: addressPayload(to),
    products: items.map((i) => ({ name: i.name, quantity: i.qty, unitary_value: i.unitValue })),
    volumes: [pkg],
    options: {
      insurance_value: insuranceValue,
      receipt: false,
      own_hand: false,
      reverse: false,
      non_commercial: true,
      platform: 'Itacaré TCG',
    },
  });
  const orderId = String(cartItem?.id ?? '');
  if (!orderId) throw new Error('Melhor Envio não devolveu um id de carrinho válido.');

  // Checkout paga de verdade (debita a carteira) — a partir daqui o pedido já é "nosso" no
  // Melhor Envio mesmo que a etiqueta ainda não esteja pronta, então qualquer falha dali pra
  // frente não pode fazer a gente "esquecer" o melhorEnvioId (perderíamos o rastro do dinheiro).
  await meRequest(base, token, '/me/shipment/checkout', { orders: [orderId] });
  await meRequest(base, token, '/me/shipment/generate', { orders: [orderId] });

  // Gerar a etiqueta é assíncrono do lado do Melhor Envio (o primeiro /generate só enfileira o
  // job) — tenta algumas vezes com espera curta antes de devolver "ainda processando". Quem
  // chama pode checar de novo depois via checkShipmentStatus(), sem comprar duas vezes.
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(2500);
    const status = await checkShipmentStatus({ token, sandbox, melhorEnvioId: orderId });
    if (status.ready) return { trackingCode: status.trackingCode, labelUrl: status.labelUrl, melhorEnvioId: orderId, pending: false };
  }
  return { trackingCode: '', labelUrl: '', melhorEnvioId: orderId, pending: true };
}
