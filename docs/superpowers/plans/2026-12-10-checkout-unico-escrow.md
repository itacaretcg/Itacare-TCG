# Checkout Único, Escrow (5 dias) e Ciclo de Vida de Pedidos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar 100% dos novos pedidos online do Itacaré TCG para Checkout Único (1 pagamento pelo total do carrinho via interface `PaymentGateway` plugável), cancelar/excluir pedidos com segurança e liberar saldo em custódia por vendedor ao confirmar recebimento ou em 5 dias pós-entrega sem disputa.

**Architecture:** Encapsulamos o Mercado Pago atrás de `PaymentGateway` (`paymentGateway.ts`), movemos o pagamento único para `order.payment` mantendo `order.paymentGroups` como recorte de entrega/escrow por loja, isolamos cancelamento/exclusão/expiração em `orderLifecycle.ts` e tornamos webhook e liberação de saldo (`commission.ts`) atômicos no MongoDB. Pedidos legados (`pix_direto` e `externalReference = "orderId:sellerId"`) permanecem 100% compatíveis.

**Tech Stack:** Node.js 22, TypeScript 5.7, Express 4, Mongoose 9, Zod 4, Mercado Pago SDK v3, React 18, Vite, `tsx --test` (`node:test` + `node:assert/strict`).

**Spec:** `docs/superpowers/specs/2026-12-10-checkout-unico-escrow-design.md`

## Global Constraints

- **Comissão:** `0%` para `category === 'single'`; tabela progressiva (`10% → 5%`) mantida para `booster`, `box`, `acessorio`, `deck`, `set` e `leilao`.
- **Saque:** manual via `WithdrawalRequest`, sem taxa fixa, valor mínimo lido de `Settings.minWithdrawalAmount` (padrão `20`).
- **Reserva & Expiração:** estoque reservado na criação (`stockDeducted = true`), `order.expiresAt = createdAt + 30 min`; QR Pix dinâmico usa exatamente `order.expiresAt`.
- **Anti-sequestro:** máximo de `2` pedidos online `pendente` simultâneos por comprador (3º retorna HTTP `429`).
- **Integridade financeira:** `DELETE /api/orders/:id` retorna HTTP `409` se `order.payment.status === 'pago'`, qualquer `paymentGroup.status === 'pago'` ou existir `CommissionLedgerEntry` do pedido.
- **Escrow:** liberação automática em `5 dias` após `sellerDeliveredAt` quando `disputedAt` é nulo; rede de segurança de `15 dias` pós-postagem preservada (ignorando grupos em disputa).
- **Retrocompatibilidade:** pedidos antigos sem `order.payment` (ou com `externalReference` no formato `orderId:sellerId`) continuam funcionando sem migração destrutiva.
- **UI/UX:** cards, cabeçalhos, métricas e botões novos centralizados; modais centralizados com blur; validado em `375px` e `1440px`.

## Review Focus

1. **Pix solicitado quando faltam `< 2 min` para `order.expiresAt`:** o Mercado Pago rejeita ou gera janela inválida — `POST /api/payments/pix` deve recusar com `409` orientando criar novo pedido (testado na Task 4).
2. **Race condition de cancelamento no instante exato em que o pagamento é aprovado:** `cancelOrderSafely` deve consultar `hasOpenOrApprovedPayment` antes de devolver estoque e abortar com `409` se houver pagamento aprovado/em análise (testado na Task 5).
3. **Webhook `approved` disparado duas vezes em paralelo:** atualização atômica em `order.payment.status` deve garantir que `Seller.balancePending` seja creditado exatamente 1 vez (testado na Task 4).
4. **Liberação dupla de escrow (comprador confirma no mesmo instante da sentinela de 5 dias):** atualização atômica em `paymentGroups.$.released` deve garantir que `balanceAvailable` e `CommissionLedgerEntry` só sejam gravados 1 vez (testado na Task 6).
5. **Disputa aberta bloqueando tanto a sentinela de 5 dias quanto a rede de segurança de 15 dias e o botão `confirm-delivery` global:** nenhuma rotina automática pode liberar saldo enquanto `disputedAt` existir e `disputeResolvedAt` estiver vazio (testado na Task 6).

---

### File Structure

