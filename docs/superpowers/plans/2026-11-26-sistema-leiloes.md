# Plano de Implementação: Sistema de Leilões Autônomo - Itacaré TCG

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar o subsistema autônomo de leilões com criação exclusiva por admins, disputa por Proxy Bidding com Anti-Sniping, atualizações em tempo real via Server-Sent Events (SSE), conversão automática em pedido no marketplace e recuperação por 2º colocado em caso de calote.

**Architecture:** Módulo backend modular desacoplado (`biddingEngine`, `auctionWorker`, `auctionEvents`, `auctionRoutes`) integrado ao Mongoose e às rotas existentes do Express, sincronizado com o frontend React via SSE nativo (`EventSource`) e componentes especializados para exibição de lotes, sala de disputa ao vivo e painel administrativo de curadoria.

**Tech Stack:** Node.js 20+, TypeScript 5.7, Express 4, Mongoose 9, Node Native Test Runner (`node:test`), React 18, Vite 6, Tailwind/CSS nativo, Server-Sent Events (SSE).

**Spec:** [`docs/superpowers/specs/2026-11-26-sistema-leiloes-design.md`](file:///d:/Repos/itacare-tcg/docs/superpowers/specs/2026-11-26-sistema-leiloes-design.md)

## Global Constraints

- Backend estritamente tipado em TypeScript (`strict: true`).
- Zero bibliotecas externas pesadas para tempo real (sem Socket.io; usar SSE nativo com streaming HTTP).
- Concorrência de lances blindada por transações Mongoose ou travas atômicas (`findOneAndUpdate`).
- Valores de `maxBid` estritamente confidenciais; nunca expostos em endpoints públicos.
- Respeitar estritamente convenções de código do repositório (ESM imports com `.js`, testes em `backend/tests/*.test.ts`).

## Review Focus

1. **Dois lances simultâneos no mesmo milissegundo:** Ambos tentam atualizar `currentPrice`; o motor deve serializar atomicamente sem perder o `maxBid` real de nenhum participante.
2. **Lance nos últimos 120 segundos:** O cronômetro deve estender exatamente para `now + 120s` e notificar todos os clientes SSE sem dessincronização de relógio.
3. **Usuário com 2+ strikes de inadimplência:** O sistema deve rejeitar novos lances com HTTP 403 e mensagem clara.
4. **Vencedor que não paga em 24h:** O worker cancela o pedido antigo, aplica strike e oferece o lote imediatamente ao 2º colocado com novo prazo de 24h.
5. **Queda de conexão SSE no cliente:** O browser deve reconectar automaticamente e receber o estado mais recente (`INIT` / `AUCTION_UPDATE`) sem precisar de F5 manual.

---

### Task 1: Schemas Mongoose e Tipos (`Auction`, `Bid`, `User.auctionStrikes`)

**Files:**
- Modify: `backend/src/models.ts`
- Test: `backend/tests/auctionModel.test.ts`

**Interfaces:**
- Consumes: `IUser`, `IOrder` em `backend/src/models.ts`.
- Produces: `Auction`, `Bid`, `IAuction`, `IBid` exportados em `backend/src/models.ts`.

- [ ] **Step 1: Escrever teste de validação dos Schemas**

```typescript
// backend/tests/auctionModel.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Auction, Bid } from '../src/models.js';

describe('Auction & Bid Mongoose Schemas', () => {
  it('deve instanciar um modelo de Auction com valores padrão obrigatórios', () => {
    const auction = new Auction({
      title: 'Charizard Base Set',
      game: 'pokemon',
      condition: 'NM',
      photos: ['https://res.cloudinary.com/demo/image/upload/sample.jpg'],
      startingPrice: 100,
      currentPrice: 100,
      startTime: new Date(),
      endTime: new Date(Date.now() + 86400000),
      createdBy: '507f1f77bcf86cd799439011'
    });
    assert.equal(auction.antiSnipingSeconds, 120);
    assert.equal(auction.status, 'scheduled');
    assert.equal(auction.paymentStatus, 'none');
    assert.equal(auction.totalBids, 0);
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Run: `npm test -w backend -- tests/auctionModel.test.ts`  
Expected: FAIL com "Auction is not defined" ou erro de import.

- [ ] **Step 3: Implementar Schemas em `backend/src/models.ts`**

Adicionar as interfaces `IAuction`, `IBid`, o campo `auctionStrikes: { type: Number, default: 0 }` no `UserSchema` e os schemas `auctionSchema` e `bidSchema` com índices compostos (`auctionId + createdAt`, `status + endTime`).

- [ ] **Step 4: Rodar teste para verificar aprovação**

Run: `npm test -w backend -- tests/auctionModel.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/models.ts backend/tests/auctionModel.test.ts
git commit -m "feat(auctions): schemas mongoose para Auction e Bid com índices"
```

---

### Task 2: Motor de Lances e Proxy Bidding (`backend/src/biddingEngine.ts`)

**Files:**
- Create: `backend/src/biddingEngine.ts`
- Test: `backend/tests/biddingEngine.test.ts`

**Interfaces:**
- Consumes: `IAuction`, `IBid` de `backend/src/models.ts`.
- Produces: 
  - `getMinIncrement(currentPrice: number): number`
  - `evaluateProxyBid(params: EvaluateBidParams): BiddingResult`
  - `calculateAntiSniping(endTime: Date, antiSnipingSeconds: number, now?: Date): { extended: boolean; newEndTime: Date }`

- [ ] **Step 1: Escrever testes unitários do motor de lances**

```typescript
// backend/tests/biddingEngine.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getMinIncrement, evaluateProxyBid, calculateAntiSniping } from '../src/biddingEngine.js';

describe('Bidding Engine (Proxy Bidding & Anti-Sniping)', () => {
  it('deve calcular corretamente a tabela de incrementos dinâmicos', () => {
    assert.equal(getMinIncrement(25), 2);
    assert.equal(getMinIncrement(50), 2);
    assert.equal(getMinIncrement(50.01), 5);
    assert.equal(getMinIncrement(150), 5);
    assert.equal(getMinIncrement(250), 10);
    assert.equal(getMinIncrement(1500), 50);
  });

  it('deve resolver disputa de proxy bidding corretamente', () => {
    // Primeiro lance: usuário A entra com maxBid 100 em leilão que começa em 50
    const res1 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: 50,
      currentWinnerId: undefined,
      currentLeaderMaxBid: 0,
      newBidUserId: 'userA',
      newMaxBid: 100
    });
    assert.equal(res1.winnerId, 'userA');
    assert.equal(res1.newCurrentPrice, 50);

    // Segundo lance: usuário B entra com maxBid 70 (menor que o teto de A)
    const res2 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: res1.newCurrentPrice,
      currentWinnerId: res1.winnerId,
      currentLeaderMaxBid: 100,
      newBidUserId: 'userB',
      newMaxBid: 70
    });
    assert.equal(res2.winnerId, 'userA'); // A continua ganhando
    assert.equal(res2.newCurrentPrice, 75); // 70 + incremento de 5

    // Terceiro lance: usuário C entra com maxBid 120 (supera o teto de A)
    const res3 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: res2.newCurrentPrice,
      currentWinnerId: res2.winnerId,
      currentLeaderMaxBid: 100,
      newBidUserId: 'userC',
      newMaxBid: 120
    });
    assert.equal(res3.winnerId, 'userC'); // C assume a liderança
    assert.equal(res3.newCurrentPrice, 105); // Teto de A (100) + incremento de 5
  });

  it('deve estender o prazo quando o lance ocorre nos últimos 120s', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    const endingSoon = new Date('2026-11-26T12:01:00Z'); // Faltam 60s
    const res = calculateAntiSniping(endingSoon, 120, now);
    assert.equal(res.extended, true);
    assert.equal(res.newEndTime.getTime(), now.getTime() + 120000);
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Run: `npm test -w backend -- tests/biddingEngine.test.ts`  
Expected: FAIL com módulo inexistente.

- [ ] **Step 3: Implementar `backend/src/biddingEngine.ts`**

Implementar `getMinIncrement`, `evaluateProxyBid` e `calculateAntiSniping` com validações matemáticas estritas e imutabilidade de dados.

- [ ] **Step 4: Rodar teste para verificar aprovação**

Run: `npm test -w backend -- tests/biddingEngine.test.ts`  
Expected: PASS com 100% de cobertura das regras.

- [ ] **Step 5: Commit**

```bash
git add backend/src/biddingEngine.ts backend/tests/biddingEngine.test.ts
git commit -m "feat(auctions): motor de proxy bidding e calculo anti-sniping"
```

---

### Task 3: Worker Autônomo e Resgate Anti-Calote (`backend/src/auctionWorker.ts`)

**Files:**
- Create: `backend/src/auctionWorker.ts`
- Test: `backend/tests/auctionWorker.test.ts`

**Interfaces:**
- Consumes: `Auction`, `Bid`, `Order`, `User` de `backend/src/models.ts`.
- Produces: 
  - `processScheduledAuctions(now?: Date): Promise<number>`
  - `processExpiredAuctions(now?: Date): Promise<number>`
  - `processUnpaidDefaults(now?: Date): Promise<number>`
  - `startAuctionWorker(intervalMs?: number): NodeJS.Timeout`

- [ ] **Step 1: Escrever testes do worker**

```typescript
// backend/tests/auctionWorker.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldCloseAuction, shouldTriggerDefault } from '../src/auctionWorker.js';

describe('Auction Lifecycle & Anti-Default Sentinel', () => {
  it('deve identificar leilão ativo cujo prazo expirou', () => {
    const now = new Date('2026-11-26T15:00:00Z');
    const expiredAuction = { status: 'active', endTime: new Date('2026-11-26T14:59:59Z') };
    assert.equal(shouldCloseAuction(expiredAuction, now), true);
  });

  it('deve identificar inadimplência quando paymentDeadline expira', () => {
    const now = new Date('2026-11-27T15:00:00Z');
    const unpaidAuction = {
      status: 'ended',
      paymentStatus: 'pending',
      paymentDeadline: new Date('2026-11-27T14:59:59Z')
    };
    assert.equal(shouldTriggerDefault(unpaidAuction, now), true);
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Run: `npm test -w backend -- tests/auctionWorker.test.ts`  
Expected: FAIL com funções não encontradas.

- [ ] **Step 3: Implementar `backend/src/auctionWorker.ts`**

Criar as funções de transição de estado, criação automática de `Order` no Mongoose, disparo de e-mails/alertas e o loop seguro de background com `setInterval`.

- [ ] **Step 4: Rodar teste para verificar aprovação**

Run: `npm test -w backend -- tests/auctionWorker.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/auctionWorker.ts backend/tests/auctionWorker.test.ts
git commit -m "feat(auctions): worker autonomo de fechamento de martelo e anti-calote"
```

---

### Task 4: Hub SSE em Tempo Real e Rotas da API (`backend/src/auctionRoutes.ts`)

**Files:**
- Create: `backend/src/auctionEvents.ts`
- Create: `backend/src/auctionRoutes.ts`
- Modify: `backend/src/index.ts`
- Test: `backend/tests/auctionRoutes.test.ts`

**Interfaces:**
- Consumes: `biddingEngine.ts`, `models.ts`, `auth.ts` (middleware `requireAuth`, `requireAdmin`).
- Produces: Router Express em `/api/auctions` e `/api/admin/auctions`.

- [ ] **Step 1: Escrever teste de integração das rotas de leilão**

```typescript
// backend/tests/auctionRoutes.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { maskUsername } from '../src/auctionRoutes.js';

describe('Auction Routes & Privacy Obfuscation', () => {
  it('deve ofuscar o nome de usuário corretamente para privacidade pública', () => {
    assert.equal(maskUsername('Wallax'), 'W***x');
    assert.equal(maskUsername('Joao'), 'J***o');
    assert.equal(maskUsername('Al'), 'A***');
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Run: `npm test -w backend -- tests/auctionRoutes.test.ts`  
Expected: FAIL com módulo não encontrado.

- [ ] **Step 3: Implementar `auctionEvents.ts` e `auctionRoutes.ts`**

- `auctionEvents.ts`: EventEmitter com conexões SSE ativas, broadcast de `AUCTION_UPDATE`, heartbeat a cada 25s e cleanup de conexões fechadas.
- `auctionRoutes.ts`:
  - `GET /api/auctions` (listagem com filtros)
  - `GET /api/auctions/:id` (detalhe público com histórico ofuscado)
  - `GET /api/auctions/:id/stream` (SSE stream HTTP)
  - `POST /api/auctions/:id/bid` (envio de lance com auth e transação atômica)
  - `POST /api/admin/auctions` (criação restrita a admin com Zod)
  - `POST /api/admin/auctions/:id/cancel` (cancelamento emergencial)
- Conectar o router e iniciar o worker em `backend/src/index.ts`.

- [ ] **Step 4: Rodar teste para verificar aprovação**

Run: `npm test -w backend -- tests/auctionRoutes.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/auctionEvents.ts backend/src/auctionRoutes.ts backend/src/index.ts backend/tests/auctionRoutes.test.ts
git commit -m "feat(auctions): rotas rest e endpoint sse para streaming em tempo real"
```

---

### Task 5: Frontend - Client de API e Hook SSE (`frontend/src/hooks/useAuctionStream.ts`)

**Files:**
- Create: `frontend/src/services/auctionService.ts`
- Create: `frontend/src/hooks/useAuctionStream.ts`

**Interfaces:**
- Consumes: Endpoint SSE `/api/auctions/:id/stream` e endpoints REST `/api/auctions`.
- Produces:
  - `useAuctionStream(auctionId: string)`: `{ auction, bids, isConnected, timeLeft, isExtended }`
  - `placeBid(auctionId: string, maxBid: number): Promise<BidResponse>`

- [ ] **Step 1: Implementar `auctionService.ts`**

Adicionar chamadas tipadas para listar leilões, obter detalhes e emitir lance.

- [ ] **Step 2: Implementar `useAuctionStream.ts`**

Implementar hook com `EventSource` nativo do browser, gerenciando reconnect automático, atualização do estado local em tempo real e cálculo suave do countdown a cada 1 segundo.

- [ ] **Step 3: Validar compilação do TypeScript no Frontend**

Run: `npm run build -w frontend`  
Expected: Sucesso sem erros de tipagem.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/services/auctionService.ts frontend/src/hooks/useAuctionStream.ts
git commit -m "feat(frontend): client api de leiloes e hook de sincronizacao sse"
```

---

### Task 6: Frontend - Vitrine e Sala de Disputa ao Vivo

**Files:**
- Create: `frontend/src/pages/AuctionsPage.tsx`
- Create: `frontend/src/pages/AuctionDetailPage.tsx`
- Modify: `frontend/src/App.tsx` (registro das rotas `/leiloes` e `/leiloes/:id`)

**Interfaces:**
- Consumes: `useAuctionStream`, `auctionService`.
- Produces: Páginas navegáveis com suporte mobile-first.

- [ ] **Step 1: Criar componente `AuctionsPage.tsx`**

Vitrine dividida em abas ("Ao Vivo", "Agendados", "Encerrados"), exibindo cards com fotos reais das cartas, selo de raridade/jogo, preço atual e relógio regressivo.

- [ ] **Step 2: Criar componente `AuctionDetailPage.tsx`**

Sala de disputa ao vivo com:
- Galeria de fotos frente/verso em alta definição com zoom.
- Painel SSE com status individual (🟢 "Você está vencendo" / 🔴 "Você foi superado").
- Alerta visual animado quando o anti-sniping estender o tempo.
- Input de lance com botões de atalho (`+R$ 2`, `+R$ 5`, `+R$ 10`).
- Histórico dos últimos lances em tempo real com nomes ofuscados.

- [ ] **Step 3: Registrar rotas em `frontend/src/App.tsx` e na barra de navegação**

Adicionar link "Leilões" na barra superior e rotas `/leiloes` e `/leiloes/:id`.

- [ ] **Step 4: Testar build do frontend**

Run: `npm run build -w frontend`  
Expected: Build concluído com sucesso.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/AuctionsPage.tsx frontend/src/pages/AuctionDetailPage.tsx frontend/src/App.tsx
git commit -m "feat(frontend): paginas de vitrine de leiloes e sala de lances ao vivo"
```

---

### Task 7: Frontend - Painel Administrativo de Criação e Auditoria

**Files:**
- Create: `frontend/src/pages/admin/AdminAuctionsPage.tsx`
- Modify: `frontend/src/App.tsx` (registro da rota `/admin/leiloes`)

**Interfaces:**
- Consumes: Catálogo de cartas unificado, rotas `/api/admin/auctions`.
- Produces: Painel exclusivo de controle para administradores.

- [ ] **Step 1: Criar `AdminAuctionsPage.tsx`**

Interface administrativa com:
- Tabela de lotes com filtro por status (`Agendado`, `Ativo`, `Aguardando Pagamento`, `Concluído`, `Cancelado`).
- Modal de criação de lote:
  - Autocomplete com busca na base oficial de cartas (puxa nome, raridade, coleção e imagem de referência).
  - Upload de fotos reais (Cloudinary).
  - Definição de `startingPrice`, data de início e de término.
- Visualização de auditoria com lances reais e IPs.

- [ ] **Step 2: Registrar rota protegida em `frontend/src/App.tsx`**

Adicionar rota `/admin/leiloes` restrita a usuários com `role: 'admin'`.

- [ ] **Step 3: Testar build do frontend**

Run: `npm run build -w frontend`  
Expected: Build concluído com sucesso.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/admin/AdminAuctionsPage.tsx frontend/src/App.tsx
git commit -m "feat(admin): painel de criacao de lotes e auditoria de leiloes"
```

---

### Task 8: Teste de Integração Ponta a Ponta e Script de Demonstração

**Files:**
- Create: `backend/tests/auctionE2E.test.ts`
- Create: `backend/scripts/seed-auctions.ts`

**Interfaces:**
- Consumes: Todo o subsistema de leilões integrado.
- Produces: Teste de ponta a ponta e dados de demonstração para homologação local.

- [ ] **Step 1: Criar teste de integração de ciclo de vida completo (`auctionE2E.test.ts`)**

Simular cenário completo:
1. Admin cria lote com término em 1 segundo.
2. Usuário 1 envia lance com maxBid 100.
3. Usuário 2 envia lance com maxBid 150 (assume liderança com preço 105).
4. Ocorre extensão anti-sniping.
5. Prazo expira; worker processa encerramento.
6. Valida que `Order` foi gerada para o Usuário 2 no valor de R$ 105 com prazo de 24h.

- [ ] **Step 2: Executar suite de testes completa**

Run: `npm test -w backend`  
Expected: Todos os testes passando sem erros.

- [ ] **Step 3: Criar script de seed para testes manuais (`backend/scripts/seed-auctions.ts`)**

Script para popular o banco local com 3 leilões de exemplo (1 ativo em disputa, 1 agendado para amanhã, 1 recém-encerrado).

- [ ] **Step 4: Commit**

```bash
git add backend/tests/auctionE2E.test.ts backend/scripts/seed-auctions.ts
git commit -m "test(auctions): teste e2e do ciclo de vida e script de seed de demonstracao"
```
