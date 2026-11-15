#!/usr/bin/env node

/**
 * Script de Notificação de Deploy via WhatsApp (AlphaLabs Zap)
 */

import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_INFRA_GROUP_JID = '120363431405993015@g.us';

function getZapCredentials() {
  let zapToken = process.env.ZAP_TOKEN || 'himura';
  let zapUrl = process.env.ZAP_API_URL || 'https://api.alphalabs.fyi';
  
  // Roteamento padrão: Grupo Infra & Deploy da Comunidade Alpha Labs Squad
  let targets = (process.env.INFRA_GROUP_JID || process.env.DEPLOY_GROUP_JID || DEFAULT_INFRA_GROUP_JID)
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);

  if (process.env.TARGET_JID) {
    targets = process.env.TARGET_JID.split(',').map(p => p.trim()).filter(Boolean);
  }

  return { zapToken, zapUrl, targets };
}

async function sendDeployNotification() {
  const { zapToken, zapUrl, targets } = getZapCredentials();

  if (!zapToken) {
    console.warn('[notify-deploy] ZAP_TOKEN não configurado. Pulando notificação.');
    return;
  }

  const isFailure = process.argv.includes('--failure');
  const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Bahia' });
  const repo = process.env.GITHUB_REPOSITORY || 'WallCod/itacare-tcg';
  const runId = process.env.GITHUB_RUN_ID;
  const runUrl = runId ? `https://github.com/${repo}/actions/runs/${runId}` : `https://github.com/${repo}/actions`;
  const branch = process.env.GITHUB_REF_NAME || 'main';
  const author = process.env.GITHUB_ACTOR || 'WallCod';
  let commitInfo = '';
  try {
    const { execSync } = await import('node:child_process');
    const lastCommit = execSync('git log -1 --pretty=format:"%h — %s (%an)"', { encoding: 'utf8' }).trim();
    if (lastCommit) {
      commitInfo = `• *Commit:* \`${lastCommit}\`\n`;
    }
  } catch {}

  const msg = isFailure
    ? [
        '🚨 *[Itacaré TCG] ALERTA DE FALHA NO DEPLOY*',
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '❌ *Status:* O deploy em produção FALHOU ou não foi concluído!',
        commitInfo ? `${commitInfo}` : '',
        `• *Branch:* \`${branch}\``,
        `• *Disparado por:* @${author}`,
        '⚠️ *Atenção:* O build quebrou (TypeScript/testes) ou o novo commit não subiu no Render dentro do tempo esperado.',
        '🛡️ *Resiliência:* O site segue 100% ativo com a versão anterior. Zero downtime.',
        '',
        '🔍 *Ações Imediatas:*',
        `• Logs da Falha: ${runUrl}`,
        '• Logs do Render: https://dashboard.render.com',
        '',
        `🕐 ${now}`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '🤖 _AlphaLabs Deploy Sentinel_'
      ].filter(Boolean).join('\n')
    : [
        '🚀 *[Itacaré TCG] Deploy Realizado com Sucesso!*',
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '✅ *Status:* Deploy em produção concluído e confirmado no Render',
        commitInfo ? `${commitInfo}` : '',
        `• *Branch:* \`${branch}\``,
        `• *Disparado por:* @${author}`,
        '📦 *Ambiente:* Operacional em https://itacaretcg.com.br',
        '',
        '🔗 *Links para Teste:*',
        '• Loja: https://itacaretcg.com.br',
        '• Catálogo: https://itacaretcg.com.br/produtos',
        '• Painel do Vendedor: https://itacaretcg.com.br/vender/painel',
        '',
        `🕐 ${now}`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '🤖 _AlphaLabs Deploy Sentinel_'
      ].filter(Boolean).join('\n');

  for (const rawTarget of targets) {
    let jid = rawTarget;
    if (!jid.endsWith('@g.us') && !jid.endsWith('@lid')) {
      const digits = rawTarget.replace(/\D/g, '');
      if (!digits) continue;
      jid = `${digits}@s.whatsapp.net`;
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
    }

    try {
      const sendRes = await fetch(`${zapUrl}/chat/send/text`, {
        method: 'POST',
        headers: { token: zapToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ Phone: jid, Body: msg }),
        signal: AbortSignal.timeout(15000)
      });
      const resData = await sendRes.json();
      console.log(`[notify-deploy] Notificação enviada para ${jid}:`, resData?.success ? 'OK' : resData);
    } catch (err) {
      console.error(`[notify-deploy] Falha ao enviar para ${jid}:`, err.message);
    }
  }
}

sendDeployNotification();
