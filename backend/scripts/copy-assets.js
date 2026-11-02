import fs from 'node:fs';
import path from 'node:path';

const files = ['jpCards.json', 'manualPromoCards.json'];

for (const name of files) {
  const src = path.resolve(`src/${name}`);
  const dest = path.resolve(`dist/${name}`);
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    console.log(`[build] Asset estático (${name}) copiado com sucesso para dist/`);
  } else {
    console.warn(`[build] Aviso: src/${name} não encontrado para cópia.`);
  }
}
