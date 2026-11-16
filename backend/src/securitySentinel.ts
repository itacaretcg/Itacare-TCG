import mongoose from 'mongoose';
import { User } from './models.js';

export type SecuritySeverity = 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';

export type SecurityCategory =
  | 'account_surge'
  | 'fake_account'
  | 'contest_anomaly'
  | 'brute_force'
  | 'service_down'
  | 'unauthorized_access';

export interface SecurityAnomalyEvent {
  severity: SecuritySeverity;
  category: SecurityCategory;
  title: string;
  details: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}

const APP_NAME = 'Itacaré TCG';
const OPEN_SQUAD_URL = () => process.env.OPEN_SQUAD_URL || 'https://office.alphalabs.fyi';
const API_BASE_URL = () => process.env.API_BASE_URL || 'https://itacaretcg.com.br';
const DEFAULT_SECURITY_GROUP_JID = '120363431929124750@g.us';
const DEV_PHONE = () => process.env.SECURITY_GROUP_JID || DEFAULT_SECURITY_GROUP_JID;

const alertCooldowns = new Map<string, number>();
const COOLDOWN_MS = 2 * 60 * 1000;

/**
 * Reporta anomalia de segurança para o Open Squad Sentinel SOC.
 */
export async function reportSecurityAnomaly(event: SecurityAnomalyEvent): Promise<void> {
  const alertKey = `${event.category}:${event.targetId || 'global'}`;
  const now = Date.now();
  const lastAlert = alertCooldowns.get(alertKey) || 0;

  if (now - lastAlert < COOLDOWN_MS && event.severity !== 'SEV1') {
    return;
  }
  alertCooldowns.set(alertKey, now);

  // Nunca cai pro JWT_SECRET (ou qualquer segredo de autenticação de usuário) aqui — esse valor
  // trafega pra fora da infra própria (Open Squad). Sem INTERNAL_SECURITY_TOKEN dedicado, manda
  // vazio: a mitigação remota fica indisponível até ser configurado, mas nada sensível vaza.
  const mitigationToken = process.env.INTERNAL_SECURITY_TOKEN || '';
  const mitigationUrl = `${API_BASE_URL()}/api/internal/security/quarantine`;

  const payload = {
    app: APP_NAME,
    severity: event.severity,
    category: event.category,
    title: event.title,
    details: event.details,
    targetId: event.targetId,
    metadata: event.metadata,
    mitigationUrl,
    mitigationToken,
    timestamp: new Date().toISOString(),
  };

  let sent = false;
  const token = process.env.OPEN_SQUAD_STATUS_TOKEN || process.env.DEV_SECURITY_TOKEN || '';

  try {
    const res = await fetch(`${OPEN_SQUAD_URL()}/api/security/telemetry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'x-open-squad-token': token } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) sent = true;
  } catch (err: any) {
    console.warn(`[SecuritySentinel] Open Squad inacessível: ${err?.message || 'Timeout'}`);
  }

  // Fallback direto via Zap se configurado
  if (!sent && DEV_PHONE() && process.env.ZAP_TOKEN) {
    try {
      const zapUrl = process.env.ZAP_API_URL || 'https://api.alphalabs.fyi';
      const sevEmoji = event.severity === 'SEV1' ? '🔴' : event.severity === 'SEV2' ? '🟠' : '🟡';
      const msg = [
        `🚨 *[SENTINEL DIRECT ALERT — ${APP_NAME}]* 🚨`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `*Nível:* ${sevEmoji} *${event.severity}*`,
        `*Incidente:* *${event.title}*`,
        ``,
        `📝 *Detalhes:*`,
        `${event.details}`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `_Fallback local Sentinel_`,
      ].join('\n');

      const target = DEV_PHONE();
      await fetch(`${zapUrl}/chat/send/text`, {
        method: 'POST',
        headers: {
          token: process.env.ZAP_TOKEN as string,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ Phone: target, Body: msg }),
        signal: AbortSignal.timeout(5000),
      });
    } catch (_) {}
  }
}

/* ------------------- Monitor de Cadastros (Sliding Window) ------------------- */

interface RegistrationRecord {
  timestamp: number;
  email: string;
  phone: string;
  ip: string;
}

const registrationWindow: RegistrationRecord[] = [];
const REGISTRATION_WINDOW_MS = 10 * 60 * 1000;
const REGISTRATION_SURGE_THRESHOLD = 3;

export function recordRegistration(record: {
  email: string;
  phone: string;
  ip: string;
  blockedReason?: string;
}): void {
  const now = Date.now();

  if (record.blockedReason) {
    void reportSecurityAnomaly({
      severity: 'SEV2',
      category: 'fake_account',
      title: 'Tentativa de cadastro com dados falsos/descartáveis bloqueada',
      details: `Email: ${record.email}\nTelefone: ${record.phone}\nIP: ${record.ip}\nMotivo: ${record.blockedReason}`,
      targetId: record.email,
      metadata: record,
    });
    return;
  }

  registrationWindow.push({
    timestamp: now,
    email: record.email,
    phone: record.phone,
    ip: record.ip,
  });

  while (registrationWindow.length > 0 && now - registrationWindow[0]!.timestamp > REGISTRATION_WINDOW_MS) {
    registrationWindow.shift();
  }

  if (registrationWindow.length > REGISTRATION_SURGE_THRESHOLD) {
    const emails = registrationWindow.map((r) => r.email).slice(-5).join(', ');
    const ips = Array.from(new Set(registrationWindow.map((r) => r.ip))).join(', ');

    void reportSecurityAnomaly({
      severity: 'SEV1',
      category: 'account_surge',
      title: `Surto anômalo de cadastros detectado (${registrationWindow.length} contas em 10 min)`,
      details: `Foram registradas ${registrationWindow.length} novas contas em menos de 10 minutos.\nEmails: ${emails}\nIPs: ${ips}`,
      targetId: 'surge:registration',
      metadata: {
        count: registrationWindow.length,
        emails: registrationWindow.map((r) => r.email),
        ips,
      },
    });
  }
}

/* ------------------- Auto-Contenção (Quarentena) ------------------- */

export async function executeAutoQuarantine(payload: {
  action: string;
  targetId?: string;
  category?: string;
  severity?: string;
  reason?: string;
}): Promise<{ ok: boolean; message: string }> {
  const targetId = payload.targetId || '';

  if (targetId.startsWith('user:') || payload.category === 'fake_account' || payload.category === 'account_surge') {
    const userId = targetId.replace('user:', '').trim();
    if (userId && mongoose.isValidObjectId(userId)) {
      const user = await User.findById(userId);
      if (user) {
        user.set({
          active: false,
          tokenVersion: (user.tokenVersion || 0) + 1,
        });
        await user.save();
        return { ok: true, message: `Usuário ${userId} foi desativado e teve sessões invalidadas.` };
      }
    }
  }

  return { ok: true, message: `Ação de quarentena processada para ${targetId || 'geral'}.` };
}
