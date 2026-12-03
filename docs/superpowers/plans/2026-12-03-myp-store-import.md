# Importação Inteligente de Loja MYP Cards — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remover o limite mensal de 10 produtos para todos os tipos de produto e adicionar importação multi-TCG da vitrine pública do MYP Cards arquivada nas configurações do lojista, com conferência, diff inteligente e publicação 100% manual na vitrine.

**Architecture:** Backend modular em três arquivos novos sem dependências externas (`mypStoreParser.ts` puro para HTML/anti-SSRF, `mypStoreImporter.ts` para fetch paginado com SSE e reconciliação de diff em `MypArchivedItem`, `mypImportRoutes.ts` como Express Router montado em `/api/seller/myp-import`). Frontend adiciona `MypStoreImportPanel.tsx` integrado às configurações e abas do `SellerDashboard.tsx`, consumindo SSE via `fetch` + `ReadableStream` autenticado pelo cookie `itacare_session`.

**Tech Stack:** Node 22 + Express 4 + TypeScript 5.7 + Mongoose 9 + Zod 4 + `node:test` (`tsx --test`) no backend; React 18 + Vite + CSS nativo no frontend; zero dependências novas.

**Spec:** [2026-12-03-myp-store-import-design.md](file:///D:/Repos/itacare-tcg/docs/superpowers/specs/2026-12-03-myp-store-import-design.md)

## Global Constraints

- Zero novas dependências em `backend/package.json` ou `frontend/package.json` (parser HTML e cliente HTTP 100% stdlib/nativo).
- Nenhuma carta importada do MYP é publicada ou atualizada automaticamente em `Product`; toda mutação na vitrine exige clique manual do lojista (`POST /publish` ou `POST /pause-removed`).
- Anti-SSRF estrito: o backend só faz `fetch` para `https://mypcards.com/{username}` e `https://mypcards.com/{username}/{game}?page={n}` após validar `username` contra `^[a-zA-Z0-9._-]{2,50}$`.
- Vínculo 1-para-1: `Seller.mypUsername` usa índice `{ unique: true, sparse: true }` e deve ficar `undefined` (nunca `''`) quando desvinculado.
- Integridade de produção: nunca rodar `deleteMany` por chave genérica em `Product`; `unlink` limpa apenas `MypArchivedItem` daquele `seller._id` e mantém produtos publicados intactos.
- Todo texto visível na UI e mensagens de erro em PT-BR simples, acabamento visual nível Lovable (responsivo 375px a 1440px+).

## Review Focus

1. **Preços BRL com milhar e espaços não-quebráveis (`R$\u00a01.250,50`)**: parser deve converter para `1250.5`, nunca `1.25` nem `NaN` — pinado em Task 3.
2. **HTML do MYP com entidade/caractere especial ou placeholder `carta-nao-encontrada.png`**: entidades HTML (`&amp;`, `&#039;`) decodificadas no nome e itens sem foto válida contabilizados em `skippedNoImage` sem derrubar a página nem violar `PhotoGuard` — pinado em Task 3.
3. **Scan retorna 0 itens quando já existem itens publicados (ex.: mudança de markup ou resposta truncada do MYP)**: reconciliação NÃO pode marcar o estoque inteiro como `removido_myp` quando a página 1 veio sem `.stream-item` apesar de a loja existir/ter conteúdo suspeito — pinado em Task 4.
4. **Edição manual de preço/estoque no arquivo preservada no re-sync**: se o lojista ajustou `customPrice` de um item `arquivado` para R$ 25 (MYP era R$ 30) e rodar sync de novo sem mudança no MYP, `customPrice` deve permanecer R$ 25 — pinado em Task 4.
5. **Produto publicado excluído manualmente em `Meus anúncios` antes de um novo `publish`/`sync`**: item arquivado não quebra por referência órfã e volta a poder ser republicado (ou tratado como `arquivado`) sem duplicar chave — pinado em Task 5.

---

## Mapa de Arquivos

- **Modify:** `backend/src/commission.ts` — remover `MONTHLY_SELLER_PRODUCT_LIMIT`.
- **Modify:** `backend/src/index.ts` — remover bloqueio mensal em `POST /api/products` e `POST /api/products/bulk`, simplificar `GET /api/products/mine/quota`, montar `mypImportRouter` em `/api/seller/myp-import` e adicionar `DELETE /api/admin/sellers/:id/myp-link`.
- **Modify:** `backend/tests/commission.test.ts` — remover asserção obsoleta de limite mensal de 10 produtos.
- **Modify:** `backend/src/data.ts` — exportar `MYP_SYNC_STATES` e tipo `MypSyncState`.
- **Modify:** `backend/src/models.ts` — adicionar `mypUsername`/`mypLastSyncedAt` em `Seller`, `mypStockKey` em `Product`, e criar model `MypArchivedItem`.
- **Create:** `backend/src/mypStoreParser.ts` — parser HTML puro + validação anti-SSRF de username + mapeamento de condição/idioma/variante/`catalogRef`.
- **Create:** `backend/tests/mypStoreParser.test.ts` — testes unitários do parser e anti-SSRF.
- **Create:** `backend/src/mypStoreImporter.ts` — scanner paginado com throttle/lock/SSE callbacks + `reconcileArchive` (lógica pura de diff separada para teste unitário).
- **Create:** `backend/tests/mypStoreDiff.test.ts` — testes unitários das transições de `syncState` e proteção contra scan vazio/edição manual preservada.
- **Create:** `backend/src/mypImportRoutes.ts` — rotas REST + SSE do vendedor (`/sync`, `/archive`, `/archive/item/:id`, `/archive/bulk-price`, `/archive/items`, `/publish`, `/pause-removed`, `/unlink`).
- **Create:** `backend/tests/mypImportRoutes.test.ts` — testes de validação de schemas Zod, cálculo de ajuste percentual (piso R$ 0,10) e proteção de produto órfão.
- **Modify:** `frontend/src/lib/api.ts` — tipos `MypArchivedItem`, `MypArchiveResponse`, `MypSyncEvent` e métodos `api.mypImport*` (incluindo helper SSE sobre `POST` com `AbortSignal`).
- **Create:** `frontend/src/components/MypStoreImportPanel.tsx` — painel de vinculação, progresso SSE ao vivo, conferência arquivada, ajuste de preço em lote e publicação/pausa manual.
- **Modify:** `frontend/src/pages/SellerDashboard.tsx` — remover UI de cota mensal e integrar `MypStoreImportPanel` nas configurações e na aba superior de ações.
- **Modify:** `frontend/src/styles.css` — estilos responsivos (375px–1440px) do painel MYP seguindo a paleta/tokens existentes do `SellerDashboard`.

---

### Task 1: Remover trava mensal de produtos (backend + UI)

**Files:**
- Modify: `backend/src/commission.ts:12-13`
- Modify: `backend/src/index.ts:41,758-776,1115-1126,1166-1185`
- Modify: `backend/tests/commission.test.ts:1-45`
- Modify: `frontend/src/pages/SellerDashboard.tsx:1078-1100,1166-1182`

**Interfaces:**
- Produces: `GET /api/products/mine/quota` retorna `{ isExempt: true, count: 0, limit: 0, remaining: 999999 }` para retrocompatibilidade; `POST /api/products` e `POST /api/products/bulk` não bloqueiam por cota mensal para nenhuma categoria.

- [ ] **Step 1: Atualizar `backend/tests/commission.test.ts`**

Remover a importação e o teste `deve ter limite mensal padrao de 10 produtos para lojistas comuns`, garantindo que os testes de `isFeeCategory` e `commissionTierForUnits` continuem intactos.

- [ ] **Step 2: Remover `MONTHLY_SELLER_PRODUCT_LIMIT` de `backend/src/commission.ts` e remover os bloqueios em `backend/src/index.ts`**

Em `backend/src/commission.ts`: remover a constante `MONTHLY_SELLER_PRODUCT_LIMIT`.
Em `backend/src/index.ts`:
- Remover `MONTHLY_SELLER_PRODUCT_LIMIT` do import de `./commission.js` e remover a helper `getMonthlyProductCount` caso não tenha mais nenhum chamador.
- Remover os blocos de bloqueio `403`/`400` em `POST /api/products` (~L1115–1125) e `POST /api/products/bulk` (~L1166–1184).
- Atualizar `GET /api/products/mine/quota` (~L758–776) para retornar `{ isExempt: true, count: 0, limit: 0, remaining: 999999 }`.

- [ ] **Step 3: Remover alertas e card de "Cota mensal" em `frontend/src/pages/SellerDashboard.tsx`**

Remover o bloco de alerta `quota && !quota.isExempt && quota.remaining <= 0` (~L1078–1099), o stat card `Cota mensal` (~L1166–1182) e o state/chamada `myQuota` se ficar sem uso no arquivo.

- [ ] **Step 4: Rodar testes e build para confirmar zero regressão**

Run: `npm test --prefix backend` e `npm run build --prefix backend` e `npm run build --prefix frontend`
Expected: `commission.test.ts` e demais testes PASS; `tsc` e `vite build` exit 0.

- [ ] **Step 5: Commit**

```bash
git add backend/src/commission.ts backend/src/index.ts backend/tests/commission.test.ts frontend/src/pages/SellerDashboard.tsx
git commit -m "feat(seller): remover limite mensal de cadastro de produtos"
```

---

### Task 2: Extensão dos Schemas MongoDB (`Seller`, `Product`, `MypArchivedItem`)

**Files:**
- Modify: `backend/src/data.ts:360-405`
- Modify: `backend/src/models.ts:28-122,600-630`

**Interfaces:**
- Produces (`backend/src/data.ts`): `export const MYP_SYNC_STATES = ['arquivado', 'publicado', 'alterado', 'removido_myp'] as const;` e `export type MypSyncState = (typeof MYP_SYNC_STATES)[number];`.
- Produces (`backend/src/models.ts`):
  - `Seller`: campos opcionais `mypUsername?: string`, `mypLastSyncedAt?: Date` + índice `{ mypUsername: 1 }, { unique: true, sparse: true }`.
  - `Product`: campo opcional `mypStockKey?: string` + índice `{ seller: 1, mypStockKey: 1 }, { unique: true, sparse: true }`.
  - `MypArchivedItem` + `MypArchivedItemDoc` com todos os campos da Seção 4.3 da spec e índices `{ seller: 1, mypStockKey: 1 }` (`unique: true`) e `{ seller: 1, syncState: 1, game: 1 }`.

- [ ] **Step 1: Exportar `MYP_SYNC_STATES` e `MypSyncState` em `backend/src/data.ts`**

Adicionar logo após `PRODUCT_STATUSES` e exportar o tipo junto aos demais union types.

- [ ] **Step 2: Atualizar `sellerSchema`, `productSchema` e criar `MypArchivedItem` em `backend/src/models.ts`**

Importar `MYP_SYNC_STATES` de `./data.js`. Garantir que `mypUsername` e `mypStockKey` tenham `default: undefined` (nunca `''`) para compatibilidade com índice `unique + sparse`. Exportar `MypArchivedItem` e `type MypArchivedItemDoc`.

- [ ] **Step 3: Validar compilação TypeScript do backend**

Run: `npm run build --prefix backend`
Expected: exit 0 sem erros de tipagem.

- [ ] **Step 4: Commit**

```bash
git add backend/src/data.ts backend/src/models.ts
git commit -m "feat(db): adicionar campos MYP em Seller/Product e model MypArchivedItem"
```

---

### Task 3: Parser HTML puro do MYP + guarda anti-SSRF (`mypStoreParser.ts`)

**Files:**
- Create: `backend/src/mypStoreParser.ts`
- Test: `backend/tests/mypStoreParser.test.ts`

**Interfaces:**
- Consumes: `GAME_IDS`, `GameId`, `Condition`, `Language`, `CardVariant` de `backend/src/data.ts`.
- Produces (`backend/src/mypStoreParser.ts`):
  - `export interface ParsedMypSingle { mypStockKey: string; mypProductId: string; mypCardCode: string; mypUrl: string; game: GameId; name: string; originalName: string; setName: string; editionCode: string; cardNumber: string; condition: Condition; cardLanguage: '' | Language; variant: CardVariant; imageUrl: string; imageZoomUrl: string; catalogRef: string; mypPrice: number; mypStock: number; }`
  - `export function parseMypUsername(input: string): string | null`
  - `export function extractSellerGames(html: string, username: string): GameId[]`
  - `export function hasSellerProfileHeader(html: string): boolean`
  - `export function parseMypStorePage(html: string, fallbackGame: GameId): { items: ParsedMypSingle[]; skippedNonSingles: number; skippedNoImage: number; hasMore: boolean }`

- [ ] **Step 1: Escrever testes falhando em `backend/tests/mypStoreParser.test.ts`**

Cobrir com asserções exatas:
1. `parseMypUsername`:
   - `'Wallax'` → `'wallax'`, `'@Wallax'` → `'wallax'`, `'https://mypcards.com/Wallax'` → `'wallax'`, `'https://www.mypcards.com/Wallax/pokemon?page=2'` → `'wallax'`, `'mypcards.com/Loja_Top-1'` → `'loja_top-1'`.
   - Rejeita (`null`): `'https://evil.com/Wallax'`, `'http://127.0.0.1/Wallax'`, `'https://mypcards.com.evil.com/Wallax'`, `'pokemon'`, `'api'`, `'../etc/passwd'`, `''`, `'a'`.
2. `extractSellerGames`: encontra `['/Wallax/pokemon', '/Wallax/onepiece']` → `['pokemon', 'onepiece']`; quando não há sub-link explícito, infere pelo `data-ga-item-id` ou `/pokemon/produto/`.
3. `parseMypStorePage` com fixtures HTML fiéis ao MYP:
   - Carta PT `NM` normal (`pokemon_pre_012/131`, `Ogerpon Máscara Turquesa ex (012/131)`, `nome-original: Teal Mask Ogerpon ex`, `PRE`, `R$ 20,00`, `qty: 2`) → `name: 'Ogerpon Máscara Turquesa ex'`, `cardNumber: '012/131'`, `condition: 'NM'`, `cardLanguage: 'pt'`, `variant: 'normal'`, `mypPrice: 20`, `mypStock: 2`, `catalogRef` iniciando com `'card:myp:'`, `imageZoomUrl` sem `_thumb`.
   - Condições `SP` → `'LP'`, `DM` → `'DMG'`, variantes `Reverse Foil` → `'reverse_holo'`, `Foil` → `'foil'`, `Energy Symbol` → `'energy_symbol'`, idioma `Inglês` → `'en'`, `Japonês` → `'jp'`.
   - **Review Focus #1:** preço `'R$\u00a01.250,50'` → `1250.5`.
   - **Review Focus #2:** entidade HTML `'Nidoran &amp; Pikachu &#039;EX&#039;'` decodificada corretamente; item com `carta-nao-encontrada.png` vai para `skippedNoImage: 1` e não entra em `items`; item sem `.card-edicao` e sem `.card-qualidade` (selado) vai para `skippedNonSingles: 1`.
   - `hasMore`: `true` quando há `#btn-carregar-mais-itens` e 20 itens; `false` quando há menos de 20 itens ou sem botão.

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx --prefix backend tsx --test tests/mypStoreParser.test.ts`
Expected: FAIL (módulo `mypStoreParser.js` ainda não existe).

- [ ] **Step 3: Implementar `backend/src/mypStoreParser.ts`**

Parser HTML zero-deps (stdlib pura): helper `decodeHtmlEntities` (cobre `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#039;`, `&#x27;`, `&nbsp;`, entidades numéricas), helper `parseBrlPrice` (remove `R$`, espaços normais/`\u00a0`, pontos de milhar, troca `,` por `.`), `toMypSlug` (mesmo padrão de `mypCards.ts` para `catalogRef` bater com buscas existentes), e extração determinística de cada `<li class="stream-item"`.

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx --prefix backend tsx --test tests/mypStoreParser.test.ts`
Expected: todos os testes PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/mypStoreParser.ts backend/tests/mypStoreParser.test.ts
git commit -m "feat(myp): adicionar parser HTML puro e guarda anti-SSRF de loja MYP"
```

---

### Task 4: Motor de Scan Paginado + Diff Inteligente (`mypStoreImporter.ts`)

**Files:**
- Create: `backend/src/mypStoreImporter.ts`
- Test: `backend/tests/mypStoreDiff.test.ts`

**Interfaces:**
- Consumes: `parseMypUsername`, `extractSellerGames`, `hasSellerProfileHeader`, `parseMypStorePage`, `ParsedMypSingle` de `backend/src/mypStoreParser.ts`; `MypArchivedItem`, `Product`, `Seller` de `backend/src/models.ts`; `MypSyncState`, `GameId` de `backend/src/data.ts`.
- Produces (`backend/src/mypStoreImporter.ts`):
  - `export interface SyncProgressEvent { type: 'start' | 'progress' | 'game_done' | 'done' | 'error'; ... }`
  - `export interface SyncSummary { mypUsername: string; totalFound: number; novas: number; alteradas: number; iguais: number; removidas: number; skippedNonSingles: number; skippedNoImage: number; games: { game: GameId; count: number }[]; }`
  - `export function computeArchiveDiff(existing: ExistingArchiveSnapshot[], scanned: ParsedMypSingle[], options: { allowEmptyRemoval: boolean }): DiffPlan` (função pura para TDD!)
  - `export async function syncMypStoreToArchive(params: { sellerId: string; mypUsername: string; signal: AbortSignal; onEvent: (ev: SyncProgressEvent) => void; fetcher?: typeof fetch }): Promise<SyncSummary>`
  - `export function isSellerSyncInProgress(sellerId: string): boolean`

- [ ] **Step 1: Escrever testes falhando em `backend/tests/mypStoreDiff.test.ts`**

Testar `computeArchiveDiff`:
1. Item novo não presente em `existing` → entra em `toInsert` com `syncState: 'arquivado'`, `customPrice = mypPrice`, `customStock = mypStock`.
2. **Review Focus #4:** item já existente com `syncState: 'arquivado'` e edição manual do lojista (`mypPrice: 30, customPrice: 25`) quando re-escaneado com `mypPrice: 30` → mantém `customPrice: 25`. Se o lojista não editou (`customPrice === prev.mypPrice`), acompanha o novo `mypPrice`.
3. Item já publicado (`publishedProductId` presente, `publishedPrice: 20, publishedStock: 2`):
   - Re-escaneado com preço `20` e estoque `2` → `syncState: 'publicado'` (`iguais++`).
   - Re-escaneado com preço `18` ou estoque `1` → `syncState: 'alterado'` (`alteradas++`), atualizando `customPrice: 18` / `customStock: 1` (sem tocar na vitrine).
   - Ausente no scan (com `scanned.length > 0`) → `syncState: 'removido_myp'` (`removidas++`).
   - Se estava `removido_myp` e voltou a aparecer igual à vitrine → volta para `'publicado'`.
4. Item nunca publicado (`publishedProductId: null`) que sumiu no scan (com `scanned.length > 0`) → entra em `toDeleteIds` (limpa rascunho obsoleto).
5. **Review Focus #3:** quando `scanned.length === 0` e `allowEmptyRemoval === false` → NÃO marca nenhum publicado como `removido_myp` nem deleta rascunhos (proteção contra falha/mudança de markup).

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx --prefix backend tsx --test tests/mypStoreDiff.test.ts`
Expected: FAIL (módulo `mypStoreImporter.js` ainda não existe).

- [ ] **Step 3: Implementar `backend/src/mypStoreImporter.ts`**

Implementar:
- Lock `activeSyncSellers = new Set<string>()` em `try/finally`.
- `fetchMypHtml` com `User-Agent` padrão, `AbortSignal.any([signal, AbortSignal.timeout(10_000)])`, 1 retry após 1500ms para status 429/5xx, e erro amigável para 404/loja inexistente (`!hasSellerProfileHeader(html)`).
- Loop por jogo descoberto e página `1..100` (teto de `5000` itens totais, pausa `400ms` entre páginas, deduplicação por `mypStockKey` para detectar loop de última página repetida).
- Checagem de integridade: se o scan terminar com 0 itens mas o HTML continha sinais de lista/erro de parse, aborta com erro explícito sem apagar nem marcar nada como removido.
- Aplicação do `DiffPlan` em `MypArchivedItem` via `bulkWrite` (somente no `sellerId` autenticado; **zero escrita em `Product`**) + atualização de `Seller.mypLastSyncedAt`.

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx --prefix backend tsx --test tests/mypStoreDiff.test.ts`
Expected: todos os testes PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/mypStoreImporter.ts backend/tests/mypStoreDiff.test.ts
git commit -m "feat(myp): adicionar motor de scan paginado SSE e reconciliacao de diff"
```

---

### Task 5: Rotas REST/SSE do Importador + Rota Admin de Desvínculo (`mypImportRoutes.ts`)

**Files:**
- Create: `backend/src/mypImportRoutes.ts`
- Modify: `backend/src/index.ts:145-155,2200-2225` (montagem do router + rota admin `DELETE /api/admin/sellers/:id/myp-link`)
- Test: `backend/tests/mypImportRoutes.test.ts`

**Interfaces:**
- Consumes: `requireAuth` de `backend/src/auth.ts`; `MypArchivedItem`, `Product`, `Seller` de `backend/src/models.ts`; `parseMypUsername` de `backend/src/mypStoreParser.ts`; `syncMypStoreToArchive`, `isSellerSyncInProgress` de `backend/src/mypStoreImporter.ts`.
- Produces (`backend/src/mypImportRoutes.ts`):
  - `export const mypImportRouter: Router`
  - `export function applyPercentAdjustment(basePrice: number, percent: number): number` (helper puro testável: arredondamento 2 casas, piso `0.10`)
  - `export function resolvePublishAction(item: { syncState: string; publishedProductId: string | null }, existingProductExists: boolean): 'create' | 'update' | 'skip'` (helper puro testável para Review Focus #5)
  - Endpoints sob `/api/seller/myp-import`: `POST /sync` (SSE), `GET /archive`, `PATCH /archive/item/:id`, `PATCH /archive/bulk-price`, `DELETE /archive/items`, `POST /publish`, `POST /pause-removed`, `DELETE /unlink`.
  - Endpoint admin em `backend/src/index.ts`: `DELETE /api/admin/sellers/:id/myp-link`.

- [ ] **Step 1: Escrever testes falhando em `backend/tests/mypImportRoutes.test.ts`**

Testar:
1. `applyPercentAdjustment`: `(30, -10) → 27`, `(5, -5) → 4.75`, `(0.15, -90) → 0.1` (piso mínimo `R$ 0,10`), `(10, 0) → 10`, `(10, 15) → 11.5`.
2. **Review Focus #5 (`resolvePublishAction`):**
   - `arquivado` sem `publishedProductId` → `'create'`.
   - `alterado` com `publishedProductId` e produto existente → `'update'`.
   - `alterado` ou `publicado` com `publishedProductId` mas `existingProductExists: false` (vendedor excluiu o produto em `Meus anúncios`) → `'create'` (permite republicar sem erro de referência órfã).
   - `publicado` com produto existente → `'skip'`.

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx --prefix backend tsx --test tests/mypImportRoutes.test.ts`
Expected: FAIL (módulo `mypImportRoutes.js` ainda não existe).

- [ ] **Step 3: Implementar `backend/src/mypImportRoutes.ts` e montar em `backend/src/index.ts`**

Detalhes essenciais do contrato:
- `POST /sync`: rate limiter em memória (`5` reqs / 15 min por seller), valida `input` via `parseMypUsername` (ou usa `seller.mypUsername`), checa se outro `Seller` já possui `mypUsername` (409 com mensagem clara), salva `seller.mypUsername` se ainda não vinculado, abre stream SSE (`Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`), conecta `req.on('close', () => controller.abort())`, escreve eventos `event: <type>\ndata: <json>\n\n`.
- `GET /archive`: filtros `syncState`, `game`, `q` (com `escapeRegex`), paginação (`page`, `limit` máx 100), e agregação `summary` (`total`, `arquivado`, `publicado`, `alterado`, `removido_myp`, `totalValue`, `games`).
- `PATCH /archive/item/:id`: valida `customPrice >= 0.1` e `customStock >= 0` (inteiro) com Zod, checa posse `{ _id, seller: seller._id }`.
- `PATCH /archive/bulk-price`: valida `percent` entre `-90` e `200`, aplica sobre `mypPrice` com `applyPercentAdjustment`, respeitando `itemIds` ou `scope` + `game` opcional.
- `DELETE /archive/items`: remove apenas `MypArchivedItem` com `seller: seller._id` e `publishedProductId: null` (ou para publicados, apenas limpa o registro do arquivo sem tocar em `Product`).
- `POST /publish`: processa até 500 itens por chamada, retorna `{ publishedCount, updatedCount, skippedCount, remainingCount, errors }`. Na criação de `Product`, usa `category: 'single'`, `status: customStock > 0 ? 'ativo' : 'inativo'`, `mypStockKey`, e trata colisão de índice único `{ seller, mypStockKey }` de forma idempotente (vinculando ao existente em vez de falhar).
- `POST /pause-removed`: atualiza `Product` para `{ stock: 0, status: 'inativo' }` (checagem de posse `seller: seller._id`) e remove o item `removido_myp` do arquivo.
- `DELETE /unlink`: `$unset: { mypUsername: 1, mypLastSyncedAt: 1 }` no `Seller` e `MypArchivedItem.deleteMany({ seller: seller._id })` (nunca toca em `Product`).
- Em `backend/src/index.ts`: montar `app.use('/api/seller/myp-import', mypImportRouter)` e adicionar `DELETE /api/admin/sellers/:id/myp-link` no bloco `/api/admin`.

- [ ] **Step 4: Rodar todos os testes e build do backend**

Run: `npm test --prefix backend` e `npm run build --prefix backend`
Expected: 100% dos testes PASS (incluindo os novos e todos os existentes) e `tsc` exit 0.

- [ ] **Step 5: Commit**

```bash
git add backend/src/mypImportRoutes.ts backend/src/index.ts backend/tests/mypImportRoutes.test.ts
git commit -m "feat(myp): adicionar rotas REST/SSE de importacao arquivada e publicacao manual"
```

---

### Task 6: Frontend — Cliente API, Painel `MypStoreImportPanel` e Integração no `SellerDashboard`

**Files:**
- Modify: `frontend/src/lib/api.ts:518-555,1230-1255`
- Create: `frontend/src/components/MypStoreImportPanel.tsx`
- Modify: `frontend/src/pages/SellerDashboard.tsx:1005-1255`
- Modify: `frontend/src/styles.css` (seção dedicada ao painel MYP)

**Interfaces:**
- Consumes: endpoints `/api/seller/myp-import/*` da Task 5.
- Produces:
  - `frontend/src/lib/api.ts`: campos opcionais `mypUsername?: string; mypLastSyncedAt?: string;` em `Seller`; tipos `MypSyncState`, `MypArchivedItem`, `MypArchiveSummary`, `MypArchiveResponse`, `MypSyncEvent`; métodos `api.mypImportSyncStream`, `api.mypImportArchive`, `api.mypImportUpdateItem`, `api.mypImportBulkPrice`, `api.mypImportDeleteItems`, `api.mypImportPublish`, `api.mypImportPauseRemoved`, `api.mypImportUnlink`.
  - `frontend/src/components/MypStoreImportPanel.tsx`: componente `<MypStoreImportPanel seller={seller} onProductsChanged={load} onSellerUpdated={setSeller} />` com todos os estados (não vinculado, escaneando SSE com progresso + cancelar, painel arquivado com pills clicáveis, busca/filtro de jogo, ajuste percentual `-5%/-10%/personalizado`, edição inline, modal de confirmação de publicação manual com iteração automática se `remainingCount > 0`, pausa manual de removidas e desvínculo).

- [ ] **Step 1: Adicionar tipos e métodos `api.mypImport*` em `frontend/src/lib/api.ts`**

Implementar `mypImportSyncStream(input: string | undefined, onEvent: (ev: MypSyncEvent) => void, signal?: AbortSignal)` usando `fetch` com `method: 'POST'`, `credentials: 'include'`, `ReadableStream` + `TextDecoder`, parseando blocos SSE `event:` / `data:` com buffer de linha completo (evitando corte no meio de chunks TCP).

- [ ] **Step 2: Criar `frontend/src/components/MypStoreImportPanel.tsx`**

Implementar com acabamento visual completo (ícones SVG/Lucide do próprio projeto em `Icons.tsx`, zero emojis soltos como ícones, bordas sutis, transições suaves, skeletons de loading, empty state rico):
- Modo **compacto nas configs** (card junto de `StoreNamePanel`/`PixSettingsPanel` mostrando status vinculado + botão "Abrir estoque arquivado" / "Conectar loja MYP") e modo **expandido** na aba dedicada **"Importar do MYP"** no `SellerDashboard` (com badge de pendentes: `arquivado + alterado + removido_myp`).
- Fluxo de publicação **sempre com confirmação manual explícita**: modal mostrando *"X cartas serão publicadas na sua vitrine (valor total R$ Y). Singles têm taxa 0%."* — e se `remainingCount > 0`, continua enviando lotes até concluir com progresso visível.
- Fluxo de itens `alterado` mostrando *Antes (vitrine) → Novo (MYP)* lado a lado antes do clique em **"Aplicar alterações na vitrine"**.
- Fluxo de itens `removido_myp` destacando *"Sumiu da sua loja no MYP — provavelmente vendida lá"* com botão manual **"Pausar na vitrine"**.

- [ ] **Step 3: Integrar no `frontend/src/pages/SellerDashboard.tsx` e adicionar CSS responsivo em `frontend/src/styles.css`**

Adicionar aba `'myp'` ao `activeTab` de `SellerDashboard.tsx`, botão **"Importar do MYP"** em `nav.seller-dash-tabs`, card de atalho na coluna de configurações (`seller-dash-col`), e regras responsivas (desktop tabela limpa + mobile `375px` cards empilhados sem overflow horizontal).

- [ ] **Step 4: Validar builds e testes completos + revisão visual**

Run: `npm run build --prefix backend` && `npm test --prefix backend` && `npm run build --prefix frontend`
Expected: builds exit 0, todos os testes PASS.
Se rodar localmente com dev server, validar visualmente em `375px` e `1440px` (e garantir que nenhum dado de teste permaneça no banco).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/components/MypStoreImportPanel.tsx frontend/src/pages/SellerDashboard.tsx frontend/src/styles.css
git commit -m "feat(seller-ui): adicionar painel de importacao arquivada da loja MYP"
```

---

## Checklist Final de Verificação (antes de concluir a branch)

- [ ] `npm test --prefix backend` — 100% PASS (zero skips)
- [ ] `npm run build --prefix backend` — exit 0
- [ ] `npm run build --prefix frontend` — exit 0
- [ ] `git diff --stat` — somente arquivos dentro do escopo desta spec (zero "while I'm here")
- [ ] Confirmar que `POST /api/seller/myp-import/sync` contra `https://mypcards.com/Wallax` arquiva as cartas sem criar nenhum `Product` na vitrine até o clique manual em "Publicar".
