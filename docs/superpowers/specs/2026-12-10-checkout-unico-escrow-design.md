# Spec — Checkout Único, Escrow (5 dias) e Ciclo de Vida de Pedidos

**Data:** 2026-12-10  
**Repositório:** `itacare-tcg` (`backend/` + `frontend/`)  
**Status:** Aguardando revisão do dono do produto  

---

## 1. Problema e Objetivo

### Dor observada em produção
1. **Pix estático cego (`pix_direto`):** hoje cartas avulsas de vendedores comuns geram um BR Code estático (`pix.ts`). O app não sabe quando o comprador pagou. Se o comprador esquece de clicar em *"Já fiz o Pix"*, a sentinela de 30 min devolve as cartas à vitrine, outro comprador leva e confirma, e o primeiro comprador aparece depois com comprovante de um pedido já vendido.
2. **Múltiplos pagamentos no mesmo carrinho:** se um comprador escolhe cartas de 5 lojas diferentes, precisa fazer 5 pagamentos separados (modelo cansativo comparado a MYP Cards, LigaPokémon/LigaSegura e Jornada Games).
3. **Ausência de cancelamento/exclusão limpos:** compradores que desistem e vendedores/admins com pedidos abandonados não têm um fluxo seguro e imediato para cancelar (invalidando o QR no banco e devolvendo o estoque) e limpar pedidos cancelados da lista.

### Objetivo
Migrar 100% dos novos pedidos online para **Checkout Único com Custódia (Escrow)** na plataforma — inspirado no MYP Cards, LigaSegura e Jornada Games, mantendo o diferencial do Itacaré TCG (**0% de comissão em cartas avulsas**):
- **1 único pagamento** pelo total do pedido (Pix dinâmico com expiração real de 30 min no banco ou Cartão via Mercado Pago da plataforma, atrás de uma interface `PaymentGateway` plugável).
- **Zero pagamentos tardios em pedido expirado:** o QR dinâmico expira no banco em 30 min e é cancelado via API se o usuário desistir antes.
- **Liberação independente por vendedor:** saldo vai para `balancePending` na aprovação do webhook e passa para `balanceAvailable` quando o comprador confirma recebimento **ou** automaticamente após **5 dias** da marcação de entrega pelo vendedor (sem contestação).
- **Cancelamento e exclusão seguros:** cancelar devolve estoque na hora; excluir remove visualmente (comprador/vendedor) ou apaga definitivamente (admin, apenas pedidos cancelados sem pagamento).

---

## 2. Decisões de Produto Aprovadas

| Tema | Decisão |
| :--- | :--- |
| **Fluxo de pagamento** | 100% Checkout Único via conta da plataforma (fim do `pix_direto` estático para novos pedidos). |
| **Gateway** | Interface `PaymentGateway` plugável; primeira implementação em Mercado Pago (`mercadoPagoGateway`), pronta para Asaas/InfinitePay no futuro. |
| **Comissão em avulsas** | Mantém **0%** em cartas avulsas (`single`); plataforma absorve o custo de processamento (~0,99% Pix) nesta fase. Lacrados/decks/leilão mantêm a tabela progressiva (`commission.ts`). |
| **Saque do lojista** | Mantém fluxo manual via Pix (`WithdrawalRequest`), sem taxa fixa de saque, com **valor mínimo configurável** pelo Admin em `Settings` (padrão `20`). |
| **Escrow e liberação** | Libera por loja ao comprador confirmar recebimento **ou** automaticamente após **5 dias** de `sellerDeliveredAt` sem disputa. Rede de segurança de 15 dias pós-postagem preservada como fallback. |
| **Anti-sequestro de estoque** | Limite de **2 pedidos `pendente` simultâneos** por comprador. |
| **Retrocompatibilidade** | Pedidos antigos (`pix_direto` ou `externalReference = "<orderId>:<sellerId>"`) continuam legíveis e processáveis sem migração destrutiva. |

---

## 3. Arquitetura — Backend

### 3.1. Interface `PaymentGateway` (`backend/src/paymentGateway.ts`)
Novo módulo pequeno e isolado que encapsula o provedor de pagamentos da plataforma:

