// Alertas técnicos para o DEV: erros, deploys, bloqueios de segurança e anomalias.
// Canais Oficiais:
//   - WhatsApp Infra: 120363431405993015@g.us (erros 500, deploys na VPS, watchdogs)
//   - WhatsApp Segurança: 120363431929124750@g.us (WAF, brute force, Sentinel SOC)
//   - Telegram Dev: DEV_TELEGRAM_BOT_TOKEN + DEV_TELEGRAM_CHAT_ID
//   - Fallback Chefe LID: 265927195156494@lid (acionado caso envio para grupo falhe)

const TELEGRAM_TOKEN = () =>
  process.env.DEV_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT = () =>
  process.env.DEV_TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID || '';

const ZAP_URL = () => process.env.ZAP_API_URL || 'https://api.alphalabs.fyi';
const ZAP_TOKEN = () => process.env.ZAP_TOKEN || 'himura';

const INFRA_GROUP_JID = () => process.env.INFRA_GROUP_JID || '120363431405993015@g.us';
const SECURITY_GROUP_JID = () => process.env.SECURITY_GROUP_JID || '120363431929124750@g.us';
const CHEFE_LID = () => process.env.DEV_PHONE || '265927195156494@lid';

const APP = 'Itacaré TCG';
const now = () =>
  new Date().toLocaleString('pt-BR', { timeZone: 'America/Bahia' });

export function stripLoneSurrogates(value: string): string {
  if (typeof value !== 'string') return '';
  return value.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '',
  );
}

// Cooldown por chave para não inundar o canal
const cooldowns = new Map<string, number>();
const COOLDOWN_MS: Record<string, number> = {
  login_failures: 15 * 60_000,
  rate_limit: 5 * 60_000,
  suspicious: 15 * 60_000,
  cors_abuse: 15 * 60_000,
  default: 30_000,
};

function coolingDown(key: string) {
  const wait = COOLDOWN_MS[key.split(':')[0]!] ?? COOLDOWN_MS.default!;
  const last = cooldowns.get(key) ?? 0;
  if (Date.now() - last < wait) return true;
  cooldowns.set(key, Date.now());
  return false;
}

function toWhatsApp(html: string) {
  return html
    .replace(/<b>(.*?)<\/b>/g, '*$1*')
    .replace(/<code>(.*?)<\/code>/g, '`$1`')
    .replace(/<[^>]+>/g, '');
}

async function sendTelegram(html: string) {
  if (!TELEGRAM_TOKEN() || !TELEGRAM_CHAT()) return;
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_TOKEN()}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT(),
          text: stripLoneSurrogates(html),
          parse_mode: 'HTML',
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) {
      console.warn(`[devAlert] Telegram respondeu ${response.status}`);
    }
  } catch (error) {
    console.warn('[devAlert] Telegram falhou:', (error as Error).message);
  }
}

