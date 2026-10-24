import { createLogger, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Enquanto a API ainda não conectou no banco (os primeiros segundos de todo `npm run start:dev`),
// toda chamada que chega aqui esbarra num proxy sem destino, e o Vite imprime um AggregateError com
// stack trace para cada uma. É ruído esperado e inofensivo — o front já tenta de novo sozinho
// (frontend/src/lib/api.ts) — então filtramos só essa mensagem específica do log; tudo o mais do
// Vite continua aparecendo normalmente.
const logger = createLogger();
const logError = logger.error.bind(logger);
logger.error = (msg, options) => {
  if (msg.includes('http proxy error')) return;
  logError(msg, options);
};

export default defineConfig({
  plugins: [react()],
  customLogger: logger,
  server: {
    port: 5180,
    // Expõe na rede local por padrão (sem precisar lembrar de passar --host toda vez) —
    // assim dá pra testar no celular acessando o IP do PC na mesma Wi-Fi/rede.
    host: true,
    // Libera os domínios do túnel ngrok (usado pra testar webhooks reais, tipo o do Mercado
    // Pago, que não alcançam localhost) — sem isso o Vite bloqueia qualquer Host desconhecido.
    allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.app', '.ngrok.io'],
    proxy: {
      '/api': {
        target: 'http://localhost:3333',
        configure(proxy) {
          let lastLog = 0;
          proxy.on('error', (err: NodeJS.ErrnoException, _req, res) => {
            // O front tenta de novo várias vezes por chamada (e várias chamadas saem juntas ao
            // carregar a página) — sem isso, uma única "API ainda subindo" viraria uma dezena de
            // linhas idênticas no terminal.
            const now = Date.now();
            if (now - lastLog > 1500) {
              console.log(`[proxy] API ainda não respondeu (${err.code ?? err.message}) — tentando de novo sozinho...`);
              lastLog = now;
            }
            if ('writeHead' in res && !res.headersSent) res.writeHead(503, { 'Content-Type': 'text/plain' });
            res.end('API indisponível');
          });
        },
      },
    },
  },
});