```ts
export interface PixChargeInput {
  externalReference: string;
  amount: number;
  description: string;
  payerEmail: string;
  payerFirstName: string;
  payerLastName: string;
  payerCpf: string;
  expiresAt: Date;
}

export interface PixChargeResult {
  paymentId: string;
  qrCode: string;
  expiresAt: string;
}

export interface CheckoutPreferenceInput {
  orderId: string;
  externalReference: string;
  items: { name: string; price: number; qty: number }[];
}

export interface CheckoutPreferenceResult {
  preferenceId: string;
  initPoint: string;
}

export interface GatewayPaymentStatus {
  id: string;
  status: string; // 'approved' | 'pending' | 'in_process' | 'authorized' | 'cancelled' | 'rejected' | ...
  externalReference?: string;
}

export interface PaymentGateway {
  readonly name: 'mercadopago';
  readonly enabled: boolean;
  createPixCharge(input: PixChargeInput): Promise<PixChargeResult>;
  createCheckoutPreference(input: CheckoutPreferenceInput): Promise<CheckoutPreferenceResult>;
  cancelPendingPayment(paymentId: string): Promise<boolean>;
  fetchPayment(paymentId: string): Promise<GatewayPaymentStatus>;
  hasOpenOrApprovedPayment(externalReference: string): Promise<boolean>;
}
```

- `mercadopago.ts` ganha:
  - Suporte a `expiresAt: Date` direto em `createPixPayment` (alinhado com `order.expiresAt`, respeitando o mínimo técnico do MP caso falte menos de 2 min — se faltar menos de 2 min para expirar, recusa gerar novo Pix e orienta criar novo pedido).
  - `cancelPendingPayment(paymentId: string): Promise<boolean>` usando `new Payment(client).cancel({ id: paymentId })`, tratando com tolerância caso já esteja `cancelled`/`expired` (retorna `true` se cancelado ou já inativo, `false` se já `approved`).
- `paymentGateway.ts` exporta `getActiveGateway(): PaymentGateway` (hoje retornando `mercadoPagoGateway`).

### 3.2. Alterações no Modelo de Dados (`backend/src/models.ts`)

**1. Subdocumento `orderPaymentSchema` em `Order` (pagamento único do pedido):**
```ts
const orderPaymentSchema = new Schema(
  {
    gateway: { type: String, enum: ['mercadopago'], default: 'mercadopago' },
    status: { type: String, enum: ['pendente', 'pago', 'cancelado', 'falhou'], default: 'pendente' },
    externalReference: { type: String, default: '' },
    preferenceId: { type: String, default: '' },
    initPoint: { type: String, default: '' },
    paymentId: { type: String, default: '' },
    pixPaymentId: { type: String, default: '' },
    pixQrCode: { type: String, default: '' },
    pixExpiresAt: { type: Date },
    paidAt: { type: Date },
  },
  { _id: false },
);
```

**2. Novos campos em `Order`:**
- `payment: { type: orderPaymentSchema }` *(preenchido em todo pedido online novo; ausente em pedidos legados)*
- `expiresAt: { type: Date, index: true }` *(definido na criação: `createdAt + 30 min`)*
- `cancelledAt: { type: Date }`
- `cancelledBy: { type: String, enum: ['', 'buyer', 'seller', 'admin', 'expired'], default: '' }`
- `hiddenByBuyer: { type: Boolean, default: false }`
- `hiddenBySellers: { type: [Schema.Types.ObjectId], ref: 'Seller', default: [] }`

**3. Novos campos em `orderPaymentGroupSchema` (escrow independente por vendedor):**
- `sellerDeliveredAt: { type: Date }` *(quando o vendedor marca o grupo como entregue)*
- `buyerConfirmedAt: { type: Date }` *(quando o comprador clica "Recebi tudo certo")*
- `disputedAt: { type: Date }` *(quando o comprador relata problema — pausa a auto-liberação de 5 dias)*
- `disputeReason: { type: String, default: '', trim: true, maxlength: 500 }`
- `disputeResolvedAt: { type: Date }`

**4. Novo campo em `Settings`:**
- `minWithdrawalAmount: { type: Number, default: 20, min: 0 }` *(valor mínimo para solicitação de saque pelo vendedor, editável no Admin)*.

