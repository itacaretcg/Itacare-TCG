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
  // A imagem original tem ~400KB — pesada para o cabeçalho de um e-mail (exibido a 64px).
  // Pede ao Cloudinary uma versão pequena e otimizada (~20KB) via transformação na própria URL,
  // sem precisar subir o arquivo de novo.
  const smallUrl = url.replace('/upload/', '/upload/w_128,h_128,c_fill,q_auto,f_auto/');
  console.log('\nLogo enviada com sucesso!');
  console.log('Cole esta linha no seu backend/.env:\n');
  console.log(`LOGO_URL=${smallUrl}\n`);
}

main().catch((err) => {
  console.error('Falha ao subir a logo:', err.message ?? err);
  process.exit(1);
});
