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
      signal: AbortSignal.timeout(10000),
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
  cream: '#fffaf0',
  line: '#f0ead9',
  ink: '#12283b',
  muted: '#5b7186',
  blue: '#0b6fd6',
  blueDark: '#0a4aa8',
  turq: '#00b7c9',
  gold: '#ffb020',
  orange: '#ff7a2f',
  violet: '#7b5cff',
  mint: '#22c58b',
};

const CATEGORY_LABEL: Record<string, string> = {
  booster: 'Booster',
  single: 'Carta avulsa',
  box: 'Box',
  acessorio: 'Acessório',
};
const CONDITION_LABEL: Record<string, string> = {
  NM: 'Near Mint',
  LP: 'Levemente jogada',
  MP: 'Moderadamente jogada',
  HP: 'Muito jogada',
  DMG: 'Danificada',
};
const RARITY_LABEL: Record<string, string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Rara',
  holo: 'Holo Rara',
  ultra: 'Ultra Rara',
  secret: 'Secreta',
};
const STATUS_LABEL: Record<string, string> = {
  ativo: 'aprovado e já está no ar',
  pendente: 'pendente de aprovação',
  inativo: 'despublicado',
};

// Prefere a logo hospedada no Cloudinary (LOGO_URL) quando configurada — mais leve e mais
// compatível entre clientes de e-mail. Sem ela, cai na versão embutida em base64 (funciona,
// mas alguns clientes, notadamente o app do Gmail, bloqueiam imagens data: URI).
const logoSrc = config.logoUrl || LOGO_DATA_URI;

/** Botão de ação: pílula em degradê dourado/laranja, igual ao .btn-gold do site. */
const button = (label: string, href: string) => `
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto 6px">
    <tr>
      <td align="center" bgcolor="${COLORS.gold}" style="border-radius:999px; background:${COLORS.gold}; background-image:linear-gradient(135deg, ${COLORS.orange}, ${COLORS.gold});">
        <a href="${href}" style="display:inline-block; padding:14px 32px; font-family:Arial,Helvetica,sans-serif; font-size:15px; font-weight:bold; color:#3b1d00; text-decoration:none; border-radius:999px;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;

/** Link secundário, discreto, para uma ação alternativa (ex.: "abrir minha loja também"). */
const secondaryLink = (label: string, href: string) => `
  <p style="margin:2px 0 0; text-align:center;">
    <a href="${href}" style="font-family:Arial,Helvetica,sans-serif; font-size:13.5px; font-weight:bold; color:${COLORS.blue}; text-decoration:none;">${escapeHtml(label)} →</a>
  </p>`;

/** Selo circular com ícone em degradê, centralizado no topo do conteúdo — a "vinheta" de cada e-mail. */
const badge = (glyph: string, from: string, to: string) => `
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 16px">
    <tr>
      <td align="center" valign="middle" bgcolor="${from}" style="width:60px; height:60px; border-radius:50%; background:${from}; background-image:linear-gradient(135deg, ${from}, ${to}); font-size:28px; line-height:60px;">
        ${glyph}
      </td>
    </tr>
  </table>`;

/** Card com passos numerados (onboarding, acompanhamento de pedido etc.), cada um com seu próprio ícone. */
const steps = (items: { glyph: string; title: string; text: string }[]) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;">
    ${items
      .map(
        (s, i) => `
      <tr>
        <td width="42" valign="top" style="padding:${i === 0 ? '0' : '14px'} 0 0;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" bgcolor="${COLORS.sand}" style="width:34px; height:34px; border-radius:50%; font-size:16px; line-height:34px;">${s.glyph}</td></tr></table>
        </td>
        <td valign="top" style="padding:${i === 0 ? '0' : '14px'} 0 0 12px; font-family:Arial,Helvetica,sans-serif;">
          <div style="font-size:14.5px; font-weight:bold; color:${COLORS.ink};">${escapeHtml(s.title)}</div>
          <div style="font-size:13.5px; color:${COLORS.muted}; line-height:1.5; margin-top:2px;">${s.text}</div>
        </td>
      </tr>`,
      )
      .join('')}
  </table>`;

