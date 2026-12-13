import 'dotenv/config';
import crypto from 'node:crypto';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('Defina JWT_SECRET para rodar em produção.');
}

export const config = {
  port: Number(process.env.PORT ?? 3333),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/itacare-tcg',
  brevo: {
    apiKey: process.env.BREVO_API_KEY ?? '',
    senderEmail: process.env.BREVO_SENDER_EMAIL ?? '',
    senderName: process.env.BREVO_SENDER_NAME ?? 'Itacaré TCG',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
    apiKey: process.env.CLOUDINARY_API_KEY ?? '',
    apiSecret: process.env.CLOUDINARY_API_SECRET ?? '',
  },
  // URL pública da logo para os e-mails (ideal: hospedada no Cloudinary). Sem ela, cai numa versão
  // embutida em base64 — funciona, mas alguns clientes de e-mail bloqueiam imagens data: URI.
  logoUrl: process.env.LOGO_URL ?? '',
  // Só o destinatário do aviso de anúncio pendente (ver mail.ts) — não cria/promove conta nenhuma.
  adminEmail: process.env.ADMIN_EMAIL ?? '',
  // Sem JWT_SECRET, gera um segredo por execução (as sessões caem ao reiniciar a API).
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  isProd: process.env.NODE_ENV === 'production',
  siteUrl: process.env.SITE_URL ?? 'http://localhost:5180',
  apiUrl: process.env.API_URL ?? process.env.SITE_URL ?? 'http://localhost:3333',
  mercadoPago: {
    accessToken: process.env.MP_ACCESS_TOKEN ?? '',
    clientId: process.env.MP_CLIENT_ID ?? '',
    clientSecret: process.env.MP_CLIENT_SECRET ?? '',
    oauthRedirectUri:
      process.env.MP_OAUTH_REDIRECT_URI ??
      `${(process.env.API_URL ?? process.env.SITE_URL ?? 'http://localhost:3333').replace(/\/+$/, '')}/api/payments/mp/oauth/callback`,
  },
  encryptionKey: process.env.ENCRYPTION_KEY ?? '',
};
