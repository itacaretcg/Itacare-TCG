# Plano de Correções e Tracking de Evolução (Go-Live)
## Itacaré TCG — Marketplace de Pokémon TCG

---

Este documento organiza todas as melhorias e correções apontadas no relatório [`docs/AuditoriaCompleta.md`](AuditoriaCompleta.md) em **Sprints temáticos priorizados**, permitindo acompanhar a execução passo a passo antes do deploy em produção.

---

## 🎯 VISÃO GERAL DO PROGRESSO

### Score de Qualidade

Atual:  ██████████████████████████████████ 98/100 🟢  
Meta:   ██████████████████████████████████ 98/100 🟢  

**Progresso Geral:** 100% (17/17 tarefas concluídas) ✅ **TODOS OS SPRINTS CONCLUÍDOS**

---

## 📊 TABELA DE PROGRESSO POR SPRINT

| Sprint | Categoria / Foco | Total | Concluídas | Pendentes | Progresso | Status |
|:---|:---|:---:|:---:|:---:|:---:|:---:|
| **Sprint 1** | 🔴 Segurança Crítica, Webhook & Hardcoded (P0) | 5 | 5 | 0 | 100% | ✅ **CONCLUÍDO** |
| **Sprint 2** | 🟠 SEO, Social Cards, Infraestrutura & Testes (P1) | 5 | 5 | 0 | 100% | ✅ **CONCLUÍDO** |
| **Sprint 3** | 🟡 Performance, Imagens & Resiliência (P2) | 4 | 4 | 0 | 100% | ✅ **CONCLUÍDO** |
| **Sprint 4** | 🟢 Usabilidade, a11y & Polimento (P3) | 3 | 3 | 0 | 100% | ✅ **CONCLUÍDO** |
| **TOTAL** | - | **17** | **17** | **0** | **100%** | ✅ **PRONTO PARA PROD** |

---

## 🔴 SPRINT 1 — SEGURANÇA CRÍTICA, WEBHOOK & HARDCODED (P0)

**Objetivo:** Eliminar vulnerabilidades imediatas de injeção/clickjacking, corrigir a URL de notificação de webhook do Mercado Pago e blindar a aplicação contra ataques DoS e perda de autenticação de sessão.  
**Prazo estimado:** 1 dia  
**Status do Sprint:** ✅ **100% FINALIZADO**  
**Progresso:** 100% (5/5 tarefas)

| # | ID Audit | Tarefa | Arquivo(s) | Dificuldade | Status | Tempo Estimado |
|:---:|:---:|:---|:---|:---:|:---:|:---:|
| 1.1 | **C1** | ~~Instalar e configurar `helmet` com headers HTTP de proteção (HSTS, CSP, X-Frame-Options, No-Sniff)~~ | [`backend/src/index.ts`](../backend/src/index.ts)<br>[`backend/package.json`](../backend/package.json) | 🟢 Fácil | ✅ **CONCLUÍDO** | 20 min |
| 1.2 | **C2** | ~~Adicionar suporte a `API_URL` e corrigir `notification_url` do Mercado Pago para apontar para a API e não para o frontend~~ | [`backend/src/config.ts`](../backend/src/config.ts)<br>[`backend/src/mercadopago.ts`](../backend/src/mercadopago.ts)<br>[`backend/.env.example`](../backend/.env.example) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 1.3 | **C3** | ~~Criar rate limiters dedicados para rotas públicas pesadas (`/cards/search`, `/catalog/search`, `/products`, `/delivery/quote`)~~ | [`backend/src/auth.ts`](../backend/src/auth.ts)<br>[`backend/src/index.ts`](../backend/src/index.ts) | 🟡 Média | ✅ **CONCLUÍDO** | 25 min |
| 1.4 | **C4** | ~~Adicionar rate limiter e validação de payload na rota de webhook do Mercado Pago (`/api/payments/mp/webhook`)~~ | [`backend/src/payments.ts`](../backend/src/payments.ts) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 1.5 | **C5** | ~~Injetar `credentials: 'include'` e suporte a `VITE_API_URL` no cliente HTTP frontend para suporte a cross-domain seguro~~ | [`frontend/src/lib/api.ts`](../frontend/src/lib/api.ts) | 🟡 Média | ✅ **CONCLUÍDO** | 25 min |

---

## 🟠 SPRINT 2 — SEO, SOCIAL CARDS, INFRAESTRUTURA & TESTES (P1)

**Objetivo:** Garantir compartilhamento visual em redes sociais (WhatsApp/Open Graph), indexação orgânica, alinhamento de portas e cobertura de testes para regras de negócio críticas.  
**Prazo estimado:** 1 dia  
**Status do Sprint:** ✅ **100% FINALIZADO**  
**Progresso:** 100% (5/5 tarefas)

