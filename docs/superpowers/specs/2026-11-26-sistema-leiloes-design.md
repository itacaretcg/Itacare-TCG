# Especificação Técnica: Sistema de Leilões Autônomo - Itacaré TCG

**Data:** 2026-11-26  
**Status:** Aprovado  
**Escopo:** Arquitetural (Novo Subsistema de Leilões)  
**Autor:** Wallax & Antigravity  

---

## 1. Visão Geral e Objetivos

O **Sistema de Leilões do Itacaré TCG** é um subsistema completo, autônomo e em tempo real para comercialização de cartas colecionáveis de alto valor (Pokémon e Yu-Gi-Oh!) através de disputa pública de lances.

### Premissas e Decisões Fundamentais:
1. **Criação Exclusiva por Administradores:** Somente usuários com `role: 'admin'` podem criar e gerenciar lotes de leilão, garantindo autenticidade, qualidade do estado de conservação das cartas e curadoria.
2. **Condução 100% Autônoma:** O sistema gerencia agendamento, abertura, extensão anti-sniping, encerramento de martelo, conversão automática em pedido (`Order`) no marketplace e oferta ao 2º colocado em caso de calote sem necessidade de intervenção humana manual.
3. **Mecânica de Referência (Proxy Bidding + Anti-Sniping):**
   - **Lance Automático (Proxy Bidding):** O comprador define um valor máximo secreto; o sistema sobe apenas o necessário para cobrir concorrentes.
   - **Soft Close (Anti-Sniping):** Qualquer lance nos últimos 120 segundos estende o cronômetro por +120 segundos, prevenindo snipers e scripts de bot.
4. **Tempo Real Leve (Server-Sent Events - SSE):** Atualização instantânea dos valores e do cronômetro para todos os clientes conectados sem dependência de bibliotecas externas pesadas (sem Socket.io).
5. **Integração Nativa com o Marketplace:** O vencedor do leilão tem seu pedido gerado diretamente no fluxo existente de checkout, com cotação de frete via Melhor Envio e pagamento via Pix EMV / Mercado Pago.

---

## 2. Modelo de Dados (Mongoose)

### 2.1. Schema `Auction` (`backend/src/models.ts`)

```typescript
export interface IAuction {
  title: string;
  description?: string;
  cardId?: string; // ID da carta no catálogo unificado (MYP/TCGdex)
  game: 'pokemon' | 'yugioh';
  setName?: string;
  rarity?: string;
  condition: 'NM' | 'SP' | 'MP' | 'HP' | 'DMG';
  photos: string[]; // URLs do Cloudinary (frente, verso, detalhes)
  
  // Regras financeiras e lances
  startingPrice: number; // Preço inicial em BRL
  currentPrice: number;  // Maior lance público atual em BRL
  currentWinner?: mongoose.Types.ObjectId; // Usuário vencendo no momento
  currentWinningBid?: mongoose.Types.ObjectId; // Ref para o Bid líder
  totalBids: number;

  // Temporizadores
  startTime: Date;
  endTime: Date;
  antiSnipingSeconds: number; // Padrão: 120
  lastExtendedAt?: Date;

  // Estados e Ciclo de Vida
  status: 'draft' | 'scheduled' | 'active' | 'ended' | 'cancelled';
  paymentStatus: 'none' | 'pending' | 'paid' | 'defaulted';
  
  // Vencedor definitivo e Anti-Calote
  finalWinner?: mongoose.Types.ObjectId;
  orderId?: mongoose.Types.ObjectId; // Pedido gerado no marketplace
  paymentDeadline?: Date; // 24h a partir do término
  
  secondPlace?: {
    user: mongoose.Types.ObjectId;
    bid: mongoose.Types.ObjectId;
    amount: number;
    offeredAt: Date;
    deadline: Date;
  };

  createdBy: mongoose.Types.ObjectId; // Admin
  createdAt: Date;
  updatedAt: Date;
}
```

### 2.2. Schema `Bid` (`backend/src/models.ts`)

```typescript
export interface IBid {
  auctionId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  maxBid: number; // Valor máximo secreto ofertado pelo usuário
  placedAmount: number; // Valor público que o lance gerou no momento da inserção
  status: 'active' | 'outbid' | 'won' | 'second_chance';
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}
```

