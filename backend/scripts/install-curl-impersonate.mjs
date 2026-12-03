import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '0.6.1';
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEST_DIR = path.resolve(SCRIPT_DIR, '..', 'bin');
const BIN_PATH = path.join(DEST_DIR, 'curl-impersonate-chrome');

if (process.platform !== 'linux') {
  console.log('[curl-impersonate] Não é Linux, pulando download (dev local usa curl padrão).');
  process.exit(0);
}

if (fs.existsSync(BIN_PATH)) {
  console.log(`[curl-impersonate] Já instalado em ${DEST_DIR}, pulando download.`);
  process.exit(0);
}

const archTarget = process.arch === 'arm64' ? 'aarch64-linux-gnu' : 'x86_64-linux-gnu';
const url = `https://github.com/lwthiker/curl-impersonate/releases/download/v${VERSION}/curl-impersonate-v${VERSION}.${archTarget}.tar.gz`;
const tmpArchive = '/tmp/curl-impersonate.tar.gz';

fs.mkdirSync(DEST_DIR, { recursive: true });
console.log(`[curl-impersonate] Baixando ${url} ...`);
execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '60', url, '-o', tmpArchive], {
  stdio: 'inherit',
});
execFileSync('tar', ['xzf', tmpArchive, '-C', DEST_DIR], { stdio: 'inherit' });
fs.rmSync(tmpArchive, { force: true });

for (const entry of fs.readdirSync(DEST_DIR)) {
  if (entry.startsWith('curl-impersonate') || entry.startsWith('curl_chrome')) {
    try {
      fs.chmodSync(path.join(DEST_DIR, entry), 0o755);
    } catch {
      // ignore chmod errors on unexpected symlinks
    }
  }
}

if (!fs.existsSync(BIN_PATH)) {
  throw new Error(`[curl-impersonate] Binário esperado não encontrado após extração: ${BIN_PATH}`);
}

console.log(`[curl-impersonate] Instalado com sucesso em ${DEST_DIR}.`);