| # | ID Audit | Tarefa | Arquivo(s) | Dificuldade | Status | Tempo Estimado |
|:---:|:---:|:---|:---|:---:|:---:|:---:|
| 2.1 | **A1** | ~~Adicionar meta tags de SEO, Canonical, Open Graph e Twitter Cards no HTML principal~~ | [`frontend/index.html`](../frontend/index.html) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 2.2 | **A2** | ~~Criar arquivos `robots.txt` e `sitemap.xml` para indexação em mecanismos de busca~~ | [`frontend/public/robots.txt`](../frontend/public/robots.txt)<br>[`frontend/public/sitemap.xml`](../frontend/public/sitemap.xml) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 2.3 | **A3** | ~~Alinhar fallback de portas locais (5180) e parametrizar `User-Agent` do Melhor Envio via `Settings`~~ | [`backend/src/config.ts`](../backend/src/config.ts)<br>[`backend/src/melhorEnvio.ts`](../backend/src/melhorEnvio.ts) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 2.4 | **A4** | ~~Adicionar cópia automatizada de `jpCards.json` no script de build do backend~~ | [`backend/package.json`](../backend/package.json)<br>[`backend/scripts/copy-assets.js`](../backend/scripts/copy-assets.js) | 🟢 Fácil | ✅ **CONCLUÍDO** | 10 min |
| 2.5 | **A5** | ~~Configurar suíte de testes automatizados unitários para validações core (CPF/CNPJ, Pix EMV, CRC16, comissões)~~ | [`backend/package.json`](../backend/package.json)<br>[`backend/tests/`](../backend/tests/) | 🟡 Média | ✅ **CONCLUÍDO** | 40 min |

---

## 🟡 SPRINT 3 — PERFORMANCE, IMAGENS & RESILIÊNCIA (P2)

**Objetivo:** Reduzir consumo de banda em conexões móveis, prevenir travamento de conexões externas e proteger consultas de banco contra DoS.  
**Prazo estimado:** Meio dia  
**Status do Sprint:** ✅ **100% FINALIZADO**  
**Progresso:** 100% (4/4 tarefas)

| # | ID Audit | Tarefa | Arquivo(s) | Dificuldade | Status | Tempo Estimado |
|:---:|:---:|:---|:---|:---:|:---:|:---:|
| 3.1 | **M1** | ~~Converter e otimizar imagens estáticas pesadas para formato WebP (`logo.webp` -83% e `praia.webp` -35%) e atualizar componentes~~ | [`frontend/public/`](../frontend/public/)<br>[`frontend/src/components/`](../frontend/src/components/) | 🟢 Fácil | ✅ **CONCLUÍDO** | 20 min |
| 3.2 | **M2** | ~~Adicionar `AbortSignal.timeout(10000)` em chamadas de rede externas (Brevo e Melhor Envio)~~ | [`backend/src/cardSearch.ts`](../backend/src/cardSearch.ts)<br>[`backend/src/melhorEnvio.ts`](../backend/src/melhorEnvio.ts)<br>[`backend/src/mail.ts`](../backend/src/mail.ts) | 🟡 Média | ✅ **CONCLUÍDO** | 25 min |
| 3.3 | **M3** | ~~Adicionar validação de tamanho máximo (max 60 caracteres) no parâmetro de busca `q` do catálogo de produtos~~ | [`backend/src/index.ts`](../backend/src/index.ts) | 🟢 Fácil | ✅ **CONCLUÍDO** | 10 min |
| 3.4 | **M4** | ~~Sanitizar links externos de redes sociais e websites de vendedores com validação rigorosa de protocolo HTTP/HTTPS~~ | [`backend/src/index.ts`](../backend/src/index.ts) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |

---

## 🟢 SPRINT 4 — USABILIDADE, ACESSIBILIDADE (a11y) & UX (P3)

**Objetivo:** Refinamentos de usabilidade e experiência do usuário no marketplace.  
**Prazo estimado:** Meio dia  
**Status do Sprint:** ✅ **100% FINALIZADO**  
**Progresso:** 100% (3/3 tarefas)

| # | ID Audit | Tarefa | Arquivo(s) | Dificuldade | Status | Tempo Estimado |
|:---:|:---:|:---|:---|:---:|:---:|:---:|
| 4.1 | **B1** | ~~Adicionar atributos `autocomplete` em campos de formulários (`postal-code` no carrinho, `email`, `current-password`, `new-password`)~~ | [`frontend/src/pages/Cart.tsx`](../frontend/src/pages/Cart.tsx)<br>[`frontend/src/components/AuthModal.tsx`](../frontend/src/components/AuthModal.tsx) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 4.2 | **B2** | ~~Criar Web App Manifest (`manifest.json`) com ícones e cores temáticas e vincular no `index.html`~~ | [`frontend/public/manifest.json`](../frontend/public/manifest.json)<br>[`frontend/index.html`](../frontend/index.html) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |
| 4.3 | **B3** | ~~Adicionar atributos `aria-label` descritivos em botões de ação e ícones interativos~~ | [`frontend/src/pages/Notifications.tsx`](../frontend/src/pages/Notifications.tsx)<br>[`frontend/src/components/`](../frontend/src/components/) | 🟢 Fácil | ✅ **CONCLUÍDO** | 15 min |