/** Caixa de destaque colorida para avisos e informações importantes (link expira, dados da entrega etc.). */
const infoBox = (html: string, tone: 'sand' | 'blue' = 'sand') => {
  const bg = tone === 'blue' ? '#e4f1fc' : COLORS.sand;
  const border = tone === 'blue' ? '#bfe0f8' : '#f0e2b8';
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg}; border:1px solid ${border}; border-radius:14px; margin:6px 0 18px;">
    <tr><td style="padding:14px 16px; font-family:Arial,Helvetica,sans-serif; font-size:13.5px; line-height:1.6; color:${COLORS.ink};">${html}</td></tr>
  </table>`;
};

/** Ficha compacta de um anúncio: nome, categoria, condição, raridade e preço lado a lado. */
const productMeta = (p: { name: string; price?: number; category?: string; condition?: string; rarity?: string; setName?: string }) => {
  const chips = [
    p.category && CATEGORY_LABEL[p.category],
    p.condition && CONDITION_LABEL[p.condition],
    p.rarity && RARITY_LABEL[p.rarity],
    p.setName,
  ].filter(Boolean);
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.cream}; border:1px solid ${COLORS.line}; border-radius:14px; margin:4px 0 18px;">
    <tr><td style="padding:16px 18px;">
      <div style="font-family:'Trebuchet MS',Verdana,Arial,sans-serif; font-size:16px; font-weight:bold; color:${COLORS.ink};">${escapeHtml(p.name)}</div>
      ${chips.length ? `<div style="margin-top:6px; font-family:Arial,Helvetica,sans-serif; font-size:12.5px; color:${COLORS.muted};">${chips.map((c) => escapeHtml(String(c))).join(' · ')}</div>` : ''}
      ${typeof p.price === 'number' ? `<div style="margin-top:10px; font-family:Arial,Helvetica,sans-serif; font-size:19px; font-weight:bold; color:${COLORS.blueDark};">${brl(p.price)}</div>` : ''}
    </td></tr>
  </table>`;
};

/**
 * Envelope de todo e-mail: faixa com logo + nome em degradê azul→turquesa (mesmas cores do
 * header do site), cartão branco com o conteúdo e rodapé com a marca. Layout em tabelas
 * (inline styles, sem CSS externo) para renderizar igual no Gmail, Outlook etc.
 * `preheader` é o resumo que aparece ao lado do assunto na caixa de entrada.
 */
