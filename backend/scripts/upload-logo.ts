// Sobe frontend/public/logo.png para o Cloudinary e imprime a URL para colar em LOGO_URL no .env.
// Uso: npm run upload-logo -w backend  (precisa de CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET no backend/.env)
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudinaryEnabled, uploadImage } from '../src/cloudinary.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  if (!cloudinaryEnabled) {
    console.error('Cloudinary não configurado: preencha CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY e CLOUDINARY_API_SECRET em backend/.env primeiro.');
    process.exit(1);
  }
  const logoPath = path.resolve(__dirname, '../../frontend/public/logo.png');
  const buffer = await readFile(logoPath);
  const { url } = await uploadImage(buffer, 'itacare-tcg/site', 'logo');
  console.log('\nLogo enviada com sucesso!');
  console.log('Cole esta linha no seu backend/.env:\n');
  console.log(`LOGO_URL=${url}\n`);
}

main().catch((err) => {
  console.error('Falha ao subir a logo:', err.message ?? err);
  process.exit(1);
});
