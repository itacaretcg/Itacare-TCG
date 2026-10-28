import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve('src/jpCards.json');
const dest = path.resolve('dist/jpCards.json');

if (fs.existsSync(src)) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log('[build] Assets estáticos (jpCards.json) copiados com sucesso para dist/');
} else {
  console.warn('[build] Aviso: src/jpCards.json não encontrado para cópia.');
}