### 3.3. Criação de Pedido (`POST /api/orders` em `index.ts`)
1. **Trava anti-sequestro de estoque:** contar `Order.countDocuments({ buyer: req.currentUser._id, status: 'pendente', channel: 'online' })`. Se `>= 2`, retornar `429` com mensagem clara: *"Você já tem 2 pedidos aguardando pagamento. Finalize ou cancele um deles antes de criar um novo pedido."*
2. Todos os `paymentGroups` de pedidos online novos são criados com `method: 'mercadopago'` (remove o branch de geração de `pix_direto` para novos pedidos).
3. Grava `order.expiresAt = new Date(Date.now() + 30 * 60 * 1000)` e `order.payment = { gateway: 'mercadopago', status: 'pendente', externalReference: String(order._id) }`.
4. Reserva estoque atomicamente (`stockDeducted = true`, já existente).

### 3.4. Rotas de Pagamento Unificado (`backend/src/payments.ts`)
- **`POST /api/payments/pix`** (`{ orderId }`):
  - Valida dono do pedido (ou admin), `order.status === 'pendente'`, `order.payment?.status !== 'pago'`, e `order.expiresAt > now + 2 min`.
  - **Idempotência:** se `order.payment.pixQrCode` já existe e `order.payment.pixExpiresAt > now`, retorna `{ ok: true, reused: true }` sem gerar cobrança duplicada.
  - Chama `gateway.createPixCharge({ externalReference: String(order._id), amount: order.total, ..., expiresAt: order.expiresAt })`.
  - Salva `pixPaymentId`, `pixQrCode`, `pixExpiresAt` em `order.payment` e retorna `{ ok: true }`.
- **`POST /api/payments/checkout`** (`{ orderId }`):
  - Monta os itens do pedido inteiro (+ entrega, ou linha única com `order.total` se houver cupom) e cria 1 única preferência com `externalReference: String(order._id)`.
  - Salva `preferenceId` e `initPoint` em `order.payment` e retorna `{ initPoint }`.
- **Rotas legadas (`/mp/pix`, `/mp/preference`):** mantidas apenas para pedidos antigos sem `order.payment`.
- **Webhook (`POST /api/payments/mp/webhook`):**
  - Ao receber `payment.status === 'approved'`:
    - Se `externalReference` **não contém `:`** (novo formato unificado = `orderId`):
      - **Idempotência atômica:** usa `Order.findOneAndUpdate({ _id: orderId, 'payment.status': { $ne: 'pago' } }, { $set: { 'payment.status': 'pago', 'payment.paymentId': payment.id, 'payment.paidAt': now } }, { new: true })`. Se retornar `null`, o webhook já foi processado — encerra com `200 { ok: true }` sem duplicar saldo!
      - Marca todos os `paymentGroups` como `status = 'pago'`, `paidAt = now`, `mpPaymentId = payment.id`.
      - Para cada grupo cujo vendedor não é oficial (`!seller.isOfficial`), credita `Seller.updateOne({ _id: group.seller }, { $inc: { balancePending: group.amount } })`.
      - Executa `deductOrderStockIfNeeded(order)` (no-op se já reservado; se o pedido já estava cancelado e chegou pagamento tardio, mantém o alerta `notifyDev`).
      - Chama `maybeConfirmOrder(order)` → `order.status = 'confirmado'`, salva e notifica comprador + cada vendedor envolvido.
    - Se `externalReference` **contém `:`** (`orderId:sellerId`): executa o fluxo legado existente sem alterações.

### 3.5. Cancelar e Excluir Pedido (`backend/src/index.ts`)
- **`POST /api/orders/:id/cancel`** (autenticado: comprador dono, vendedor participante do pedido ou admin):
  1. Só permitido se `order.status === 'pendente'` e `order.payment?.status !== 'pago'` e nenhum grupo está `pago`.
  2. **Checagem anti-race no gateway:** se o gateway está ativo, consulta `hasOpenOrApprovedPayment(externalReference)`.
     - Se houver pagamento `approved` ou `in_process`, **bloqueia o cancelamento** (`409`: *"Já existe um pagamento em processamento ou aprovado para este pedido."*).
  3. Se existir `order.payment?.pixPaymentId`, chama `gateway.cancelPendingPayment(order.payment.pixPaymentId)` para invalidar o QR Code no banco imediatamente.
  4. Devolve o estoque atomicamente (`restoreOrderStockIfDeducted(order)`).
  5. Atualiza `order.status = 'cancelado'`, `order.cancelledAt = new Date()`, `order.cancelledBy = actor`, `order.payment.status = 'cancelado'`, e grupos `pendente → falhou`.
  6. Notifica comprador/vendedores conforme quem cancelou.
