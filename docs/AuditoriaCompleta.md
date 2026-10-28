# Relatório de Auditoria Técnica e de Segurança Completa (Ponta a Ponta)
## Itacaré TCG — Marketplace de Pokémon TCG da Costa do Cacau

---

**Data da Auditoria:** 28 de Outubro de 2026  
**Versão da Aplicação:** 1.0.0 (Node.js + Express + TypeScript + MongoDB + React 18 + Vite)  
**Status Geral:** ⚠️ **APROVADO COM RESSALVAS (Score Inicial: 76/100 🟡 — Bloqueadores de Produção Identificados)**  
**Escopo Auditado:** Segurança da Informação, Headers HTTP, Rate Limiting, RBAC & IDOR, Integração Mercado Pago & Webhooks, Infraestrutura de Produção, Hardcoded, SEO, Social Cards, Responsividade, Performance & Acessibilidade.

---

## 1. Sumário Executivo

A aplicação **Itacaré TCG** passou por uma auditoria completa de ponta a ponta, espelhando os critérios e o padrão rigoroso executado na aplicação **AlphaLabs NFC Placas & Tags** e nos sistemas do ecossistema AlphaLabs (`Pokéfolio`, `Liga Itabuna TCG` e `Dollar Bills`).

A aplicação possui uma arquitetura moderna, com excelente domínio de regras de negócio específicas para o mercado de TCG (cálculo de split de frete Melhor Envio, cálculo de comissão de produtos lacrados vs cartas avulsas, geração local de BR Code Pix EMV estático e busca multi-fonte com catálogo japonês local).

Contudo, para que a aplicação possa ser promovida para **Produção com Segurança e Resiliência**, foram detectadas vulnerabilidades críticas de infraestrutura e segurança de rede que impediriam a operação estável:
1. **Ausência de Security Headers (Helmet):** O servidor Express não possui proteção contra Clickjacking (`X-Frame-Options`), MIME Sniffing e injeções de script.
2. **Inconsistência de URL de Notificação de Pagamento:** O webhook do Mercado Pago aponta para `config.siteUrl` (endereço do frontend). Ao subir em arquitetura desacoplada (Frontend em CDN/Static Site e Backend em Web Service), o gateway de pagamento receberá 404/405 e os pedidos pagos nunca serão confirmados automaticamente.
3. **Falta de Rate Limiting Global e Proteção DoS:** Rotas públicas de busca (`/api/cards/search`, `/api/products`) não possuem limite de requisições, permitindo exaustão de conexões externas e CPU via regex.
4. **Falta de `credentials: 'include'` e Configuração de API no Frontend:** O cliente HTTP assume roteamento relativo local (`/api`) sem variável de ambiente explícita (`VITE_API_URL`), podendo quebrar os cookies de sessão (`itacare_session`) em domínios cruzados.
5. **Zero Cobertura de Testes Automatizados:** Não há bateria de testes automatizados para garantir que futuras atualizações não quebrem regras financeiras críticas (split de pagamentos, taxas de comissão e controle de estoque concorrente).
6. **Lacuna Completa de SEO e Social Cards:** Ausência de `robots.txt`, `sitemap.xml`, Meta Tags Open Graph e Twitter Cards, prejudicando o compartilhamento de anúncios e indexação orgânica.

---

## 2. Diagnóstico Detalhado por Categoria e Severidade

### Legenda de Severidade:
- 🔴 **Crítico (P0):** Bloqueador imediato para deploy em produção. Risco de falha de segurança, perda financeira ou quebra funcional do checkout.
- 🟠 **Alto (P1):** Risco significativo de SEO, infraestrutura instável, hardcoded ou regressões sem testes.
- 🟡 **Médio (P2):** Otimização de performance, timeouts de rede, sanitização e Core Web Vitals.
- 🟢 **Baixo (P3):** Usabilidade, acessibilidade (a11y) e polimento de interface.

---

### 🔴 Categoria 1: Segurança da Informação & Proteção de Dados (P0)