const layout = (preheader: string, title: { badgeHtml: string; text: string }, body: string) => `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0; padding:0; background:${COLORS.sand}; font-family:Arial,Helvetica,sans-serif;">
    <span style="display:none; max-height:0; overflow:hidden; opacity:0;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.sand};">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;">
            <tr>
              <td align="center" bgcolor="${COLORS.blue}" style="background:${COLORS.blue}; background-image:linear-gradient(135deg, ${COLORS.blue}, ${COLORS.turq}); border-radius:24px 24px 0 0; padding:28px 24px 24px;">
                <img src="${logoSrc}" width="64" height="64" alt="Itacaré TCG" style="display:block; margin:0 auto 10px; border-radius:50%; border:3px solid rgba(255,255,255,.85);" />
                <div style="font-family:'Trebuchet MS',Verdana,Arial,sans-serif; font-size:22px; font-weight:bold; color:#ffffff; letter-spacing:.5px;">Itacaré TCG</div>
                <div style="font-family:Arial,Helvetica,sans-serif; font-size:12px; color:#eaf6ff; margin-top:2px;">A magia encontra o mar</div>
              </td>
            </tr>
            <tr>
              <td bgcolor="#ffffff" style="background:#ffffff; border-radius:0 0 24px 24px; padding:36px 32px 30px; box-shadow:0 12px 28px rgba(10,74,168,.18);">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td align="center" style="padding-bottom:6px;">
                      ${title.badgeHtml}
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="font-family:'Trebuchet MS',Verdana,Arial,sans-serif; font-size:22px; font-weight:bold; color:${COLORS.ink}; padding-bottom:16px;">
                      ${escapeHtml(title.text)}
                    </td>
                  </tr>
                  <tr>
                    <td style="font-family:Arial,Helvetica,sans-serif; font-size:15px; line-height:1.6; color:${COLORS.ink};">
                      ${body}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:22px 12px 0; font-family:Arial,Helvetica,sans-serif; font-size:12px; line-height:1.7; color:${COLORS.muted};">
                Itacaré TCG · Itacaré, Bahia<br />
                Cartas, boosters e boxes direto de vendedores da costa baiana.<br />
                Este é um e-mail automático — não é preciso responder.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

/** Título com selo de ícone acima — o que aparece em `layout()` no lugar do `title` simples. */
const heading = (glyph: string, from: string, to: string, text: string) => ({ badgeHtml: badge(glyph, from, to), text });

const p = (html: string) => `<p style="margin:0 0 14px;">${html}</p>`;
const hint = (html: string) => `<p style="margin:14px 0 0; font-size:12.5px; color:${COLORS.muted}; text-align:center;">${html}</p>`;
const centered = (html: string) => `<div style="text-align:center;">${html}</div>`;
const sectionTitle = (text: string) => `<div style="font-family:'Trebuchet MS',Verdana,Arial,sans-serif; font-size:13px; font-weight:bold; color:${COLORS.muted}; text-transform:uppercase; letter-spacing:.6px; margin:22px 0 10px;">${escapeHtml(text)}</div>`;
const divider = () => `<div style="height:1px; background:${COLORS.line}; margin:20px 0;"></div>`;

const itemsTable = (items: { name: string; qty: number; price: number }[], extra?: { label: string; value: string }[]) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.cream}; border:1px solid ${COLORS.line}; border-radius:14px; padding:2px 18px; margin:6px 0 18px;">
    ${items
      .map(
        (i) => `<tr>
          <td style="padding:10px 0; border-bottom:1px solid ${COLORS.line}; font-size:14px; color:${COLORS.ink};">${escapeHtml(i.name)} <span style="color:${COLORS.muted}">× ${i.qty}</span></td>
          <td style="padding:10px 0; border-bottom:1px solid ${COLORS.line}; font-size:14px; text-align:right; white-space:nowrap; color:${COLORS.ink};">${brl(i.price * i.qty)}</td>
        </tr>`,
      )
      .join('')}
    ${(extra ?? [])
      .map(
        (e, i, arr) => `<tr>
          <td style="padding:${i === 0 ? '12' : '4'}px 0 ${i === arr.length - 1 ? '12' : '4'}px; font-size:13.5px; color:${COLORS.muted};">${escapeHtml(e.label)}</td>
          <td style="padding:${i === 0 ? '12' : '4'}px 0 ${i === arr.length - 1 ? '12' : '4'}px; font-size:13.5px; text-align:right; color:${COLORS.muted};">${escapeHtml(e.value)}</td>
        </tr>`,
      )
      .join('')}
  </table>`;