- **`DELETE /api/orders/:id`** (autenticado):
  - **Bloqueio financeiro inviolável:** se `order.payment?.status === 'pago'` ou qualquer `group.status === 'pago'` ou existir `CommissionLedgerEntry` ligado ao pedido → retorna `409` (*"Pedidos pagos fazem parte do histórico financeiro e não podem ser excluídos."*).
  - Se `order.status === 'pendente'`: executa o cancelamento seguro primeiro (mesma regra de `POST /cancel`, incluindo checagem no gateway e devolução de estoque).
  - Depois que `order.status === 'cancelado'`:
    - **Comprador:** marca `hiddenByBuyer = true` (some da tela *Meus Pedidos*).
    - **Vendedor:** adiciona `seller._id` em `hiddenBySellers` (some da aba *Vendas* daquele lojista).
    - **Admin:** exclui definitivamente com `Order.deleteOne({ _id: order._id })`.
- **Listagens (`GET /api/orders`, `GET /api/sellers/me/orders`):** filtram `hiddenByBuyer: { $ne: true }` para comprador e `hiddenBySellers: { $ne: seller._id }` para vendedor.

### 3.6. Escrow e Liberação de Saldo em 5 Dias (`backend/src/commission.ts` + `index.ts`)
- **Trava atômica em `releasePaymentGroupCommission(order, group)`:**
  - Antes de creditar `balanceAvailable` e criar `CommissionLedgerEntry`, faz atualização atômica no Mongo (`Order.findOneAndUpdate({ _id: order._id, paymentGroups: { $elemMatch: { seller: group.seller, status: 'pago', released: false } } }, { $set: { 'paymentGroups.$.released': true } })`). Só credita se a atualização atômica realmente mudou `released: false → true`. Elimina 100% qualquer risco de crédito duplicado em concorrência.
  - Em cartas avulsas (`single`), `feeItems` é vazio → `totalCommission = 0` → `netReleased = group.amount` (100% do valor liberado ao vendedor).
- **Novas rotas de entrega/confirmação/disputa:**
  - `PATCH /api/orders/:id/payment-groups/:sellerId/delivered` (vendedor do grupo ou admin): grava `group.sellerDeliveredAt = new Date()`, `group.deliveredAt = new Date()`, notifica comprador (sino + e-mail) informando o prazo de **5 dias** para confirmar ou relatar problema.
  - `POST /api/orders/:id/payment-groups/:sellerId/confirm-receipt` (comprador dono do pedido): exige grupo `pago` e sem disputa aberta; grava `group.buyerConfirmedAt = new Date()`, chama `releasePaymentGroupCommission(order, group)` na hora. Se todos os grupos do pedido foram confirmados/liberados, avança `order.status = 'entregue'`.
  - `POST /api/orders/:id/payment-groups/:sellerId/dispute` (comprador dono do pedido, `{ reason }`): exige grupo `pago` e ainda não `released`; grava `group.disputedAt = new Date()`, `group.disputeReason = reason`; alerta o Admin via `notifyDev` + notificação no painel.
  - `POST /api/admin/orders/:id/payment-groups/:sellerId/resolve-dispute` (admin, `{ action: 'release' | 'refund_manual' }`): grava `disputeResolvedAt = new Date()`. Se `release`, libera o saldo ao vendedor; se `refund_manual`, zera `balancePending` daquele grupo e marca como resolvido para estorno manual pelo admin.
- **Sentinelas em `index.ts` / `commission.ts`:**
  - `cancelStaleOrders()` (a cada 5 min): cancela pedidos `pendente` cujo `expiresAt <= now` (após checar `hasOpenOrApprovedPayment` + chamar `cancelPendingPayment`), devolve estoque e notifica comprador.
  - `autoReleaseDeliveredGroups()` (a cada 1h): busca pedidos com grupos `status: 'pago'`, `released: false`, `sellerDeliveredAt <= now - 5 dias`, `disputedAt: null` → libera saldo automaticamente, avisa vendedor e comprador, e marca `order.status = 'entregue'` quando todos os grupos estiverem liberados.
  - `autoConfirmOverdueDeliveries()` (15 dias pós-postagem): mantida como rede de segurança final (ignorando grupos com `disputedAt` aberto).
- **Saque (`POST /api/sellers/me/withdrawals`):** valida `amount >= settings.minWithdrawalAmount` (padrão `20`).

---

## 4. Arquitetura — Front-End

Todas as telas seguem o padrão visual do projeto (cards centralizados, hierarquia tipográfica clara, modais centralizados com blur, responsivo 375px–1440px):