- **Create:** `backend/src/paymentGateway.ts` — interface `PaymentGateway`, adapter `mercadoPagoGateway`, helper `getActiveGateway()` e `setActiveGatewayForTests()`.
- **Modify:** `backend/src/mercadopago.ts` — aceitar `expiresAt?: Date` em `createPixPayment` e adicionar `cancelPendingPayment(paymentId: string): Promise<boolean>`.
- **Modify:** `backend/src/models.ts` — `orderPaymentSchema`, novos campos em `orderSchema` (`payment`, `expiresAt`, `cancelledAt`, `cancelledBy`, `hiddenByBuyer`, `hiddenBySellers`), novos campos em `orderPaymentGroupSchema` (`sellerDeliveredAt`, `buyerConfirmedAt`, `disputedAt`, `disputeReason`, `disputeResolvedAt`) e `Settings.minWithdrawalAmount`.
- **Create:** `backend/src/orderLifecycle.ts` — lógica isolada e testável de `cancelOrderSafely`, `deleteOrHideOrder`, `cancelStaleUnifiedOrders` e `assertBuyerPendingLimit`.
- **Modify:** `backend/src/payments.ts` — novas rotas `POST /api/payments/pix` e `POST /api/payments/checkout` (checkout único) + webhook unificado atômico com fallback legado.
- **Modify:** `backend/src/commission.ts` — `releasePaymentGroupCommission` atômico no MongoDB, `autoReleaseDeliveredGroups` (5 dias pós-`sellerDeliveredAt`, respeitando disputa), `autoConfirmOverdueDeliveries` ignorando disputas abertas.
- **Modify:** `backend/src/index.ts` — integrar `assertBuyerPendingLimit`, `order.payment` + `expiresAt` em `POST /api/orders`, `presentOrder`, rotas `POST /api/orders/:id/cancel`, `DELETE /api/orders/:id`, `POST /api/orders/:id/payment-groups/:sellerId/confirm-receipt`, `POST /api/orders/:id/payment-groups/:sellerId/dispute`, `POST /api/admin/orders/:id/payment-groups/:sellerId/resolve-dispute`, `sellerDeliveredAt` em `PATCH /delivered`, filtros `hiddenByBuyer`/`hiddenBySellers`, `Settings.minWithdrawalAmount` em saques/admin e agendamento de `autoReleaseDeliveredGroups`.
- **Modify:** `frontend/src/lib/api.ts`, `frontend/src/pages/OrderDetail.tsx`, `frontend/src/pages/Orders.tsx`, `frontend/src/pages/SellerDashboard.tsx`, `frontend/src/pages/Admin.tsx`, `frontend/src/pages/Cart.tsx`.
- **Create (Tests):** `backend/tests/paymentGateway.test.ts`, `backend/tests/unifiedPayments.test.ts`, `backend/tests/orderLifecycle.test.ts`, `backend/tests/escrowRelease.test.ts`.

---

### Task 1: Interface `PaymentGateway` + `cancelPendingPayment` e `expiresAt` no Mercado Pago

**Files:**
- Modify: `backend/src/mercadopago.ts`
- Create: `backend/src/paymentGateway.ts`
- Test: `backend/tests/paymentGateway.test.ts`

**Interfaces:**
- Consumes: `mercadopago.ts` (`createOfficialPreference`, `createPixPayment`, `cancelPendingPayment`, `fetchPayment`, `hasOpenOrApprovedPayment`, `mpEnabled`).
- Produces: `paymentGateway.ts` exporting `PaymentGateway`, `PixChargeInput`, `PixChargeResult`, `CheckoutPreferenceInput`, `CheckoutPreferenceResult`, `GatewayPaymentStatus`, `mercadoPagoGateway`, `getActiveGateway(): PaymentGateway`, `setActiveGatewayForTests(gw: PaymentGateway | null): void`.