export const mails = {
  userWelcome: (name: string, email: string) =>
    sendEmail({
      to: { email, name },
      subject: 'Bem-vindo ao Itacaré TCG!',
      html: layout(
        'Sua conta foi criada — explore cartas, boosters e boxes de vendedores de Itacaré e de toda a costa da Bahia.',
        heading('🎴', COLORS.blue, COLORS.turq, `Bem-vindo(a), ${name}!`),
        p(`Sua conta em <strong>${escapeHtml(email)}</strong> foi criada com sucesso. Agora você faz parte de uma comunidade de colecionadores e vendedores de cartas espalhados por Itacaré e por toda a costa da Bahia — cartas avulsas, boosters lacrados, boxes de coleção e acessórios, tudo em um só lugar.`) +
          sectionTitle('Para começar') +
          steps([
            { glyph: '🔍', title: 'Explore o catálogo', text: `Filtre por categoria, tipo, condição (${Object.values(CONDITION_LABEL).join(', ')}) e raridade até achar exatamente o que procura.` },
            { glyph: '❤️', title: 'Monte sua lista de desejos', text: 'Clique no coração de qualquer anúncio para guardá-lo em Favoritos e acompanhar quando quiser.' },
            { glyph: '🛵', title: 'Escolha como recebe', text: 'Entrega rápida em Itacaré ou envio para toda a região da costa baiana — você escolhe no checkout.' },
          ]) +
          centered(button('Ver produtos', `${config.siteUrl}/produtos`)) +
          secondaryLink('Também quero vender minhas cartas', `${config.siteUrl}/vender`) +
          hint('Guarde este e-mail: ele confirma que a conta foi criada com este endereço. Se você não fez esse cadastro, pode ignorá-lo com segurança.'),
      ),
    }),

  sellerWelcome: (name: string, email: string) =>
    sendEmail({
      to: { email, name },
      subject: 'Sua loja está no ar — Itacaré TCG',
      html: layout(
        'Sua loja foi criada. Comece a anunciar seus cards agora mesmo.',
        heading('🏪', COLORS.mint, COLORS.turq, `Sua loja está no ar, ${name}!`),
        p(`Seu cadastro de vendedor em <strong>${escapeHtml(email)}</strong> foi concluído. A partir de agora você pode anunciar suas cartas, boosters e boxes para colecionadores de Itacaré e de toda a região.`) +
          infoBox('<strong>Como funciona a aprovação:</strong> todo anúncio novo passa por uma checagem rápida da nossa equipe antes de ficar visível na loja — normalmente em poucas horas. Você recebe um e-mail assim que ele for aprovado.') +
          sectionTitle('Dicas para vender mais rápido') +
          steps([
            { glyph: '📸', title: 'Fotos nítidas e com boa luz', text: 'Anúncios com fotos reais da carta, sem reflexo, geram muito mais confiança do que imagens genéricas.' },
            { glyph: '🏷️', title: 'Preço justo', text: 'Dê uma olhada em anúncios parecidos na plataforma antes de definir o seu valor.' },
            { glyph: '🔎', title: 'Condição honesta', text: `Use a escala oficial (${Object.values(CONDITION_LABEL).join(', ')}) — isso evita devoluções e reclamações.` },
          ]) +
          centered(p(`O pagamento (Pix ou na entrega) e a combinação da entrega são feitos direto com o comprador. Você recebe um e-mail a cada nova venda, com os itens e os dados para contato.`)) +
          centered(button('Abrir meu painel de vendedor', `${config.siteUrl}/vender/painel`)),
      ),
    }),

  passwordReset: (name: string, email: string, link: string) =>
    sendEmail({
      to: { email, name },
      subject: 'Redefinir sua senha — Itacaré TCG',
      html: layout(
        'Recebemos um pedido para redefinir sua senha. O link expira em 30 minutos.',
        heading('🔐', COLORS.violet, '#c04dff', 'Redefinição de senha'),
        p(`Olá, ${escapeHtml(name)}! Recebemos um pedido para redefinir a senha da conta <strong>${escapeHtml(email)}</strong>. Clique no botão abaixo para escolher uma nova senha.`) +
          centered(button('Criar uma nova senha', link)) +
          infoBox(
            `<strong>⏳ Expira em 30 minutos.</strong> Depois disso será preciso solicitar um novo link.<br/><strong>🔂 Uso único.</strong> Assim que a senha é trocada, este link deixa de funcionar.`,
          ) +
          p(`Se você não pediu essa redefinição, é seguro ignorar este e-mail — sua senha atual continua válida e nenhuma alteração será feita na sua conta.`) +
          hint('Por segurança, nunca compartilhamos este link nem pedimos sua senha por e-mail ou telefone.'),
      ),
    }),

  productPending: (
    product: { name: string; price: number; category: string; condition: string; rarity: string; setName: string },
    sellerName: string,
  ) =>
    config.adminEmail
      ? sendEmail({
          to: { email: config.adminEmail, name: 'Admin' },
          subject: `Novo anúncio pendente: ${product.name}`,
          html: layout(
            `${product.name} está aguardando aprovação.`,
            heading('📋', COLORS.gold, COLORS.orange, 'Novo anúncio para revisar'),
            p(`<strong>${escapeHtml(sellerName)}</strong> acabou de publicar um novo anúncio, que está aguardando sua aprovação antes de ficar visível na loja.`) +
              productMeta(product) +
              centered(p('Confira as fotos e a descrição completa no painel de administração antes de aprovar ou recusar.')) +
              centered(button('Abrir painel de admin', `${config.siteUrl}/admin`)),
          ),
        })
      : Promise.resolve(false),

  productStatus: (
    sellerEmail: string,
    sellerName: string,
    product: { name: string; price?: number; category?: string },
    status: string,
  ) => {
    const approved = status === 'ativo';
    const rejected = status === 'inativo';
    return sendEmail({
      to: { email: sellerEmail, name: sellerName },
      subject: approved ? `Anúncio aprovado: ${product.name}` : `Seu anúncio "${product.name}" agora está ${status}`,
      html: layout(
        `O status do seu anúncio mudou para ${status}.`,
        heading(approved ? '✅' : rejected ? '⏸️' : '🔄', approved ? COLORS.mint : COLORS.orange, approved ? COLORS.turq : COLORS.gold, approved ? 'Anúncio aprovado!' : `Anúncio ${escapeHtml(status)}`),
        p(`Olá, ${escapeHtml(sellerName)}! O status do seu anúncio mudou:`) +
          productMeta(product) +
          centered(
            approved
              ? p('Ele já está visível para todos os compradores da plataforma. Boas vendas! 🌊')
              : rejected
                ? p('Ele foi despublicado e não aparece mais para os compradores. Você pode revisar as informações e reenviar pelo seu painel de vendedor.')
                : p('Acompanhe os detalhes pelo seu painel de vendedor.'),
          ) +
          centered(button('Ver meu painel', `${config.siteUrl}/vender/painel`)),
      ),
    });
  },

  orderConfirmation: (
    buyerEmail: string,
    buyerName: string,
    order: {
      id: string;
      total: number;
      subtotal: number;
      deliveryFee: number;
      deliveryRegion: string;
      deliveryTime?: string;
      notes?: string;
      couponCode?: string;
      couponDiscount?: number;
      items: { name: string; qty: number; price: number }[];
    },
  ) =>
    sendEmail({
      to: { email: buyerEmail, name: buyerName },
      subject: `Pedido #${order.id.slice(-6).toUpperCase()} confirmado`,
      html: layout(
        `Total de ${brl(order.total)} — entrega em ${order.deliveryRegion}.`,
        heading('🧾', COLORS.blue, COLORS.turq, 'Recebemos seu pedido!'),
        p(`Olá, ${escapeHtml(buyerName)}! Seu pedido <strong>#${order.id.slice(-6).toUpperCase()}</strong> foi registrado e o(s) vendedor(es) já foram avisados.`) +
          sectionTitle('Itens do pedido') +
          itemsTable(order.items, [
            { label: 'Subtotal', value: brl(order.subtotal) },
            { label: 'Entrega', value: order.deliveryFee === 0 ? 'Grátis' : brl(order.deliveryFee) },
            ...(order.couponDiscount ? [{ label: `Cupom ${escapeHtml(order.couponCode ?? '')}`, value: `- ${brl(order.couponDiscount)}` }] : []),
            { label: 'Total', value: brl(order.total) },
          ]) +
          sectionTitle('Como funciona a partir daqui') +
          steps([
            { glyph: '1', title: 'Vendedor confirma', text: 'Cada vendedor recebe o aviso e confirma a disponibilidade dos itens.' },
            { glyph: '2', title: 'Combinação da entrega', text: `Entrega em ${escapeHtml(order.deliveryRegion)}${order.deliveryTime ? ` (prazo estimado: ${escapeHtml(order.deliveryTime)})` : ''}. O pagamento — Pix ou na entrega — é combinado direto com o vendedor.` },
            { glyph: '3', title: 'Acompanhe pelo painel', text: 'Você pode ver o status atualizado do pedido a qualquer momento na sua área de pedidos.' },
          ]) +
          (order.notes ? infoBox(`<strong>Sua observação:</strong> ${escapeHtml(order.notes)}`) : '') +
          centered(button('Acompanhar meu pedido', `${config.siteUrl}/pedido/${order.id}`)),
      ),
    }),

  paymentConfirmed: (
    buyerEmail: string,
    buyerName: string,
    order: { id: string; sellerName: string; amount: number; items: { name: string; qty: number; price: number }[] },
  ) =>
    sendEmail({
      to: { email: buyerEmail, name: buyerName },
      subject: `Pagamento confirmado — pedido #${order.id.slice(-6).toUpperCase()}`,
      html: layout(
        `Recebemos seu pagamento de ${brl(order.amount)} para ${order.sellerName}.`,
        heading('💳', COLORS.mint, COLORS.turq, 'Pagamento confirmado!'),
        p(`Olá, ${escapeHtml(buyerName)}! O Mercado Pago confirmou seu pagamento para <strong>${escapeHtml(order.sellerName)}</strong>, do pedido <strong>#${order.id.slice(-6).toUpperCase()}</strong>.`) +
          itemsTable(order.items, [{ label: 'Total pago', value: brl(order.amount) }]) +
          centered(p('O vendedor já foi avisado e vai preparar o envio.')) +
          centered(button('Acompanhar meu pedido', `${config.siteUrl}/pedido/${order.id}`)),
      ),
    }),

  orderCancelled: (
    buyerEmail: string,
    buyerName: string,
    order: { id: string; reason: string; items: { name: string; qty: number; price: number }[] },
  ) =>
    sendEmail({
      to: { email: buyerEmail, name: buyerName },
      subject: `Pedido #${order.id.slice(-6).toUpperCase()} cancelado`,
      html: layout(
        `Seu pedido foi cancelado: ${order.reason}`,
        heading('⏰', COLORS.orange, COLORS.gold, 'Pedido cancelado'),
        p(`Olá, ${escapeHtml(buyerName)}! Seu pedido <strong>#${order.id.slice(-6).toUpperCase()}</strong> foi cancelado: ${escapeHtml(order.reason)}`) +
          itemsTable(order.items) +
          centered(p('Os itens voltaram para a vitrine. Se ainda quiser comprar, é só fazer um novo pedido e concluir o pagamento a tempo.')) +
          centered(button('Ver a loja', config.siteUrl)),
      ),
    }),

  newSale: (
    sellerEmail: string,
    sellerName: string,
    order: { id: string; buyerName?: string; deliveryRegion?: string; items: { name: string; qty: number; price: number }[] },
  ) => {
    const total = order.items.reduce((n, i) => n + i.price * i.qty, 0);
    return sendEmail({
      to: { email: sellerEmail, name: sellerName },
      subject: `Nova venda: pedido #${order.id.slice(-6).toUpperCase()}`,
      html: layout(
        'Você tem uma nova venda. Combine o pagamento e a entrega com o comprador.',
        heading('💰', COLORS.gold, COLORS.orange, 'Você tem uma nova venda!'),
        p(`Olá, ${escapeHtml(sellerName)}! ${order.buyerName ? `<strong>${escapeHtml(order.buyerName)}</strong> confirmou` : 'Um comprador confirmou'} um pedido com os seus itens:`) +
          itemsTable(order.items, [{ label: 'Total desta venda', value: brl(total) }]) +
          sectionTitle('Próximos passos') +
          steps([
            { glyph: '📞', title: 'Combine com o comprador', text: `Entre em contato para confirmar o pagamento (Pix ou na entrega)${order.deliveryRegion ? ` e a entrega em ${escapeHtml(order.deliveryRegion)}` : ''}.` },
            { glyph: '📦', title: 'Separe os itens', text: 'Confira a condição de cada carta antes de embalar, igual descrito no anúncio.' },
            { glyph: '✅', title: 'Atualize o status', text: 'Marque o pedido como entregue no seu painel assim que finalizar.' },
          ]) +
          divider() +
          centered(button('Abrir meu painel de vendedor', `${config.siteUrl}/vender/painel`)),
      ),
    });
  },

  orderDelivered: (
    buyerEmail: string,
    buyerName: string,
    data: { id: string; sellerName?: string; needsPaymentConfirm?: boolean },
  ) => {
    const orderNum = data.id.slice(-6).toUpperCase();
    const orderUrl = `${config.siteUrl}/pedido/${data.id}`;
    const subject = data.needsPaymentConfirm
      ? `Pedido #${orderNum} entregue — confirme o recebimento e avalie!`
      : `Pedido #${orderNum} entregue — avalie sua experiência!`;
    const intro = data.needsPaymentConfirm
      ? `Olá, ${escapeHtml(buyerName)}! ${data.sellerName ? `<strong>${escapeHtml(data.sellerName)}</strong> informou` : 'Informamos'} que o seu pedido <strong>#${orderNum}</strong> foi entregue. Confirme o recebimento na página do pedido para liberar o pagamento ao vendedor e avalie como foi sua experiência!`
      : `Olá, ${escapeHtml(buyerName)}! Seu pedido <strong>#${orderNum}</strong>${data.sellerName ? ` com <strong>${escapeHtml(data.sellerName)}</strong>` : ''} foi marcado como entregue. Conte para a comunidade como foi sua compra — leva menos de 30 segundos!`;
    return sendEmail({
      to: { email: buyerEmail, name: buyerName },
      subject,
      html: layout(
        data.needsPaymentConfirm
          ? `Confirme o recebimento do pedido #${orderNum} para liberar o pagamento e avaliar a loja.`
          : `Seu pedido #${orderNum} foi entregue! Avalie a loja e ajude a comunidade.`,
        heading('⭐', COLORS.gold, COLORS.orange, 'Pedido entregue!'),
        p(intro) +
          centered(button(data.needsPaymentConfirm ? 'Confirmar recebimento e avaliar' : 'Avaliar pedido agora', orderUrl)),
      ),
    });
  },

  auctionWon: (
    buyerEmail: string,
    buyerName: string,
    data: {
      orderId: string;
      auctionTitle: string;
      sellerName: string;
      amount: number;
      windowHours: number;
      paymentMethod: 'mercadopago' | 'pix_direto';
      pixCode?: string;
      isSecondChance?: boolean;
    },
  ) => {
    const orderUrl = `${config.siteUrl}/pedido/${data.orderId}`;
    const title = data.isSecondChance ? 'Segunda chance: o lote agora é seu!' : 'Parabéns! Você venceu o leilão!';
    const subject = data.isSecondChance
      ? `⚡ Segunda chance no leilão: ${data.auctionTitle} — Itacaré TCG`
      : `🏆 Você venceu o leilão: ${data.auctionTitle} — Itacaré TCG`;
    const methodText =
      data.paymentMethod === 'pix_direto'
        ? `Pix direto para ${escapeHtml(data.sellerName)}`
        : 'Pix ou Mercado Pago (Loja Oficial Itacaré TCG)';

    return sendEmail({
      to: { email: buyerEmail, name: buyerName },
      subject,
      html: layout(
        `Você arrematou "${data.auctionTitle}" por ${brl(data.amount)}. Pague em até ${data.windowHours}h para garantir o lote.`,
        heading(data.isSecondChance ? '⚡' : '🏆', COLORS.gold, COLORS.orange, title),
        p(
          `Olá, ${escapeHtml(buyerName)}! ${
            data.isSecondChance
              ? 'O vencedor anterior não concluiu o pagamento a tempo e o lote passou para você como 2º colocado:'
              : 'Seu lance foi o vencedor do leilão abaixo:'
          }`,
        ) +
          itemsTable([{ name: data.auctionTitle, qty: 1, price: data.amount }], [
            { label: 'Vendedor', value: escapeHtml(data.sellerName) },
            { label: 'Forma de pagamento', value: methodText },
            { label: 'Prazo para pagamento', value: `${data.windowHours} horas` },
            { label: 'Total a pagar', value: brl(data.amount) },
          ]) +
          (data.pixCode
            ? infoBox(
                `<strong>📱 Pix Copia e Cola já gerado:</strong><br/><span style="font-family:monospace;font-size:12px;word-break:break-all;">${escapeHtml(data.pixCode)}</span><br/><br/>Você também pode escanear o QR Code direto na página do pedido.`,
              )
            : infoBox(
                `<strong>📱 Pagamento pronto na página do pedido:</strong> clique no botão abaixo para abrir o QR Code Pix e finalizar o pagamento.`,
              )) +
          centered(button('Abrir pedido e pagar agora', orderUrl)) +
          hint(
            `Conclua o pagamento dentro do prazo de ${data.windowHours}h para evitar cancelamento automático e strike na conta.`,
          ),
      ),
    });
  },
};
