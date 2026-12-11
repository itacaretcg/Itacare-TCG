import fs from 'node:fs';
import path from 'node:path';

const files = ['jpCards.json', 'manualPromoCards.json', 'me30thCards.json', 'gemPackCards.json'];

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

// Copia o catálogo de cards dos novos TCGs (One Piece, DBS, Gundam, etc.)
const catalogsSrcDir = path.resolve('src/catalogs');
const catalogsDestDir = path.resolve('dist/catalogs');

if (fs.existsSync(catalogsSrcDir)) {
  fs.mkdirSync(catalogsDestDir, { recursive: true });
  const catalogFiles = fs.readdirSync(catalogsSrcDir).filter((f) => f.endsWith('.json'));
  for (const file of catalogFiles) {
    fs.copyFileSync(path.join(catalogsSrcDir, file), path.join(catalogsDestDir, file));
    console.log(`[build] Catálogo (${file}) copiado com sucesso para dist/catalogs/`);
  }
}