- [ ] **Step 1: Write the failing test in `backend/tests/paymentGateway.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { getActiveGateway, setActiveGatewayForTests, type PaymentGateway } from '../src/paymentGateway.js';

test('getActiveGateway retorna mercadoPagoGateway por padrão e permite override em testes', async () => {
  const defaultGw = getActiveGateway();
  assert.equal(defaultGw.name, 'mercadopago');
  assert.equal(typeof defaultGw.createPixCharge, 'function');
  assert.equal(typeof defaultGw.createCheckoutPreference, 'function');
  assert.equal(typeof defaultGw.cancelPendingPayment, 'function');
  assert.equal(typeof defaultGw.fetchPayment, 'function');
  assert.equal(typeof defaultGw.hasOpenOrApprovedPayment, 'function');

  const fake: PaymentGateway = {
    name: 'mercadopago',
    enabled: true,
    createPixCharge: async () => ({ paymentId: 'p1', qrCode: 'qr', expiresAt: new Date().toISOString() }),
    createCheckoutPreference: async () => ({ preferenceId: 'pref1', initPoint: 'https://mp.test/init' }),
    cancelPendingPayment: async () => true,
    fetchPayment: async () => ({ id: 'p1', status: 'approved', externalReference: 'ord1' }),
    hasOpenOrApprovedPayment: async () => false,
  };
  setActiveGatewayForTests(fake);
  try {
    assert.equal(getActiveGateway(), fake);
    assert.equal(await getActiveGateway().cancelPendingPayment('p1'), true);
  } finally {
    setActiveGatewayForTests(null);
  }
  assert.equal(getActiveGateway(), defaultGw);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/paymentGateway.test.ts`  
Expected: FAIL with module `../src/paymentGateway.js` not found.

- [ ] **Step 3: Update `backend/src/mercadopago.ts` and create `backend/src/paymentGateway.ts`**

- Em `backend/src/mercadopago.ts`:
  - Adicionar `expiresAt?: Date` em `createPixPayment(order)` — quando fornecido, usa `order.expiresAt.toISOString()` como `date_of_expiration` em vez de `expirationMinutes`.
  - Adicionar `export async function cancelPendingPayment(paymentId: string): Promise<boolean>`: chama `new Payment(client).cancel({ id: paymentId })`; retorna `true` se cancelado ou se o MP responder erro indicando já cancelado/expirado; retorna `false` se o pagamento já estiver `approved` ou em caso de falha inesperada.
- Criar `backend/src/paymentGateway.ts` com as interfaces da Seção 3.1 da spec, `mercadoPagoGateway` delegando para `mercadopago.ts`, `getActiveGateway()` e `setActiveGatewayForTests(gw)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/paymentGateway.test.ts`  
Expected: PASS (1/1).

- [ ] **Step 5: Commit**

```powershell
git add backend/src/mercadopago.ts backend/src/paymentGateway.ts backend/tests/paymentGateway.test.ts
git commit -m "feat(payments): adicionar interface PaymentGateway e cancelPendingPayment no MP"
```

---

### Task 2: Atualização do Modelo de Dados (`Order`, `PaymentGroup`, `Settings`)

**Files:**
- Modify: `backend/src/models.ts` (`orderPaymentGroupSchema`, `orderSchema`, `settingsSchema`)
- Test: `backend/tests/orderModelEscrow.test.ts`

**Interfaces:**
- Produces: campos novos no Mongoose schema e tipos inferidos em `OrderDoc` e `Settings`:
  - `Order.payment`: `{ gateway, status, externalReference, preferenceId, initPoint, paymentId, pixPaymentId, pixQrCode, pixExpiresAt, paidAt }`
  - `Order`: `expiresAt?: Date`, `cancelledAt?: Date`, `cancelledBy: '' | 'buyer' | 'seller' | 'admin' | 'expired'`, `hiddenByBuyer: boolean`, `hiddenBySellers: ObjectId[]`
  - `Order.paymentGroups[]`: `sellerDeliveredAt?: Date`, `buyerConfirmedAt?: Date`, `disputedAt?: Date`, `disputeReason: string`, `disputeResolvedAt?: Date`
  - `Settings.minWithdrawalAmount: number` (default `20`, min `0`)

