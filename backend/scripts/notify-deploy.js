#!/usr/bin/env node

/**
 * Script de Notificação de Deploy via WhatsApp e Telegram (AlphaLabs Deploy Sentinel)
 * Roda na VPS (DigitalOcean) ou chamado via watcher/deploy script.
 */

const DEFAULT_INFRA_GROUP_JID = '120363431405993015@g.us';
const DEFAULT_CHEFE_LID = '265927195156494@lid';

function getCredentials() {
  const zapToken = process.env.ZAP_TOKEN || 'himura';
  const zapUrl = process.env.ZAP_API_URL || 'https://api.alphalabs.fyi';
  const tgToken = process.env.DEV_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
  const tgChatId = process.env.DEV_TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID || '';

  let targets = (process.env.INFRA_GROUP_JID || process.env.DEPLOY_GROUP_JID || DEFAULT_INFRA_GROUP_JID)
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);

  if (process.env.TARGET_JID) {
    targets = process.env.TARGET_JID.split(',').map(p => p.trim()).filter(Boolean);
  }

  return { zapToken, zapUrl, tgToken, tgChatId, targets };
}

function stripLoneSurrogates(value) {
  if (typeof value !== 'string') return '';
  return value.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '',
  );
}

async function sendTelegram(token, chatId, text) {
  if (!token || !chatId) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: stripLoneSurrogates(text),
        parse_mode: 'HTML',
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.warn('[notify-deploy] Telegram respondeu:', res.status);
  } catch (err) {
    console.warn('[notify-deploy] Telegram falhou:', err.message);
  }
}

async function sendDeployNotification() {
  const { zapToken, zapUrl, tgToken, tgChatId, targets } = getCredentials();

  const isFailure = process.argv.includes('--failure');
  const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Bahia' });
  const branch = process.env.GIT_BRANCH || process.env.GITHUB_REF_NAME || 'main';
  const author = process.env.GIT_AUTHOR || process.env.GITHUB_ACTOR || 'WallCod';
  let commitInfo = '';
  let shortCommit = '';

  try {
    const { execSync } = await import('node:child_process');
    const lastCommit = execSync('git log -1 --pretty=format:"%h — %s (%an)"', { encoding: 'utf8' }).trim();
    if (lastCommit) {
      commitInfo = `• *Commit:* \`${lastCommit}\`\n`;
      shortCommit = lastCommit.split(' ')[0] || '';
    }
  } catch {}

  const msgZap = isFailure
    ? [
        '🚨 *[Itacaré TCG] ALERTA DE FALHA NO DEPLOY*',
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '❌ *Status:* O deploy em produção FALHOU na VPS!',
        commitInfo ? `${commitInfo}` : '',
        `• *Branch:* \`${branch}\``,
        `• *Disparado por:* @${author}`,
        '⚠️ *Atenção:* O build quebrou ou o processo não subiu.',
        '🛡️ *Resiliência:* A versão anterior segue ativa na VPS.',
        '',
        `🕐 ${now}`,
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '🤖 _AlphaLabs Deploy Sentinel_'
      ].filter(Boolean).join('\n')
    : [
        '🚀 *[Itacaré TCG] Deploy Realizado com Sucesso!*',
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '✅ *Status:* Deploy em produção concluído na VPS',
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

  const msgTg = isFailure
    ? [
        '🚨 <b>[Itacaré TCG] ALERTA DE FALHA NO DEPLOY</b>',
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '❌ <b>Status:</b> O deploy em produção FALHOU na VPS!',
        shortCommit ? `• <b>Commit:</b> <code>${shortCommit}</code>` : '',
        `• <b>Branch:</b> <code>${branch}</code>`,
        `• <b>Disparado por:</b> @${author}`,
        `🕐 ${now}`,
      ].filter(Boolean).join('\n')
    : [
        '🚀 <b>[Itacaré TCG] Deploy Realizado com Sucesso!</b>',
        '━━━━━━━━━━━━━━━━━━━━━━━━━━',
        '✅ <b>Status:</b> Deploy em produção concluído na VPS',
        shortCommit ? `• <b>Commit:</b> <code>${shortCommit}</code>` : '',
        `• <b>Branch:</b> <code>${branch}</code>`,
        `• <b>Disparado por:</b> @${author}`,
        '📦 <b>Ambiente:</b> https://itacaretcg.com.br',
        `🕐 ${now}`,
      ].filter(Boolean).join('\n');

  // Envia no Telegram Dev
  await sendTelegram(tgToken, tgChatId, msgTg);

  if (!zapToken) {
    console.warn('[notify-deploy] ZAP_TOKEN não configurado. Pulando WhatsApp.');
    return;
  }

  // Envia no WhatsApp (Grupos + Fallback Chefe LID)
  for (const rawTarget of targets) {
    let jid = rawTarget;
    try {
      const sendRes = await fetch(`${zapUrl}/chat/send/text`, {
        method: 'POST',
        headers: { token: zapToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ Phone: jid, Body: stripLoneSurrogates(msgZap) }),
        signal: AbortSignal.timeout(15000)
      });
      const resData = await sendRes.json();
      console.log(`[notify-deploy] Notificação enviada para ${jid}:`, resData?.success ? 'OK' : resData);
    } catch (err) {
      console.error(`[notify-deploy] Falha ao enviar para ${jid}:`, err.message);
      // Fallback para o Chefe LID
      if (jid !== DEFAULT_CHEFE_LID) {
        try {
          await fetch(`${zapUrl}/chat/send/text`, {
            method: 'POST',
            headers: { token: zapToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({ Phone: DEFAULT_CHEFE_LID, Body: stripLoneSurrogates(msgZap) }),
            signal: AbortSignal.timeout(10000)
          });
          console.log(`[notify-deploy] Fallback enviado com sucesso para Chefe LID (${DEFAULT_CHEFE_LID})`);
        } catch (fbErr) {
          console.error('[notify-deploy] Falha também no fallback Chefe LID:', fbErr.message);
        }
      }
    }
  }
}

sendDeployNotification();