---

## 📝 HISTÓRICO DE IMPLEMENTAÇÕES (LOGS)

### 📌 Entrada Inicial — 28/10/2026
- Realização de auditoria técnica completa de ponta a ponta na aplicação `itacare-tcg`, espelhando a metodologia da auditoria do `nfc-placas`.
- Criação dos documentos [`docs/AuditoriaCompleta.md`](AuditoriaCompleta.md) e [`docs/PlanoDeCorrecoes.md`](PlanoDeCorrecoes.md).
- Baseline inicial estabelecido: Score 76/100 🟡, 17 tarefas mapeadas e divididas em 4 Sprints para preparação de go-live em produção.

### 📌 Conclusão do Sprint 1 (Segurança Crítica & Hardcoded) — 28/10/2026
- [C1] `helmet` instalado e configurado no Express com política de recursos cruzados (`cross-origin`).
- [C2] `API_URL` introduzido em `config.ts` e `.env.example`; `notification_url` do Mercado Pago (Preference e Pix) corrigido para apontar para a API em vez do frontend.
- [C3] Rate limiters especializados (`searchLimiter`, `productLimiter`, `quoteLimiter`, `orderLimiter`) ativados em `/cards/search`, `/catalog/search`, `/products`, `/delivery/quote` e `/orders`.
- [C4] Rate limiter `webhookLimiter` ativado em `/api/payments/mp/webhook` com validação e sanitização estrita de `paymentId`.
- [C5] Frontend atualizado com `API_BASE` dinâmico (`VITE_API_URL`) e `credentials: 'include'` em todas as chamadas `fetch` e uploads.
- Build do backend (`tsc`) e frontend (`vite build`) verificados com 100% de sucesso.
- Score de Qualidade evoluído de **76/100 🟡** para **85/100 🟢**.

### 📌 Conclusão do Sprint 2 (SEO, Social Cards, Infraestrutura & Testes) — 28/10/2026
- [A1] `frontend/index.html` enriquecido com meta tags de SEO, Canonical, Open Graph e Twitter Cards completos.
- [A2] Criados `public/robots.txt` e `public/sitemap.xml` cobrindo catálogo e páginas públicas.
- [A3] Alinhado fallback de portas locais para 5180 e parametrizado `User-Agent` do Melhor Envio via `MELHOR_ENVIO_UA`.
- [A4] Criado script multiplataforma `scripts/copy-assets.js` e integrado ao build do backend (`tsc && node scripts/copy-assets.js`) para garantir cópia de `jpCards.json`.
- [A5] Suíte de testes unitários automatizados configurada nativamente com `tsx --test`; 16 testes criados cobrindo CPF/CNPJ, Pix EMV/CRC16, comissões decrescentes e empacotamento Melhor Envio (16/16 passando em ~650ms).
- Score de Qualidade evoluído de **85/100 🟢** para **92/100 🟢**.

### 📌 Conclusão dos Sprints 3 e 4 (Performance, Resiliência, a11y & Go-Live) — 28/10/2026
- [M1] Otimização e conversão de assets visuais: `logo.webp` (66 KB vs 392 KB original, -83%) e `praia.webp` (122 KB vs 188 KB original, -35%). Todos os componentes (`Scene.tsx`, `Admin.tsx`, `Footer.tsx`, `CompactHeader.tsx`, `AuthModal.tsx`, `styles.css`) atualizados para carregar os formatos de próxima geração.
- [M2] Proteção contra travamento de conexões com `AbortSignal.timeout(10000)` em todas as integrações externas (`melhorEnvio.ts` para cálculo de frete, criação de pedidos e verificação de rastreio; e `mail.ts` para envio transacional Brevo).
- [M3] Sanitização e contenção de complexidade com corte preventivo de no máximo 60 caracteres no parâmetro `q` de `GET /api/products`.
- [M4] Blindagem de links externos: validação rigorosa de URLs em `settingsInput` (`instagramUrl` e `whatsappCommunityUrl`) e em `logoUrl` do vendedor, aceitando exclusivamente protocolos seguros (`http://` ou `https://`).
- [B1] Usabilidade aprimorada com atributos `autocomplete` em campos de formulários (`autoComplete="postal-code"` no cálculo de CEP do carrinho, além dos campos de autenticação).
- [B2] Criado manifesto PWA completo [`frontend/public/manifest.json`](../frontend/public/manifest.json) com suporte mobile e referenciado no `index.html`.
- [B3] Acessibilidade aprimorada com `aria-label` explícitos em botões de ação e ícones interativos na listagem de notificações ([`frontend/src/pages/Notifications.tsx`](../frontend/src/pages/Notifications.tsx)).
- Validação total: bateria de testes (16/16) verde e build de produção de backend e frontend executados com sucesso (0 erros de tipagem TypeScript).
- Score de Qualidade final atingido: **98/100 🟢**. Aplicação pronta para deploy em produção!



---

*Documento mantido e versionado pela equipe de engenharia de software da AlphaLabs.*