- [ ] **Step 1: Write the failing test in `backend/tests/orderModelEscrow.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Order, Settings } from '../src/models.js';

test('Order suporta subdocumento payment único, expiração, cancelamento, ocultação e campos de escrow/disputa', () => {
  const sellerId = new mongoose.Types.ObjectId();
  const productId = new mongoose.Types.ObjectId();
  const buyerId = new mongoose.Types.ObjectId();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  const order = new Order({
    buyer: buyerId,
    items: [{ product: productId, name: 'Pikachu', price: 25, qty: 1, seller: sellerId, sellerName: 'Loja A', category: 'single' }],
    deliveryId: 'retirada',
    deliveryRegion: 'Retirada',
    deliveryFee: 0,
    subtotal: 25,
    total: 25,
    expiresAt,
    payment: { gateway: 'mercadopago', status: 'pendente', externalReference: 'ord-ref' },
    paymentGroups: [{ seller: sellerId, sellerName: 'Loja A', method: 'mercadopago', subtotal: 25, deliveryShare: 0, amount: 25 }],
  });

  const err = order.validateSync();
  assert.equal(err, undefined);
  assert.equal(order.payment?.gateway, 'mercadopago');
  assert.equal(order.payment?.status, 'pendente');
  assert.equal(order.cancelledBy, '');
  assert.equal(order.hiddenByBuyer, false);
  assert.deepEqual(order.hiddenBySellers, []);
  assert.equal(order.paymentGroups[0]?.disputeReason, '');
});

test('Settings tem minWithdrawalAmount padrão 20', () => {
  const s = new Settings({});
  assert.equal(s.minWithdrawalAmount, 20);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/orderModelEscrow.test.ts`  
Expected: FAIL (`order.payment` undefined / `s.minWithdrawalAmount` undefined).

- [ ] **Step 3: Add the schema fields to `backend/src/models.ts`**

Adicionar `orderPaymentSchema` e os campos listados em `Interfaces` mantendo todos os campos legados intactos (`pixKey`, `pixPayload`, `mpPixQrCode` em `orderPaymentGroupSchema` não são removidos). Adicionar índice `{ status: 1, expiresAt: 1 }` em `orderSchema`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/orderModelEscrow.test.ts`  
Expected: PASS (2/2).

- [ ] **Step 5: Commit**

```powershell
git add backend/src/models.ts backend/tests/orderModelEscrow.test.ts
git commit -m "feat(models): adicionar pagamento unico, expiracao, ocultacao e campos de escrow/disputa"
```

---

### Task 3: Ciclo de Vida do Pedido (`orderLifecycle.ts` — Anti-sequestro, Cancelar, Excluir, Expirar 30 min)

**Files:**
- Create: `backend/src/orderLifecycle.ts`
- Test: `backend/tests/orderLifecycle.test.ts`

**Interfaces:**
- Consumes: `PaymentGateway` (`paymentGateway.ts`), `Order`, `CommissionLedgerEntry`, `OrderDoc` (`models.ts`), `restoreOrderStockIfDeducted` (`orderStock.ts`).
- Produces:
  - `MAX_CONCURRENT_PENDING_ORDERS = 2`
  - `ORDER_RESERVATION_MS = 30 * 60 * 1000`
  - `checkBuyerPendingLimit(countPending: () => Promise<number>): Promise<{ ok: true } | { ok: false; status: 429; message: string }>`
  - `cancelOrderSafely(order: OrderDoc, actor: 'buyer' | 'seller' | 'admin' | 'expired', deps?: LifecycleDeps): Promise<{ ok: true } | { ok: false; status: number; message: string }>`
  - `deleteOrHideOrder(order: OrderDoc, actor: { role: 'buyer' | 'seller' | 'admin'; sellerId?: string }, deps?: LifecycleDeps): Promise<{ ok: true; mode: 'hidden' | 'deleted' } | { ok: false; status: number; message: string }>`
  - `cancelStaleUnifiedOrders(deps?: LifecycleDeps): Promise<number>`

- [ ] **Step 1: Write the failing tests in `backend/tests/orderLifecycle.test.ts`**

Cobrir:
1. `checkBuyerPendingLimit` permite `0` e `1` pendentes, bloqueia `2` com `status: 429`.
2. `cancelOrderSafely` consulta `gateway.hasOpenOrApprovedPayment`: se retornar `true`, aborta com `status: 409` e **não** devolve estoque (Review Focus #2).
3. `cancelOrderSafely` quando sem pagamento aprovado: chama `gateway.cancelPendingPayment(pixPaymentId)`, devolve estoque, marca `order.status = 'cancelado'`, `cancelledBy = 'buyer'`, `order.payment.status = 'cancelado'` e grupos `pendente → falhou`.
4. `deleteOrHideOrder` bloqueia com `status: 409` quando `order.payment.status === 'pago'` ou `hasLedgerEntry === true`.
5. `deleteOrHideOrder` em pedido `cancelado` sem pagamento: `buyer` seta `hiddenByBuyer = true` (`mode: 'hidden'`), `seller` adiciona `sellerId` em `hiddenBySellers` (`mode: 'hidden'`), `admin` chama `deleteOrder()` (`mode: 'deleted'`).
6. `deleteOrHideOrder` em pedido `pendente` executa `cancelOrderSafely` primeiro antes de ocultar/excluir.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/orderLifecycle.test.ts`  
Expected: FAIL with module `../src/orderLifecycle.js` not found.

