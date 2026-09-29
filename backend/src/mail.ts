import { config } from './config.js';
import { LOGO_DATA_URI } from './assets/logo.js';

interface Email {
  to: { email: string; name?: string };
  subject: string;
  html: string;
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Envia e-mail transacional via Brevo. Sem BREVO_API_KEY (dev), apenas registra no console.
 * Nunca lança: falha de e-mail não deve derrubar a requisição que o disparou.
 */
export async function sendEmail({ to, subject, html }: Email): Promise<boolean> {
  const { apiKey, senderEmail, senderName } = config.brevo;
  if (!apiKey || !senderEmail) {
    // Sem a Brevo configurada, imprime os links do e-mail (útil para testar "esqueci a senha" em dev).
    const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    console.log(`[mail] Brevo não configurada; e-mail "${subject}" para ${to.email} não enviado.${links.length ? ` Link(s): ${links.join(' ')}` : ''}`);
    return false;
  }
  try {
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: senderEmail, name: senderName },
        to: [to],
        subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      console.error(`[mail] Brevo respondeu ${res.status}: ${await res.text()}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[mail] Falha ao chamar a Brevo:', err);
    return false;
  }
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// Paleta e envelope compartilhados por todo e-mail transacional (mesmas cores do site).
const COLORS = {
  sand: '#fff3dc',
  ink: '#12283b',
  muted: '#5b7186',
  blue: '#0b6fd6',
  blueDark: '#0a4aa8',
  turq: '#00b7c9',
  gold: '#ffb020',
  orange: '#ff7a2f',
};

// Prefere a logo hospedada no Cloudinary (LOGO_URL) quando configurada — mais leve e mais
// compatível entre clientes de e-mail. Sem ela, cai na versão embutida em base64 (funciona,
// mas alguns clientes, notadamente o app do Gmail, bloqueiam imagens data: URI).
const logoSrc = config.logoUrl || LOGO_DATA_URI;

/** Botão de ação: pílula em degradê dourado/laranja, igual ao .btn-gold do site. */
const button = (label: string, href: string) => `
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px auto 4px">
    <tr>
      <td align="center" bgcolor="${COLORS.gold}" style="border-radius:999px; background:${COLORS.gold}; background-image:linear-gradient(135deg, ${COLORS.orange}, ${COLORS.gold});">
        <a href="${href}" style="display:inline-block; padding:13px 30px; font-family:Arial,Helvetica,sans-serif; font-size:15px; font-weight:bold; color:#3b1d00; text-decoration:none; border-radius:999px;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;

/**
 * Envelope de todo e-mail: faixa com logo + nome em degradê azul→turquesa (mesmas cores do
 * header do site), cartão branco com o conteúdo e rodapé com a marca. Layout em tabelas
 * (inline styles, sem CSS externo) para renderizar igual no Gmail, Outlook etc.
 * `preheader` é o resumo que aparece ao lado do assunto na caixa de entrada.
 */
const layout = (preheader: string, title: string, body: string) => `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0; padding:0; background:${COLORS.sand}; font-family:Arial,Helvetica,sans-serif;">
    <span style="display:none; max-height:0; overflow:hidden; opacity:0;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.sand};">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
            <tr>
              <td align="center" bgcolor="${COLORS.blue}" style="background:${COLORS.blue}; background-image:linear-gradient(135deg, ${COLORS.blue}, ${COLORS.turq}); border-radius:24px 24px 0 0; padding:28px 24px 24px;">
                <img src="${logoSrc}" width="64" height="64" alt="Itacaré TCG" style="display:block; margin:0 auto 10px; border-radius:50%; border:3px solid rgba(255,255,255,.85);" />
                <div style="font-family:'Trebuchet MS',Verdana,Arial,sans-serif; font-size:22px; font-weight:bold; color:#ffffff; letter-spacing:.5px;">Itacaré TCG</div>
                <div style="font-family:Arial,Helvetica,sans-serif; font-size:12px; color:#eaf6ff; margin-top:2px;">A magia encontra o mar</div>
              </td>
            </tr>
            <tr>
              <td bgcolor="#ffffff" style="background:#ffffff; border-radius:0 0 24px 24px; padding:34px 30px 28px; box-shadow:0 12px 28px rgba(10,74,168,.18);">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td align="center" style="font-family:'Trebuchet MS',Verdana,Arial,sans-serif; font-size:21px; font-weight:bold; color:${COLORS.ink}; padding-bottom:14px;">
                      ${escapeHtml(title)}
                    </td>
                  </tr>
                  <tr>
                    <td style="font-family:Arial,Helvetica,sans-serif; font-size:15px; line-height:1.55; color:${COLORS.ink};">
                      ${body}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:20px 12px 0; font-family:Arial,Helvetica,sans-serif; font-size:12px; color:${COLORS.muted};">
                Itacaré TCG · Itacaré, Bahia<br />
                Este é um e-mail automático — não é preciso responder.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

const p = (html: string) => `<p style="margin:0 0 14px;">${html}</p>`;
const hint = (html: string) => `<p style="margin:14px 0 0; font-size:12.5px; color:${COLORS.muted};">${html}</p>`;
const centered = (html: string) => `<div style="text-align:center;">${html}</div>`;

export const mails = {
  userWelcome: (name: string, email: string) =>
    sendEmail({
      to: { email, name },
      subject: 'Bem-vindo ao Itacaré TCG!',
      html: layout(
        'Sua conta foi criada — explore cartas, boosters e boxes de Itacaré e região.',
        `Olá, ${escapeHtml(name)}! 🌊`,
        p(`Sua conta foi criada. Explore cartas, boosters e boxes de vendedores de Itacaré e de toda a costa da Bahia.`) +
          centered(button('Ver produtos', `${config.siteUrl}/produtos`)),
      ),
    }),

  sellerWelcome: (name: string, email: string) =>
    sendEmail({
      to: { email, name },
      subject: 'Sua loja está no ar — Itacaré TCG',
      html: layout(
        'Sua loja foi criada. Comece a anunciar seus cards agora mesmo.',
        `Sua loja está no ar, ${escapeHtml(name)}!`,
        p(`Seu cadastro como vendedor foi concluído. Agora você já pode anunciar seus cards para colecionadores de Itacaré e de toda a região.`) +
          centered(button('Abrir meu painel de vendedor', `${config.siteUrl}/vender/painel`)),
      ),
    }),

  passwordReset: (name: string, email: string, link: string) =>
    sendEmail({
      to: { email, name },
      subject: 'Redefinir sua senha — Itacaré TCG',
      html: layout(
        'Recebemos um pedido para redefinir sua senha. O link expira em 30 minutos.',
        'Redefinição de senha',
        p(`Olá, ${escapeHtml(name)}! Recebemos um pedido para redefinir sua senha.`) +
          centered(button('Criar uma nova senha', link)) +
          hint('O link expira em 30 minutos e só pode ser usado uma vez. Se você não pediu isso, pode ignorar este e-mail — sua senha continua a mesma.'),
      ),
    }),

  productPending: (productName: string, sellerName: string) =>
    config.adminEmail
      ? sendEmail({
          to: { email: config.adminEmail, name: 'Admin' },
          subject: `Novo anúncio pendente: ${productName}`,
          html: layout(
            `${productName} está aguardando aprovação.`,
            'Novo anúncio para aprovar',
            p(`<strong>${escapeHtml(productName)}</strong> foi enviado por <strong>${escapeHtml(sellerName)}</strong> e está aguardando aprovação.`) +
              centered(button('Abrir painel de admin', `${config.siteUrl}/admin`)),
          ),
        })
      : Promise.resolve(false),

  productStatus: (sellerEmail: string, sellerName: string, productName: string, status: string) =>
    sendEmail({
      to: { email: sellerEmail, name: sellerName },
      subject: `Seu anúncio "${productName}" agora está ${status}`,
      html: layout(
        `O status do seu anúncio mudou para ${status}.`,
        `Anúncio ${escapeHtml(status)}`,
        p(`Olá, ${escapeHtml(sellerName)}! O status do anúncio <strong>${escapeHtml(productName)}</strong> foi atualizado para <strong>${escapeHtml(status)}</strong>.`) +
          centered(button('Ver meu painel', `${config.siteUrl}/vender/painel`)),
      ),
    }),

  orderConfirmation: (
    buyerEmail: string,
    buyerName: string,
    order: { id: string; total: number; deliveryRegion: string; items: { name: string; qty: number; price: number }[] },
  ) => {
    const rows = order.items
      .map(
        (i) => `<tr>
          <td style="padding:8px 0; border-bottom:1px solid #f0ead9; font-size:14px;">${escapeHtml(i.name)} <span style="color:${COLORS.muted}">× ${i.qty}</span></td>
          <td style="padding:8px 0; border-bottom:1px solid #f0ead9; font-size:14px; text-align:right; white-space:nowrap;">${brl(i.price * i.qty)}</td>
        </tr>`,
      )
      .join('');
    return sendEmail({
      to: { email: buyerEmail, name: buyerName },
      subject: `Pedido #${order.id.slice(-6).toUpperCase()} confirmado`,
      html: layout(
        `Total de ${brl(order.total)} — entrega em ${order.deliveryRegion}.`,
        'Recebemos seu pedido! 🎉',
        p(`Olá, ${escapeHtml(buyerName)}! Seu pedido foi registrado e o(s) vendedor(es) já foram avisados.`) +
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.sand}; border-radius:14px; padding:4px 16px; margin:6px 0 16px;">${rows}
            <tr><td style="padding:10px 0 6px; font-weight:bold; font-size:15px;">Total</td><td style="padding:10px 0 6px; font-weight:bold; font-size:15px; text-align:right;">${brl(order.total)}</td></tr>
          </table>` +
          p(`<strong>Entrega:</strong> ${escapeHtml(order.deliveryRegion)}. O pagamento é combinado direto com o vendedor (Pix ou na entrega).`) +
          centered(button('Acompanhar meu pedido', `${config.siteUrl}/pedido/${order.id}`)),
      ),
    });
  },

  newSale: (
    sellerEmail: string,
    sellerName: string,
    order: { id: string; items: { name: string; qty: number; price: number }[] },
  ) => {
    const rows = order.items
      .map(
        (i) => `<tr>
          <td style="padding:8px 0; border-bottom:1px solid #f0ead9; font-size:14px;">${escapeHtml(i.name)} <span style="color:${COLORS.muted}">× ${i.qty}</span></td>
          <td style="padding:8px 0; border-bottom:1px solid #f0ead9; font-size:14px; text-align:right; white-space:nowrap;">${brl(i.price * i.qty)}</td>
        </tr>`,
      )
      .join('');
    return sendEmail({
      to: { email: sellerEmail, name: sellerName },
      subject: `Nova venda: pedido #${order.id.slice(-6).toUpperCase()}`,
      html: layout(
        'Você tem uma nova venda. Combine o pagamento e a entrega com o comprador.',
        'Você tem uma nova venda! 💰',
        p(`Olá, ${escapeHtml(sellerName)}! Um comprador confirmou pedido com seus itens:`) +
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.sand}; border-radius:14px; padding:4px 16px; margin:6px 0 16px;">${rows}</table>` +
          p('Combine o pagamento e a entrega com o comprador pelo contato cadastrado.') +
          centered(button('Abrir meu painel de vendedor', `${config.siteUrl}/vender/painel`)),
      ),
    });
  },
};
