import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

async function convert() {
  const publicDir = path.resolve('frontend/public');
  const logoSrc = path.join(publicDir, 'logo.png');
  const logoDest = path.join(publicDir, 'logo.webp');
  const praiaSrc = path.join(publicDir, 'praia.jpg');
  const praiaDest = path.join(publicDir, 'praia.webp');

  if (fs.existsSync(logoSrc)) {
    await sharp(logoSrc).webp({ quality: 85 }).toFile(logoDest);
    const origSize = fs.statSync(logoSrc).size;
    const newSize = fs.statSync(logoDest).size;
    console.log(`logo.webp gerado: ${Math.round(origSize / 1024)}KB -> ${Math.round(newSize / 1024)}KB (${Math.round((1 - newSize / origSize) * 100)}% de redução)`);
  }

  if (fs.existsSync(praiaSrc)) {
    await sharp(praiaSrc).webp({ quality: 80 }).toFile(praiaDest);
    const origSize = fs.statSync(praiaSrc).size;
    const newSize = fs.statSync(praiaDest).size;
    console.log(`praia.webp gerado: ${Math.round(origSize / 1024)}KB -> ${Math.round(newSize / 1024)}KB (${Math.round((1 - newSize / origSize) * 100)}% de redução)`);
  }
}

convert().catch((err) => {
  console.error('Erro na conversão para WebP:', err);
  process.exit(1);
});