### 2.3. Atualizações no Schema `User`
* `auctionStrikes`: `number` (default: 0) — Contador de calotes em leilões. Se `>= 2`, bloqueia a emissão de lances.

---

## 3. Motor de Lances e Regras de Negócio

### 3.1. Tabela Dinâmica de Incremento Mínimo

O incremento mínimo é calculado com base no `currentPrice` atual:

| Faixa de Preço Atual (R$) | Incremento Mínimo (R$) |
|---|---|
| R$ 0,01 a R$ 50,00 | R$ 2,00 |
| R$ 50,01 a R$ 200,00 | R$ 5,00 |
| R$ 200,01 a R$ 1.000,00 | R$ 10,00 |
| Acima de R$ 1.000,00 | R$ 50,00 |

### 3.2. Algoritmo de Proxy Bidding Atômico

1. O usuário submete `maxBid`.
2. **Validações:**
   - Usuário logado, com perfil completo e `auctionStrikes < 2`.
   - `auction.status === 'active'` e `auction.endTime > new Date()`.
   - `maxBid >= auction.currentPrice + getMinIncrement(auction.currentPrice)` (ou `>= startingPrice` se for o 1º lance).
   - O usuário não pode ser o líder atual tentando cobrir a si mesmo com valor menor que seu `maxBid` anterior.
3. **Disputa:**
   - **Caso 1: Primeiro lance do leilão:**
     - `currentPrice = startingPrice`
     - `currentWinner = userId`
     - Lance registrado como líder.
   - **Caso 2: `maxBid` menor ou igual ao `maxBid` do líder atual:**
     - Líder atual permanece como vencedor.
     - `currentPrice = Math.min(liderAtual.maxBid, novoLance.maxBid + incremento)`.
     - Novo lance marcado como `outbid`.
   - **Caso 3: `maxBid` supera o líder atual:**
     - Novo usuário assume a liderança.
     - `currentPrice = Math.min(novoLance.maxBid, liderAnterior.maxBid + incremento)`.
     - Líder anterior é marcado como `outbid`.
4. **Anti-Sniping:**
   - Se `auction.endTime - agora <= 120 segundos`:
     - `auction.endTime = new Date(agora.getTime() + 120 * 1000)`.
     - `auction.lastExtendedAt = agora`.
5. **Transação:**
   - Operação executada sob sessão atômica do Mongoose (`session.withTransaction`) para garantir consistência sob concorrência intensa.
6. **Broadcast SSE:**
   - Emite evento `AUCTION_UPDATE` no canal do leilão.

---

## 4. Background Worker Autônomo (`auctionWorker.ts`)

Executa a cada 15 segundos no Node.js (`setInterval` resiliente com tratamento de erros):

### 4.1. Rotina A: Agendamento para Ativo
- Busca leilões com `status === 'scheduled'` e `startTime <= agora`.
- Atualiza para `status = 'active'`.
- Dispara SSE notificando início do leilão.

### 4.2. Rotina B: Fechamento de Martelo
- Busca leilões com `status === 'active'` e `endTime <= agora`.
- Se **houve lances (`totalBids > 0`):**
  - Atualiza para `status = 'ended'`, `paymentStatus = 'pending'`, `finalWinner = currentWinner`.
  - Calcula `paymentDeadline = new Date(agora.getTime() + 24 * 60 * 60 * 1000)` (24h).
  - Cria automaticamente a `Order` no modelo do marketplace:
    - Item: Carta do leilão pelo valor do martelo (`currentPrice`).
    - Comprador: `finalWinner`.
    - Vendedor: `admin` criador do lote.
    - Status: `pendente`.
  - Dispara notificação no banco e e-mail via Brevo para o vencedor.
  - Emite evento SSE `AUCTION_ENDED`.
- Se **não houve lances (`totalBids === 0`):**
  - Atualiza para `status = 'ended'`, `paymentStatus = 'none'` (deserto).
  - Emite evento SSE `AUCTION_DESERT`.

### 4.3. Rotina C: Sentinela Anti-Calote (Segunda Chance)
- Busca leilões com `status === 'ended'`, `paymentStatus === 'pending'` e `paymentDeadline <= agora`.
- **Ação 1 (Inadimplência do Vencedor):**
  - Cancela o `Order` não pago.
  - Incrementa `user.auctionStrikes += 1`.
  - Atualiza status do lance do vencedor para `defaulted`.
