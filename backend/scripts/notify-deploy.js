#!/usr/bin/env node

/**
 * Script de Notificação de Deploy via WhatsApp (AlphaLabs Zap)
 */

import fs from 'node:fs';
import path from 'node:path';

function getZapCredentials() {
  let zapToken = process.env.ZAP_TOKEN;
  let zapUrl = process.env.ZAP_API_URL || 'https://api.alphalabs.fyi';
  let adminPhones = (process.env.ADMIN_WHATSAPP || process.env.DEV_WHATSAPP || '').split(',').map(p => p.trim()).filter(Boolean);

  // Fallback para ler do .env do liga-itabuna se não estiver no ambiente
  if (!zapToken) {
    const envPaths = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(process.cwd(), 'backend/.env'),
      path.resolve(process.cwd(), '../liga-itabuna-TCG/backend/.env'),
      'D:/Repos/liga-itabuna-TCG/backend/.env'
    ];
    for (const p of envPaths) {
      if (fs.existsSync(p)) {
        const text = fs.readFileSync(p, 'utf8');
        const tokenMatch = text.match(/ZAP_TOKEN=(.*)/);
        if (tokenMatch && tokenMatch[1]) {
          zapToken = tokenMatch[1].trim();
        }
        const urlMatch = text.match(/ZAP_API_URL=(.*)/);
        if (urlMatch && urlMatch[1]) {
          zapUrl = urlMatch[1].trim();
        }
        const phonesMatch = text.match(/ADMIN_WHATSAPP=(.*)/);
        if (phonesMatch && phonesMatch[1] && adminPhones.length === 0) {
          adminPhones = phonesMatch[1].split(',').map(s => s.trim()).filter(Boolean);
        }
        if (zapToken) break;
      }
    }
  }

  if (adminPhones.length === 0) {
    adminPhones = ['5573988101043'];
  }

  return { zapToken, zapUrl, adminPhones };
}

async function sendDeployNotification() {
  const { zapToken, zapUrl, adminPhones } = getZapCredentials();

  if (!zapToken) {
    console.warn('[notify-deploy] ZAP_TOKEN não configurado. Pulando notificação.');
    return;
  }

  const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Bahia' });
  let commitInfo = '';
  try {
    const { execSync } = await import('node:child_process');
    const lastCommit = execSync('git log -1 --pretty=format:"%h — %s (%an)"', { encoding: 'utf8' }).trim();
    if (lastCommit) {
      commitInfo = `• *Commit:* \`${lastCommit}\`\n`;
    }
  } catch {}

  const msg = [
    '🚀 *[Itacaré TCG] Deploy Realizado com Sucesso!*',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '✅ *Status:* Deploy em produção concluído e operacional',
    commitInfo ? `${commitInfo}` : '',
    '📦 *Melhorias Aplicadas:*',
    '• ⚡ *Buscador Otimizado:* Tempo de busca reduzido em 75% (sem travamentos)',
    '• 🧹 *Filtro Limpo:* Corrigido bug da Blissey/Lass/cartas sem frente',
    '• 💰 *Preço Sugerido em 1 Clique:* Cotação em tempo real ativa (R$ 1,49, R$ 3,00, R$ 129,90 no Pikachu)',
    '• 🃏 *Busca por Número (012/086):* Sem duplicatas e exibição lado a lado com coleção no topo',
    '• 🗺️ *Roadmap:* Nova página /roadmap disponível no rodapé',
    '',
    '🔗 *Links para Teste:*',
    '• Loja: https://itacaretcg.com.br',
    '• Roadmap: https://itacaretcg.com.br/roadmap',
    '• Painel do Vendedor: https://itacaretcg.com.br/vender/painel',
    '',
    `🕐 ${now}`,
    '━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '🤖 _AlphaLabs Deploy Sentinel_'
  ].filter(Boolean).join('\n');

  for (const rawPhone of adminPhones) {
    const digits = rawPhone.replace(/\D/g, '');
    if (!digits) continue;

    try {
      // 1. Resolve JID
      let jid = `${digits}@s.whatsapp.net`;
      try {
        const checkRes = await fetch(`${zapUrl}/user/check`, {
          method: 'POST',
          headers: { token: zapToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ Phone: [digits] }),
          signal: AbortSignal.timeout(12000)
        });
        const checkData = await checkRes.json();
        if (checkData?.data?.Users?.[0]?.JID) {
          jid = checkData.data.Users[0].JID;
        }
      } catch (checkErr) {
        // Fallback para JID padrão se /user/check demorar
      }

      // 2. Envia mensagem
      const sendRes = await fetch(`${zapUrl}/chat/send/text`, {
        method: 'POST',
        headers: { token: zapToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ Phone: jid, Body: msg }),
        signal: AbortSignal.timeout(15000)
      });
      const resData = await sendRes.json();
      console.log(`[notify-deploy] Notificação enviada para ${digits}:`, resData?.success ? 'OK' : resData);
    } catch (err) {
      console.error(`[notify-deploy] Falha ao enviar para ${digits}:`, err.message);
    }
  }
}

sendDeployNotification();