async function sendZapText(phone: string, text: string) {
  const safeText = stripLoneSurrogates(text);
  const response = await fetch(`${ZAP_URL()}/chat/send/text`, {
    method: 'POST',
    headers: {
      token: ZAP_TOKEN(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ Phone: phone, Body: safeText }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Zap respondeu ${response.status}`);
  }
}

async function sendWhatsApp(html: string, category: 'infra' | 'security' = 'infra') {
  const targetGroup = category === 'infra' ? INFRA_GROUP_JID() : SECURITY_GROUP_JID();
  const text = toWhatsApp(html);
  try {
    await sendZapText(targetGroup, text);
  } catch (error) {
    console.warn(
      `[devAlert] WhatsApp no grupo ${targetGroup} falhou, acionando fallback Chefe:`,
      (error as Error).message,
    );
    try {
      await sendZapText(CHEFE_LID(), text);
    } catch (fallbackErr) {
      console.warn('[devAlert] WhatsApp fallback Chefe falhou:', (fallbackErr as Error).message);
    }
  }
}

export function devAlertsConfigured() {
  return (
    (!!TELEGRAM_TOKEN() && !!TELEGRAM_CHAT()) ||
    (!!ZAP_TOKEN() && !!CHEFE_LID())
  );
}

/** Envia o alerta para o dev (Infra/Segurança + Telegram). Nunca lança erro. */
export async function notifyDev(
  html: string,
  cooldownKey?: string,
  category: 'infra' | 'security' = 'infra',
) {
  if (cooldownKey && coolingDown(cooldownKey)) return;
  await Promise.allSettled([sendTelegram(html), sendWhatsApp(html, category)]);
}

/* ---------- erros do backend (agrupados) ---------- */

const ERROR_COOLDOWN_MS = 15 * 60_000;
const WARNING_COOLDOWN_MS = 24 * 60 * 60_000; // 24h para avisos de depreciação/runtime
const errorState = new Map<string, { count: number; notifiedAt: number }>();

function hashKey(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h.toString(36);
}

export function notifyBackendError(message: string) {
  // Ignora ruídos normais de desconexão de cliente
  if (
    message.includes('ERR_HTTP_HEADERS_SENT') ||
    message.includes('ECONNRESET') ||
    message.includes('client disconnected')
  ) {
    return;
  }

  const isWarning =
    message.includes('[MONGOOSE] Warning') ||
    message.includes('DeprecationWarning') ||
    message.includes('ExperimentalWarning') ||
    message.startsWith('Warning:');

  const cooldown = isWarning ? WARNING_COOLDOWN_MS : ERROR_COOLDOWN_MS;

  // Agrupa pela primeira linha sem números (ids/timestamps mudam a cada ocorrência)
  const normalized = message
    .split('\n')[0]!
    .replace(/[0-9]+/g, '#')
    .slice(0, 200);
  const key = (isWarning ? 'warn:' : 'err:') + hashKey(normalized);
  const state = errorState.get(key) ?? { count: 0, notifiedAt: 0 };
  state.count += 1;

  if (Date.now() - state.notifiedAt < cooldown) {
    errorState.set(key, state);
    return;
  }
  const countText =
    state.count > 1
      ? ` (${state.count}x no período)`
      : '';

  if (isWarning) {
    void notifyDev(
      `🟡 <b>Aviso de Runtime / Depreciação — ${APP}</b>${countText}\n\n⚠️ ${message.slice(0, 300)}\n⏰ ${now()}`,
      undefined,
      'infra',
    );
  } else {
    void notifyDev(
      `🔴 <b>Erro no backend — ${APP}</b>${countText}\n\n❌ ${message.slice(0, 300)}\n⏰ ${now()}`,
      undefined,
      'infra',
    );
  }
  state.count = 0;
  state.notifiedAt = Date.now();
  errorState.set(key, state);
}

let hooked = false;
/** Todo console.error do backend vira alerta (com agrupamento) */
export function installErrorAlerts() {
  if (hooked) return;
  hooked = true;
  const original = console.error.bind(console);
  let inside = false;
  console.error = (...args: unknown[]) => {
    original(...args);
    if (inside) return;
    inside = true;
    try {
      const text = args
        .map((a) => (a instanceof Error ? `${a.name}: ${a.message}\n${a.stack ?? ''}` : String(a)))
        .join(' ');
      notifyBackendError(text);
    } finally {
      inside = false;
    }
  };
  process.on('unhandledRejection', (reason) => {
    console.error('unhandledRejection:', reason);
  });
  process.on('uncaughtException', (error) => {
    console.error('uncaughtException:', error);
  });
}

/* ---------- segurança ---------- */

const failedLogins = new Map<string, number[]>();
const FAILED_LOGIN_WINDOW_MS = 10 * 60_000;
const FAILED_LOGIN_THRESHOLD = 5;

export function recordFailedLogin(ip: string, identifier: string) {
  const list = (failedLogins.get(ip) ?? []).filter(
    (t) => Date.now() - t < FAILED_LOGIN_WINDOW_MS,
  );
  list.push(Date.now());
  failedLogins.set(ip, list);
  if (list.length >= FAILED_LOGIN_THRESHOLD) {
    void notifyDev(
      `🔐 <b>Tentativas de login falhadas — ${APP}</b>\n\n🌐 IP: <code>${ip}</code>\n🔁 ${list.length} falhas em ${FAILED_LOGIN_WINDOW_MS / 60000}min\n👤 Último alvo: ${identifier.slice(0, 60)}\n⏰ ${now()}`,
      `login_failures:${ip}`,
      'security',
    );
  }
}

export function notifyRateLimit(ip: string, route: string) {
  if (route.startsWith('/api/cards')) return;

  const baseRoute = route.split('?')[0]!;
  void notifyDev(
    `🚨 <b>Limite de requisições atingido — ${APP}</b>\n\n🌐 IP: <code>${ip}</code>\n🔗 Rota: ${baseRoute}\n⏰ ${now()}`,
    `rate_limit:${ip}:${baseRoute}`,
    'security',
  );
}

export function notifySuspiciousRequest(
  ip: string,
  method: string,
  path: string,
  reason: string,
) {
  void notifyDev(
    `🕵️ <b>Requisição suspeita bloqueada — ${APP}</b>\n\n🌐 IP: <code>${ip}</code>\n🔗 ${method} ${path.slice(0, 120)}\n🧱 Motivo: ${reason}\n⏰ ${now()}`,
    `suspicious:${ip}:${reason}`,
    'security',
  );
}

const corsBlocked: number[] = [];
export function recordCorsBlocked(origin: string) {
  const windowMs = 15 * 60_000;
  corsBlocked.push(Date.now());
  while (corsBlocked.length && Date.now() - corsBlocked[0]! > windowMs)
    corsBlocked.shift();
  if (corsBlocked.length >= 20) {
    void notifyDev(
      `🕵️ <b>Muitas origens bloqueadas por CORS — ${APP}</b>\n\n🚫 ${corsBlocked.length} requisições em 15min (última: <code>${origin.slice(0, 80)}</code>)\n💡 Pode ser scanner ativo\n⏰ ${now()}`,
      'cors_abuse',
      'security',
    );
  }
}

export function notifySecurityIncident(data: {
  title: string;
  details: string;
  severity: string;
  category: string;
}) {
  const sevEmoji = data.severity === 'SEV1' ? '🔴' : data.severity === 'SEV2' ? '🟠' : '🟡';
  const html = [
    `🚨 <b>[SENTINEL INCIDENT — ${APP}]</b> 🚨`,
    `<b>Nível:</b> ${sevEmoji} <b>${data.severity}</b>`,
    `<b>Categoria:</b> <code>${data.category}</code>`,
    `<b>Incidente:</b> <b>${data.title}</b>`,
    ``,
    `📝 <b>Detalhes:</b>`,
    `${data.details}`,
    `⏰ ${now()}`,
  ].join('\n');

  void notifyDev(html, `sentinel:${data.category}:${data.title}`, 'security');
}

/* ---------- deploy (VPS) ---------- */

export async function notifyDeploy(data: {
  commit?: string;
  branch?: string;
  author?: string;
  status?: string;
}) {
  const isSuccess = data.status !== 'failed';
  const author = data.author || 'WallCod';
  const branch = data.branch || 'main';
  const shortCommit = data.commit ? data.commit.slice(0, 7) : null;
  const commitLine = shortCommit ? `• *Commit:* \`${shortCommit}\`` : null;
  const timestamp = now();

  const zapMsg = isSuccess
    ? [
        `🚀 *[${APP}] Deploy Realizado com Sucesso!*`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '✅ *Status:* Deploy em produção ativo e operacional na VPS',
        commitLine,
        `• *Branch:* \`${branch}\``,
        `• *Disparado por:* @${author}`,
        '📦 *Ambiente:* Operacional em https://itacaretcg.com.br',
        '',
        '🔗 *Links para Teste:*',
        '• Loja: https://itacaretcg.com.br',
        '• Catálogo: https://itacaretcg.com.br/produtos',
        '• Painel do Vendedor: https://itacaretcg.com.br/vender/painel',
        '',
        `🕐 ${timestamp}`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '🤖 _AlphaLabs Deploy Sentinel_',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `🚨 *[${APP}] ALERTA DE FALHA NO DEPLOY*`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '❌ *Status:* O deploy em produção FALHOU na VPS!',
        commitLine,
        `• *Branch:* \`${branch}\``,
        `• *Disparado por:* @${author}`,
        '⚠️ *Atenção:* O build quebrou ou o processo não subiu.',
        '🛡️ *Resiliência:* A versão estável anterior segue operando.',
        '',
        `🕐 ${timestamp}`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '🤖 _AlphaLabs Deploy Sentinel_',
      ]
        .filter(Boolean)
        .join('\n');

  const tgHtml = isSuccess
    ? [
        `🚀 <b>[${APP}] Deploy Realizado com Sucesso!</b>`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `✅ <b>Status:</b> Deploy ativo e operacional na VPS`,
        shortCommit ? `• <b>Commit:</b> <code>${shortCommit}</code>` : '',
        `• <b>Branch:</b> <code>${branch}</code>`,
        `• <b>Disparado por:</b> @${author}`,
        `📦 <b>Ambiente:</b> https://itacaretcg.com.br`,
        `🕐 ${timestamp}`,
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `🚨 <b>[${APP}] ALERTA DE FALHA NO DEPLOY</b>`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `❌ <b>Status:</b> O deploy em produção FALHOU na VPS!`,
        shortCommit ? `• <b>Commit:</b> <code>${shortCommit}</code>` : '',
        `• <b>Branch:</b> <code>${branch}</code>`,
        `• <b>Disparado por:</b> @${author}`,
        `🕐 ${timestamp}`,
      ]
        .filter(Boolean)
        .join('\n');

  await Promise.allSettled([
    sendTelegram(tgHtml),
    (async () => {
      try {
        await sendZapText(INFRA_GROUP_JID(), zapMsg);
      } catch (err) {
        console.warn(
          `[notifyDeploy] Falha ao enviar para ${INFRA_GROUP_JID()}, tentando fallback Chefe:`,
          (err as Error).message,
        );
        try {
          await sendZapText(CHEFE_LID(), zapMsg);
        } catch (_) {}
      }
    })(),
  ]);
}