#### [C1] Ausência de `helmet` e Security Headers HTTP
* **Severidade:** 🔴 Crítica (P0)
* **Arquivos:** [`backend/package.json`](file:///d:/Repos/itacare-tcg/backend/package.json), [`backend/src/index.ts`](file:///d:/Repos/itacare-tcg/backend/src/index.ts)
* **Diagnóstico:** O backend Express não possui a biblioteca `helmet` instalada. As respostas HTTP não enviam cabeçalhos essenciais de proteção:
  - `X-Frame-Options: SAMEORIGIN` (proteção contra Clickjacking e iframes maliciosos);
  - `X-Content-Type-Options: nosniff` (prevenção contra MIME sniffing);
  - `Content-Security-Policy` (CSP restritiva para evitar XSS e injeção de scripts terceiros);
  - `Strict-Transport-Security` (HSTS para forçar tráfego exclusivamente HTTPS em produção);
  - `Referrer-Policy: strict-origin-when-cross-origin`.
* **Impacto:** Vulnerabilidade a ataques de engenharia social, embedding malicioso do marketplace e roubo de credenciais via iframe.
* **Solução:** Instalar `helmet` no backend e inicializar com política restritiva no `index.ts`.

#### [C2] Inconsistência Crítica em `notification_url` do Mercado Pago (Quebra de Webhook em Produção)
* **Severidade:** 🔴 Crítica (P0)
* **Arquivos:** [`backend/src/config.ts`](file:///d:/Repos/itacare-tcg/backend/src/config.ts), [`backend/src/mercadopago.ts`](file:///d:/Repos/itacare-tcg/backend/src/mercadopago.ts) (L36, L74), [`backend/.env.example`](file:///d:/Repos/itacare-tcg/backend/.env.example)
* **Diagnóstico:** Na criação da preferência (`createOfficialPreference`) e na criação do Pix Transparente (`createPixPayment`), a URL de notificação está montada como:
  ```ts
  notification_url: `${config.siteUrl}/api/payments/mp/webhook`
  ```
  `config.siteUrl` é a URL do FRONTEND (ex: `https://itacaretcg.com.br` ou `https://itacare-tcg.onrender.com`). Em produção, onde o frontend é servido como site estático (CDN) e o backend como Web Service (ex: `https://api.itacaretcg.com.br` ou `https://itacare-tcg-api.onrender.com`), o Mercado Pago enviará as notificações de confirmação de pagamento para a CDN estática, recebendo 404 Not Found.
* **Impacto:** Pagamentos aprovados no Mercado Pago nunca atualizarão o status do pedido para `pago`, travando a liberação de estoque e o repasse para os vendedores.
* **Solução:** Adicionar a variável `API_URL` em `config.ts` (com fallback inteligente para `SITE_URL` em desenvolvimento unificado) e utilizá-la na montagem do `notification_url`.

#### [C3] Rate Limiting Ausente em Rotas Públicas Pesadas & Risco de DoS
* **Severidade:** 🔴 Crítica (P0)
* **Arquivos:** [`backend/src/auth.ts`](file:///d:/Repos/itacare-tcg/backend/src/auth.ts), [`backend/src/index.ts`](file:///d:/Repos/itacare-tcg/backend/src/index.ts)
* **Diagnóstico:** Apenas as rotas de auth (`/register`, `/login`, `/forgot-password`) e `/api/products/offers/:catalogRef` usam o middleware `limiter`.
  Rotas de alto consumo computacional estão totalmente abertas:
  - `GET /api/cards/search`: dispara chamadas HTTP para APIs externas (PokémonTCG.io, Tcgdex, MYP Cards) e filtra arquivo JSON em memória de 1.3MB;
  - `GET /api/products`: aceita busca com regex arbitrário (`$or: [{ name: rx }, ...]`), suscetível a ReDoS;
  - `POST /api/delivery/quote`: consome cotação ao vivo dos Correios / Melhor Envio;
  - `POST /api/orders`: criação de pedidos sem throttling.
* **Impacto:** Qualquer script automatizado pode esgotar os limites das chaves de API externas, travar o loop de eventos do Node.js e derrubar o serviço.
* **Solução:** Criar limitadores específicos de busca, cotação e rotas gerais (`searchLimiter`, `quoteLimiter`, `generalLimiter`).

#### [C4] Webhook do Mercado Pago sem Rate Limiter e sem Proteção contra Abuso
* **Severidade:** 🔴 Crítica (P0)
* **Arquivos:** [`backend/src/payments.ts`](file:///d:/Repos/itacare-tcg/backend/src/payments.ts) (L104-L168)
* **Diagnóstico:** A rota `POST /api/payments/mp/webhook` aceita qualquer requisição pública e executa `fetchPayment(String(paymentId))` direto na API do Mercado Pago. Um atacante que envie requisições em massa com IDs aleatórios forçará o servidor a fazer requisições externas contínuas autenticadas, podendo causar suspensão do access token por rate limit do gateway.
* **Impacto:** Exaustão de sockets, saturação de banda e potencial bloqueio do token de integração.
* **Solução:** Adicionar rate limiter específico para webhooks e validar formato estrito do ID antes de invocar a API externa.

#### [C5] Falta de `credentials: 'include'` e Configuração Dinâmica de API no Frontend
* **Severidade:** 🔴 Crítica (P0)
* **Arquivos:** [`frontend/src/lib/api.ts`](file:///d:/Repos/itacare-tcg/frontend/src/lib/api.ts) (L524, L581, L590, L632)
* **Diagnóstico:** O wrapper `request()` e os métodos diretos de upload (`uploadImage`, `uploadAvatar`, `uploadSellerLogo`) utilizam `/api/...` de forma relativa sem enviar `credentials: 'include'`.
  No ambiente local funciona devido ao proxy do Vite (`target: http://localhost:3333`), mas em produção com domínios separados (ex.: frontend na Vercel/Render e backend em Render API), as requisições falharão e os cookies HttpOnly (`itacare_session`) serão descartados pelo navegador.
* **Impacto:** Impossibilidade de autenticação de clientes, lojistas e administradores em produção.
* **Solução:** Parametrizar a URL base com `import.meta.env.VITE_API_URL || '/api'` e garantir `credentials: 'include'` em todos os `fetch`.

---

### 🟠 Categoria 2: Infraestrutura, Hardcoded, SEO & Testes (P1)

#### [A1] Ausência de Meta Tags de SEO, Open Graph e Twitter Cards
* **Severidade:** 🟠 Alta (P1)
* **Arquivos:** [`frontend/index.html`](file:///d:/Repos/itacare-tcg/frontend/index.html)
* **Diagnóstico:** O arquivo HTML de entrada possui apenas `<title>` e `<meta name="viewport">`. Faltam:
  - `<meta name="description">` descritiva para o Google;
  - Open Graph tags: `og:title`, `og:description`, `og:image`, `og:url`, `og:type`, `og:locale`;
  - Twitter Card tags: `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`;
  - `<link rel="canonical">`.
* **Impacto:** Compartilhamentos de links de produtos e da loja em WhatsApp, Facebook, Instagram e Twitter ficam sem imagem de prévia (preview cinza/vazio).
* **Solução:** Inserir meta tags completas e padronizadas no `index.html`.

#### [A2] Ausência de `robots.txt` e `sitemap.xml`
* **Severidade:** 🟠 Alta (P1)
* **Arquivos:** [`frontend/public/`](file:///d:/Repos/itacare-tcg/frontend/public)
* **Diagnóstico:** Não existem os arquivos `robots.txt` e `sitemap.xml` para guiar os rastreadores de mecanismos de busca.
* **Impacto:** Dificuldade de indexação das páginas principais (`/`, `/produtos`, `/vender`, `/termos-de-uso`, `/privacidade`).
* **Solução:** Criar `robots.txt` permitindo indexação pública e `sitemap.xml` com as rotas estáticas e de catálogo.

#### [A3] Valores Hardcoded e Descompasso de Portas em Configurações
* **Severidade:** 🟠 Alta (P1)
* **Arquivos:** [`backend/src/config.ts`](file:///d:/Repos/itacare-tcg/backend/src/config.ts) (L29), [`backend/src/melhorEnvio.ts`](file:///d:/Repos/itacare-tcg/backend/src/melhorEnvio.ts) (L54)
* **Diagnóstico:**
  - `config.ts` define o fallback de `siteUrl` como `'http://localhost:5173'`, enquanto o Vite foi configurado para rodar na porta `5180`. Caso a variável `.env` falte localmente, o CORS rejeita o frontend.
  - `melhorEnvio.ts` contém o cabeçalho `'User-Agent': 'Itacare TCG (contato@itacaretcg.com.br)'` hardcoded.
* **Impacto:** Quebra silenciosa de CORS em novos ambientes de desenvolvimento e contato estático sem integração com as configurações dinâmicas do banco (`Settings`).
* **Solução:** Alinhar o fallback para `http://localhost:5180` e dinamizar os dados de contato.

#### [A4] Cópia de `jpCards.json` no Processo de Build de Produção
* **Severidade:** 🟠 Alta (P1)
* **Arquivos:** [`backend/package.json`](file:///d:/Repos/itacare-tcg/backend/package.json), [`backend/src/cardSearch.ts`](file:///d:/Repos/itacare-tcg/backend/src/cardSearch.ts)
* **Diagnóstico:** O script de build do backend executa apenas `tsc -p tsconfig.json`. O compilador TypeScript não copia arquivos JSON para a pasta `dist/`. Caso o container de produção execute `node dist/index.js` sem a presença do diretório `src/`, o catálogo de 1.3MB de cartas japonesas não é encontrado.
* **Impacto:** Queda no carregamento de cartas de sets japoneses exclusivos em produção.
* **Solução:** Adicionar etapa de cópia de assets estáticos no script de build do backend (`cpx` ou script Node nativo de cópia).

#### [A5] Ausência Total de Testes Automatizados (Zero Cobertura)
* **Severidade:** 🟠 Alta (P1)
* **Arquivos:** [`backend/package.json`](file:///d:/Repos/itacare-tcg/backend/package.json), [`backend/`](file:///d:/Repos/itacare-tcg/backend)
* **Diagnóstico:** Não há framework de testes configurado no backend (Jest/Vitest/Supertest).
  O marketplace possui regras financeiras de alta complexidade que não podem subir para produção sem validação de regressão:
  - Validação de CPF/CNPJ (`isValidCpf`, `isValidCnpj`);
  - Geração de BR Code Pix EMV e cálculo de CRC16 (`pix.ts`);
  - Regra de cálculo de comissão por degrau de volume (`commission.ts`);
  - Controle de concorrência e rollback de estoque (`Product.findOneAndUpdate` com `$inc`);
  - Endpoints de autenticação e proteção contra IDOR.
* **Impacto:** Qualquer alteração futura de código pode quebrar fluxos de pagamento e faturamento sem aviso prévio.
* **Solução:** Configurar suíte de testes com Vitest/Jest e cobrir as funções core de utilitários, cálculo financeiro e rotas de segurança.

---

### 🟡 Categoria 3: Performance, Imagens & Validações (P2)

#### [M1] Otimização e Formato das Imagens Estáticas
* **Severidade:** 🟡 Média (P2)
* **Arquivos:** [`frontend/public/logo.png`](file:///d:/Repos/itacare-tcg/frontend/public/logo.png), [`frontend/public/praia.jpg`](file:///d:/Repos/itacare-tcg/frontend/public/praia.jpg)
* **Diagnóstico:** A imagem `logo.png` tem 401KB e a imagem `praia.jpg` tem 192KB. Em conexões móveis (3G/4G no litoral da Bahia), isso afeta diretamente os índices de LCP (Largest Contentful Paint) e FCP (First Contentful Paint).
* **Impacto:** Atraso de carregamento e consumo desnecessário de dados dos usuários no primeiro acesso.
* **Solução:** Otimizar e converter assets estáticos para formato WebP com fallback adequado.

#### [M2] Ausência de Timeout Explícito em Chamadas Externas (Fetch)
* **Severidade:** 🟡 Média (P2)
* **Arquivos:** [`backend/src/cardSearch.ts`](file:///d:/Repos/itacare-tcg/backend/src/cardSearch.ts), [`backend/src/melhorEnvio.ts`](file:///d:/Repos/itacare-tcg/backend/src/melhorEnvio.ts), [`backend/src/mail.ts`](file:///d:/Repos/itacare-tcg/backend/src/mail.ts)
* **Diagnóstico:** As chamadas de `fetch` para serviços de terceiros (Brevo, Melhor Envio, PokémonTCG API) não passam `signal: AbortSignal.timeout(ms)`. Se um serviço terceiro entrar em degradação ou retenção de conexão, a requisição do usuário fica travada indefinidamente.
* **Impacto:** Enfileiramento de requisições e consumo de memória do servidor Node.js.
* **Solução:** Adicionar timeout de segurança de 8 a 10 segundos em todas as chamadas de rede externas.

#### [M3] Sanitização e Limite de Tamanho no Termo de Busca
* **Severidade:** 🟡 Média (P2)
* **Arquivos:** [`backend/src/index.ts`](file:///d:/Repos/itacare-tcg/backend/src/index.ts) (L156-L159)
* **Diagnóstico:** Na rota `GET /api/products`, o parâmetro `q` aceita strings de tamanho arbitrário que são compiladas em RegExp (`new RegExp(escapeRegex(q.trim()), 'i')`).
* **Impacto:** Risco de degradação de performance do MongoDB para strings de centenas de caracteres.
* **Solução:** Limitar o comprimento máximo de `q` a 60 caracteres no backend antes de criar o RegExp.

---

### 🟢 Categoria 4: Usabilidade, Acessibilidade (a11y) & UX (P3)

#### [B1] Atributos `autocomplete` em Formulários de Conta
* **Severidade:** 🟢 Baixa (P3)
* **Arquivos:** [`frontend/src/components/AuthModal.tsx`](file:///d:/Repos/itacare-tcg/frontend/src/components), [`frontend/src/pages/Profile.tsx`](file:///d:/Repos/itacare-tcg/frontend/src/pages/Profile.tsx)
* **Diagnóstico:** Inputs de senha e e-mail não indicam `autocomplete="email"`, `autocomplete="current-password"` ou `autocomplete="new-password"`.
* **Impacto:** Gerenciadores de senhas de navegadores e celulares não sugerem autopreenchimento com agilidade.
* **Solução:** Adicionar os atributos semânticos recomendados pela W3C.

#### [B2] Web App Manifest e PWA Readiness
* **Severidade:** 🟢 Baixa (P3)
* **Arquivos:** [`frontend/index.html`](file:///d:/Repos/itacare-tcg/frontend/index.html), [`frontend/public/`](file:///d:/Repos/itacare-tcg/frontend/public)
* **Diagnóstico:** Falta `manifest.json` com nome, cores e ícones para permitir "Adicionar à Tela Inicial" em dispositivos Android e iOS.
* **Impacto:** Perda de retenção e facilidade de acesso móvel para compradores e vendedores locais.
* **Solução:** Adicionar `manifest.json` e vincular no `<head>` do `index.html`.

---

## 3. Matriz Consolidada de Riscos e Prioridades

| ID | Severidade | Categoria | Descrição Sucinta | Arquivo(s) Chave |
|:---:|:---:|:---|:---|:---|
| **C1** | 🔴 Crítico | Segurança | Ausência de Helmet & Headers HTTP de Segurança | `backend/src/index.ts` |
| **C2** | 🔴 Crítico | Integrações | Inconsistência de URL no Webhook do Mercado Pago | `backend/src/mercadopago.ts`, `config.ts` |
| **C3** | 🔴 Crítico | Segurança | Falta de Rate Limiter em Buscas e Rotas Públicas | `backend/src/index.ts`, `auth.ts` |
| **C4** | 🔴 Crítico | Segurança | Webhook MP vulnerável a exaustão de requisições | `backend/src/payments.ts` |
| **C5** | 🔴 Crítico | Autenticação | Falta de `credentials: 'include'` e URL dinâmica | `frontend/src/lib/api.ts` |
| **A1** | 🟠 Alto | SEO & Social | Falta de Open Graph, Twitter Cards e Meta Desc | `frontend/index.html` |
| **A2** | 🟠 Alto | SEO & Infra | Ausência de `robots.txt` e `sitemap.xml` | `frontend/public/` |
| **A3** | 🟠 Alto | Hardcoded | Porta 5173/5180 descompassada e User-Agent fixo | `backend/src/config.ts`, `melhorEnvio.ts` |
| **A4** | 🟠 Alto | Build & Deploy | Cópia de `jpCards.json` no build de produção | `backend/package.json` |
| **A5** | 🟠 Alto | Qualidade | Zero testes automatizados em regras financeiras | `backend/tests/` |
| **M1** | 🟡 Médio | Performance | Imagens estáticas sem compressão WebP | `frontend/public/` |
| **M2** | 🟡 Médio | Resiliência | Ausência de timeouts com AbortSignal em APIs | `backend/src/cardSearch.ts`, `melhorEnvio.ts` |
| **M3** | 🟡 Médio | Segurança | Limite de tamanho no termo de busca RegExp | `backend/src/index.ts` |
| **B1** | 🟢 Baixo | a11y & UX | Atributos `autocomplete` em campos de senha | `frontend/src/pages/Profile.tsx` |
| **B2** | 🟢 Baixo | Mobile UX | Web App Manifest para instalação mobile | `frontend/public/manifest.json` |

---

*Documento técnico de auditoria elaborado e registrado em 28/10/2026.*