- [ ] **Step 3: Implement `backend/src/orderLifecycle.ts`**

Injetar `deps` opcionais (`gateway`, `restoreStock`, `hasLedgerEntry`, `saveOrder`, `deleteOrder`, `notifyCancelled`) com defaults reais do Mongoose/gateway, permitindo testes unitários 100% determinísticos sem DB/rede.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/orderLifecycle.test.ts`  
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```powershell
git add backend/src/orderLifecycle.ts backend/tests/orderLifecycle.test.ts
git commit -m "feat(orders): implementar orderLifecycle com cancelamento seguro, exclusao protegida e limite de pendentes"
```

---

### Task 4: Pagamento Único (`POST /api/payments/pix`, `POST /api/payments/checkout`) & Webhook Atômico

**Files:**
- Modify: `backend/src/payments.ts`
- Test: `backend/tests/unifiedPayments.test.ts`

**Interfaces:**
- Consumes: `getActiveGateway()` (`paymentGateway.ts`), `Order`, `Seller`, `User`, `Auction` (`models.ts`), `deductOrderStockIfNeeded` (`orderStock.ts`), `maybeConfirmOrder`, `releasePaymentGroupCommission` (`commission.ts`).
- Produces:
  - Exported handlers/services testáveis em `payments.ts`:
    - `createUnifiedPixForOrder(order, buyer, gateway)` (reusa Pix ativo se não expirado; recusa com `409` se `expiresAt - now < 2 min` — Review Focus #1)
    - `createUnifiedCheckoutForOrder(order, gateway)`
    - `processUnifiedApprovedPayment(orderId, paymentId, deps?)` (usa trava atômica `payment.status !== 'pago'` — Review Focus #3 — marca todos os grupos como `pago`, credita `balancePending` de cada vendedor não-oficial 1 única vez, confirma pedido)
  - Rotas Express em `paymentsRouter`: `POST /pix`, `POST /checkout`, e `POST /mp/webhook` roteando `externalReference` sem `:` para `processUnifiedApprovedPayment` e mantendo `orderId:sellerId` para legado.

- [ ] **Step 1: Write the failing tests in `backend/tests/unifiedPayments.test.ts`**

Cobrir:
1. `createUnifiedPixForOrder` gera Pix com `externalReference = String(order._id)`, `amount = order.total`, `expiresAt = order.expiresAt`.
2. Chamada repetida dentro da validade reutiliza o mesmo `pixPaymentId` sem chamar `gateway.createPixCharge` novamente.
3. Quando faltam `< 2 min` para `order.expiresAt`, retorna erro `409` sem chamar o gateway (Review Focus #1).
4. `processUnifiedApprovedPayment` em pedido multi-loja (2 vendedores não-oficiais + 1 loja oficial): marca todos os grupos `pago`, credita `balancePending` apenas dos 2 não-oficiais e avança `order.status = 'confirmado'`.
5. Disparar `processUnifiedApprovedPayment` duas vezes simultâneas para o mesmo `orderId` credita `balancePending` exatamente 1 vez (Review Focus #3).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/unifiedPayments.test.ts`  
Expected: FAIL (`createUnifiedPixForOrder` not exported).

- [ ] **Step 3: Implement unified payment endpoints and atomic webhook in `backend/src/payments.ts`**