1. **Checkout (`frontend/src/pages/Checkout.tsx`) & Tela do Pedido (`frontend/src/pages/OrderDetail.tsx`):**
   - Resumo transparente mostrando as lojas incluídas no carrinho e **1 único valor total** a pagar.
   - Bloco único de pagamento no topo de `OrderDetail.tsx`:
     - Aba/botão **Pix (aprovação na hora)** → chama `POST /api/payments/pix`, exibe QR Code + copia-e-cola + cronômetro regressivo baseado em `order.expiresAt`.
     - Botão **Cartão / Mercado Pago** → chama `POST /api/payments/checkout` e abre Checkout Pro.
     - Remove o fluxo antigo de múltiplos Pix por loja e o botão *"Já fiz o Pix"* para pedidos novos (mantém renderização legada somente se `!order.payment`).
   - Enquanto `status === 'pendente'`: botão **"Cancelar pedido"** (modal centralizado explicando que o Pix será invalidado e os itens voltam à vitrine).
   - Quando `status === 'cancelado'`: esconde totalmente QR/botões de pagamento, exibe motivo do cancelamento e botão **"Remover da minha lista"**.
   - Após `pago`, em cada card de loja:
     - Status da entrega + rastreio.
     - Se vendedor marcou entregue (`sellerDeliveredAt`) e ainda não liberado: banner centralizado *"Entregue pelo vendedor — confirme o recebimento (liberação automática em X dias)"*.
     - Botão **"Confirmar recebimento"** (libera saldo na hora) + ação secundária **"Relatar problema"** (modal centralizado com campo de motivo).
2. **Painel do Vendedor (`frontend/src/pages/SellerDashboard.tsx`):**
   - Na lista de pedidos:
     - Pedidos `confirmado`/`a_caminho`: botão **"Marcar como entregue"** (inicia relógio de 5 dias).
     - Pedidos `pendente`: botão **"Cancelar pedido"** (com modal de confirmação).
     - Pedidos `cancelado`: botão **"Excluir da lista"** (oculta da fila do vendedor).
   - Badges claros no card de saldo: *"Em custódia (aguardando entrega)"* vs *"Disponível para saque"* + exibição do valor mínimo configurado para saque.
3. **Painel Admin (`frontend/src/pages/Admin.tsx`):**
   - Filtro/alerta para pedidos com **disputa aberta** + ações *"Liberar saldo ao vendedor"* e *"Marcar estorno manual"*.
   - Botão **"Excluir pedido"** em pedidos `cancelado` sem pagamento.
   - Campo **"Valor mínimo de saque (R\$)"** nas Configurações.

---

## 5. Estratégia de Testes e Verificação

Testes automatizados no backend (`backend/src/__tests__/checkoutEscrow.test.ts`, executáveis sem dependência de rede usando mock do `PaymentGateway`):
1. **Checkout único multi-loja:** 1 pedido com 2 vendedores → cria 1 `order.payment` + 2 `paymentGroups` (`mercadopago`), reserva estoque e define `expiresAt` (+30 min).
2. **Anti-sequestro de estoque:** 3º pedido `pendente` simultâneo do mesmo comprador retorna `429`; após cancelar 1 deles, permite criar novo pedido.
3. **Idempotência de Pix e Webhook:** gerar Pix 2x reutiliza o mesmo `pixPaymentId`; disparar webhook `approved` 2x simultaneamente credita `balancePending` apenas 1 vez.
4. **Cancelamento seguro:** `POST /cancel` chama `cancelPendingPayment`, devolve estoque e marca `cancelado`; se gateway indicar `approved`, bloqueia com `409`.
5. **Exclusão protegida:** `DELETE /api/orders/:id` retorna `409` em pedido pago; em pedido cancelado, oculta para comprador/vendedor e remove para admin.
6. **Escrow e 5 dias:**
   - Avulsa libera 100% (`0%` comissão); lacrado desconta tabela progressiva.
   - Comprador confirmar recebimento libera imediatamente (e é idempotente).
   - `autoReleaseDeliveredGroups` libera após 5 dias de `sellerDeliveredAt`, mas **não libera** se `disputedAt` estiver preenchido.
7. **Validação visual UI:** verificar `OrderDetail`, `SellerDashboard` e `Admin` em mobile (`375px`) e desktop (`1440px`) antes de concluir.