- **Ação 2 (Oferta ao 2º Colocado):**
  - Identifica o maior lance único de um usuário diferente do vencedor faltoso.
  - Se existir 2º colocado:
    - Cria um novo `Order` com o valor ofertado pelo 2º colocado.
    - Atualiza `auction.secondPlace = { user, bid, amount, offeredAt: agora, deadline: agora + 24h }`.
    - Atualiza `paymentDeadline = agora + 24h`.
    - Dispara e-mail de "Segunda Chance" para o novo contemplado.
  - Se não existir 2º colocado (ou o 2º colocado também não pagar após as 24h dele):
    - Marca `auction.status = 'cancelled'` (ou deserto definitivo) para re-leilão manual pelo admin.

---

## 5. Arquitetura de Tempo Real (Server-Sent Events)

### 5.1. Endpoint SSE: `GET /api/auctions/:id/stream`
* Headers:
  - `Content-Type: text/event-stream`
  - `Cache-Control: no-cache`
  - `Connection: keep-alive`
* Suporta reconnection nativa do browser com `Last-Event-ID`.
* Heartbeat com ping a cada 25s para manter a conexão ativa em proxies e no Render.

### 5.2. Eventos Transmitidos
* `INIT`: Estado atual completo do leilão e lances públicos.
* `AUCTION_UPDATE`: Novo lance, novo `currentPrice`, total de lances, se o tempo foi estendido e novo `endTime`.
* `AUCTION_ENDED`: Informação de término do leilão e vencedor ofuscado.
* `HEARTBEAT`: Ping periódico (`: ping\n\n`).

---

## 6. Rotas da API REST

### Públicas / Comprador:
* `GET /api/auctions` — Lista leilões (filtros: `status`, `game`, paginação).
* `GET /api/auctions/:id` — Detalhes completos do lote e histórico público de lances.
* `GET /api/auctions/:id/stream` — Conexão SSE em tempo real.
* `POST /api/auctions/:id/bid` — Envio de lance (requer autenticação JWT).
* `GET /api/auctions/my-bids` — Histórico de leilões que o usuário participou/venceu.

### Administrativas (`role === 'admin'`):
* `POST /api/admin/auctions` — Criação de lote (dados do catálogo, fotos Cloudinary, prazos).
* `PUT /api/admin/auctions/:id` — Edição de dados antes do início (`draft` / `scheduled`).
* `POST /api/admin/auctions/:id/cancel` — Cancelamento administrativo com justificativa.
* `GET /api/admin/auctions/:id/audit` — Auditoria completa de lances (valores secretos `maxBid`, IPs, dados de concorrência).

---

## 7. Frontend e Telas

1. **Catálogo de Leilões (`frontend/src/pages/AuctionsPage.tsx`):**
   - Rota `/leiloes`.
   - Abas: "Ao Vivo", "Agendados", "Finalizados".
   - Cards com foto real, badges de raridade/jogo, preço atual e contador regressivo visual.
2. **Sala do Lote (`frontend/src/pages/AuctionDetailPage.tsx`):**
   - Rota `/leiloes/:id`.
   - Galeria com zoom e fotos frente/verso em alta resolução.
   - Painel de Disputa SSE: Cronômetro regressivo com animação de extensão +2 min.
   - Badge individual de status ("Você está vencendo" / "Você foi superado").
   - Input de lance com atalhos de incremento e confirmação rápida.
   - Histórico de lances com apelidos ofuscados (`W***x`).
3. **Painel Admin de Leilões (`frontend/src/pages/admin/AdminAuctionsPage.tsx`):**
   - Rota `/admin/leiloes`.
   - Gerenciamento de status, criação de lote integrado ao seletor de cartas e upload Cloudinary.
   - Auditoria de lances e inadimplência.

---

## 8. Segurança e Integridade

* **Sanitização e Validação:** Schemas Zod em todas as rotas de criação e submissão de lances.
* **Privacidade:** Valores de `maxBid` nunca são expostos em endpoints públicos (somente o `placedAmount` calculado).
* **Ofuscação de Identidade:** Nomes de usuários no histórico público são sempre mascarados no backend antes do envio (ex: `W***x`).
* **Proteção contra Injeção / Burlar Estoque:** Cartas em leilão não são misturadas com o estoque regular de venda direta até que o leilão termine ou seja cancelado.