Adicionar `createUnifiedPixForOrder`, `createUnifiedCheckoutForOrder`, `processUnifiedApprovedPayment`, rotas `POST /pix` e `POST /checkout`, e branch no `/mp/webhook` para `externalReference` sem `:`. Preservar `/mp/preference` e `/mp/pix` para pedidos legados.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/unifiedPayments.test.ts`  
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```powershell
git add backend/src/payments.ts backend/tests/unifiedPayments.test.ts
git commit -m "feat(payments): adicionar checkout unico Pix/Cartao e webhook atomico multi-loja"
```

---

### Task 5: Escrow Atômico, Confirmação por Loja, Disputa e Auto-liberação em 5 Dias

**Files:**
- Modify: `backend/src/commission.ts`
- Test: `backend/tests/escrowRelease.test.ts`

**Interfaces:**
- Consumes: `Order`, `Seller`, `CommissionLedgerEntry`, `Notification`, `User` (`models.ts`).
- Produces:
  - `SELLER_DELIVERY_RELEASE_DAYS = 5`
  - `releasePaymentGroupCommission(order, group, deps?)`: trava atômica no MongoDB (`paymentGroups.$elemMatch` com `released: false` → `true`) antes de creditar `Seller.balanceAvailable` e criar `CommissionLedgerEntry`.
  - `autoReleaseDeliveredGroups(deps?): Promise<{ ordersChecked: number; groupsReleased: number }>`: libera grupos `status: 'pago'`, `released: false`, `sellerDeliveredAt <= now - 5 dias`, `disputedAt: null` (ou `disputeResolvedAt != null`), notifica comprador/vendedor e marca `order.status = 'entregue'` se todos os grupos estiverem liberados.
  - `autoConfirmOverdueDeliveries()`: atualizado para ignorar grupos com disputa aberta (`disputedAt && !disputeResolvedAt`).

- [ ] **Step 1: Write the failing tests in `backend/tests/escrowRelease.test.ts`**

Cobrir:
1. Carta avulsa (`single`): `releasePaymentGroupCommission` libera 100% (`totalCommission = 0`, `netReleased = group.amount`).
2. Produto lacrado (`booster`): desconta comissão progressiva e grava `CommissionLedgerEntry`.
3. Concorrência: duas chamadas simultâneas a `releasePaymentGroupCommission` no mesmo grupo só creditam `balanceAvailable` 1 vez (Review Focus #4).
4. `autoReleaseDeliveredGroups`: libera grupo com `sellerDeliveredAt` há 5+ dias sem disputa; **não libera** se `sellerDeliveredAt` < 5 dias; **não libera** se `disputedAt` preenchido sem `disputeResolvedAt` (Review Focus #5).
5. `autoConfirmOverdueDeliveries`: ignora pedidos com qualquer grupo em disputa aberta (Review Focus #5).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/escrowRelease.test.ts`  
Expected: FAIL (`autoReleaseDeliveredGroups` not exported).

- [ ] **Step 3: Implement atomic release & 5-day sentinel in `backend/src/commission.ts`**

Atualizar `releasePaymentGroupCommission` com claim atômico (`Order.findOneAndUpdate`), adicionar `autoReleaseDeliveredGroups` (5 dias) e proteger `autoConfirmOverdueDeliveries` contra disputas abertas.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend -- tests/escrowRelease.test.ts backend/tests/commission.test.ts`  
Expected: PASS (all new and existing commission tests).

- [ ] **Step 5: Commit**

```powershell
git add backend/src/commission.ts backend/tests/escrowRelease.test.ts
git commit -m "feat(escrow): tornar liberacao atomica e adicionar auto-liberacao em 5 dias com protecao de disputa"
```

---

### Task 6: Integração de Rotas e Sentinelas em `backend/src/index.ts`

**Files:**
- Modify: `backend/src/index.ts` (`POST /api/orders`, `GET /api/orders`, `GET /api/sellers/me/orders`, `presentOrder`, `PATCH /api/orders/:id/payment-groups/delivered`, `PATCH /api/orders/:id/confirm-delivery`, `POST /api/sellers/me/withdrawals`, `PATCH /api/admin/settings`, novas rotas de cancel/delete/confirm-receipt/dispute/resolve-dispute e agendador)

**Interfaces:**
- Consumes: `orderLifecycle.ts`, `commission.ts` (`autoReleaseDeliveredGroups`, `releasePaymentGroupCommission`), `models.ts`.
- Produces (HTTP API):
  - `POST /api/orders` — exige `< 2` pendentes (`429`), cria `order.payment` único + `expiresAt (+30 min)` + todos os `paymentGroups` com `method: 'mercadopago'`.
  - `POST /api/orders/:id/cancel` — comprador, vendedor participante ou admin.
  - `DELETE /api/orders/:id` — soft-hide (comprador/vendedor) ou hard-delete (admin) só se nunca pago (`409` caso pago).
  - `POST /api/orders/:id/payment-groups/:sellerId/confirm-receipt` — comprador confirma recebimento de 1 loja específica e libera saldo na hora.
  - `POST /api/orders/:id/payment-groups/:sellerId/dispute` — comprador relata problema (`{ reason }`), trava auto-liberação e alerta Admin.
  - `POST /api/admin/orders/:id/payment-groups/:sellerId/resolve-dispute` — admin resolve (`{ action: 'release' | 'refund_manual' }`).
  - `PATCH /api/orders/:id/payment-groups/delivered` — também grava `group.sellerDeliveredAt = now` e informa janela de 5 dias na notificação.
  - `POST /api/sellers/me/withdrawals` — valida `amount >= settings.minWithdrawalAmount`.
  - `presentOrder(order)` — expõe `payment` (com `pixQrDataUrl` gerado a partir de `payment.pixQrCode` quando `status === 'pendente'`, e oculto quando `status === 'cancelado'`), `expiresAt`, `cancelledAt`, `cancelledBy` e campos de escrow/disputa por grupo.

- [ ] **Step 1: Wire all routes, filters (`hiddenByBuyer`/`hiddenBySellers`), `presentOrder`, withdrawal min validation, and scheduled `cancelStaleUnifiedOrders` + `autoReleaseDeliveredGroups` in `backend/src/index.ts`**

- [ ] **Step 2: Run full backend test suite + TypeScript build**

Run: `npm test --prefix d:\Repos\itacare-tcg\backend; if ($?) { npm run build --prefix d:\Repos\itacare-tcg\backend }`  
Expected: All tests PASS and `tsc` compiles with 0 errors.

- [ ] **Step 3: Commit**

```powershell
git add backend/src/index.ts
git commit -m "feat(api): integrar checkout unico, cancelamento/exclusao, disputas e escrow 5 dias nas rotas"
```

---

### Task 7: Front-End (Checkout Único, Cancelar/Excluir, Escrow 5 dias & Admin Disputas)

**Files:**
- Modify: `frontend/src/lib/api.ts` (tipos `Order`, `OrderPayment`, `OrderPaymentGroup`, `Settings` + métodos `createUnifiedPix`, `createUnifiedCheckout`, `cancelOrder`, `deleteOrder`, `confirmGroupReceipt`, `disputeGroup`, `resolveGroupDispute`)
- Modify: `frontend/src/pages/Cart.tsx` (remover menções a múltiplos Pix diretos no resumo do checkout)
- Modify: `frontend/src/pages/OrderDetail.tsx` (bloco único de pagamento Pix 30 min + Cartão, cronômetro regressivo, modal centralizado "Cancelar pedido", botão "Remover da minha lista" em cancelados, bloco por loja com "Confirmar recebimento", contagem de 5 dias e modal "Relatar problema"; preservar fallback visual para pedidos legados sem `order.payment`)
- Modify: `frontend/src/pages/Orders.tsx` (ação rápida "Remover" em pedidos cancelados)
- Modify: `frontend/src/pages/SellerDashboard.tsx` (botão "Marcar como entregue" com aviso de 5 dias, "Cancelar" em pendentes, "Excluir da lista" em cancelados, badge "Em custódia" vs "Disponível para saque" + valor mínimo de saque)
- Modify: `frontend/src/pages/Admin.tsx` (destaque/resolução de disputas, botão "Excluir pedido" em cancelados não pagos, campo `minWithdrawalAmount` nas Configurações)

- [ ] **Step 1: Update `frontend/src/lib/api.ts` with new types and API client functions**

- [ ] **Step 2: Update `OrderDetail.tsx`, `Orders.tsx`, and `Cart.tsx` (centralized layout, blur modals, countdown timer, no QR shown when cancelled)**

- [ ] **Step 3: Update `SellerDashboard.tsx` and `Admin.tsx` (delivery 5-day trigger, cancel/hide/delete actions, dispute resolution, minWithdrawalAmount setting)**

- [ ] **Step 4: Build frontend + verify visually on mobile (`375px`) and desktop (`1440px`)**

Run: `npm run build --prefix d:\Repos\itacare-tcg\frontend`  
Expected: Vite build succeeds with 0 TypeScript/bundle errors.

- [ ] **Step 5: Commit**

```powershell
git add frontend/src/lib/api.ts frontend/src/pages/Cart.tsx frontend/src/pages/OrderDetail.tsx frontend/src/pages/Orders.tsx frontend/src/pages/SellerDashboard.tsx frontend/src/pages/Admin.tsx
git commit -m "feat(ui): checkout unico, cancelar/excluir pedidos, confirmacao por loja e gestao de disputas"
```
