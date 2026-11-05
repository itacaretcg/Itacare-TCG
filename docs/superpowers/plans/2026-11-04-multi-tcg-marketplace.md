# Multi-TCG Marketplace Expansion & Hybrid Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Transform the marketplace into a full Multi-TCG platform with hybrid card search (dedicated open APIs + official MYP Cards API), live Brazilian market prices in BRL with a 1-click apply button, adaptive game attributes, and public store filters.

**Architecture:** A polymorphic `TcgCardProvider` engine in the backend dispatches searches by `gameId` in parallel across specialized open APIs (OPTCG, YGOPRODeck, Scryfall, Lorcana API, DigimonCard.io) and MYP Cards (24 games), deduplicating results, attaching live BRL prices, and caching in memory. The frontend updates `CardPicker` with Top TCG tabs, market price cards, dynamic product form elements, and marketplace catalog filters by game.

**Tech Stack:** TypeScript (ESM), Node.js / Express, MongoDB / Mongoose, React 18, Vite.

**Spec:** `docs/superpowers/specs/2026-11-04-multi-tcg-marketplace-design.md`

## Global Constraints

- Backwards compatibility: all existing products must default to `game = 'pokemon'` without database migration breaking existing orders, sellers, reviews, or carts.
- External API timeout: all external HTTP calls must use `AbortSignal.timeout(4000)`.
- MYP Cards rate limiting: respect the 50 req/min token rate limit using the existing throttler in `backend/src/mypCards.ts`.
- Zero unhandled exceptions: if an external API fails or is down, gracefully fallback to the other provider or return an empty array without crashing the endpoint.

## Review Focus

1. **Unregistered or invalid game ID:** The endpoint defaults gracefully to `pokemon` or returns an empty list without 500 error.
2. **Missing `MYP_API_TOKEN`:** Dedicated APIs continue to return cards, sets, and images normally with `marketPrice = undefined`.
3. **Card name with special characters / quotes:** Characters like `Eustass "Captain" Kid` or `Monkey.D.Luffy` resolve cleanly in URL encoding.
4. **Existing Pokémon product creation:** An existing Pokémon single or booster creation payload passes validation without requiring new game-specific fields.
5. **Deduplication edge cases:** When both OPTCG/YGOPRODeck and MYP return the same card, the result has the high-res art and the BRL price attached.

---

### Task 1: Domain Modeling & Data Schema (Backend & Frontend Types)

**Files:**
- Modify: `backend/src/data.ts`
- Modify: `backend/src/models.ts`
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/lib/api.ts`
- Test: `backend/tests/tcgData.test.ts`

**Interfaces:**
- Produces: `GAME_IDS`, `TOP_GAMES`, `EXTENDED_GAMES`, `GAME_CARD_ATTRIBUTES`, `GameId`, and updated `Product` model with `game: GameId`.

- [x] **Step 1: Write unit test for games list and attributes**

Create `backend/tests/tcgData.test.ts`:
```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_IDS, TOP_GAMES, EXTENDED_GAMES, GAME_CARD_ATTRIBUTES } from '../src/data.js';

test('TCG data definitions', () => {
  assert.ok(GAME_IDS.includes('pokemon'));
  assert.ok(GAME_IDS.includes('onepiece'));
  assert.ok(GAME_IDS.includes('yugioh'));
  assert.ok(GAME_IDS.includes('magic'));
  assert.ok(GAME_IDS.includes('lorcana'));
  assert.ok(GAME_IDS.includes('digimon'));
  assert.ok(GAME_IDS.includes('gundam'));
  assert.equal(TOP_GAMES.length, 8);
  assert.ok(EXTENDED_GAMES.length >= 10);
  assert.ok(GAME_CARD_ATTRIBUTES.pokemon);
  assert.ok(GAME_CARD_ATTRIBUTES.onepiece);
  assert.ok(GAME_CARD_ATTRIBUTES.yugioh);
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npm test -w backend -- tests/tcgData.test.ts`
Expected: FAIL with missing exports in `data.js`.

- [x] **Step 3: Implement game constants, attributes and update Product schema**

In `backend/src/data.ts`:
- Export `TOP_GAMES`, `EXTENDED_GAMES`, `GAME_IDS`, `GameId`, `GAME_CARD_ATTRIBUTES`.
In `backend/src/models.ts`:
- Add `game: { type: String, enum: GAME_IDS, default: 'pokemon', required: true, index: true }` to `productSchema`.
- Relax `type: { type: String, required: true, default: 'colorless' }` in `productSchema`.
- Add index `productSchema.index({ status: 1, game: 1 })`.
In `frontend/src/types.ts` and `frontend/src/lib/api.ts`:
- Mirror `GameId`, `TOP_GAMES`, `EXTENDED_GAMES`, `GAME_CARD_ATTRIBUTES`, and add `game?: string` and `marketPrice?: { min: number; avg: number; currency: 'BRL' }` to `CardHit` and `Product`.

- [x] **Step 4: Run test to verify it passes**

Run: `npm test -w backend -- tests/tcgData.test.ts`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add backend/src/data.ts backend/src/models.ts frontend/src/types.ts frontend/src/lib/api.ts backend/tests/tcgData.test.ts
git commit -m "feat(domain): adicionar catalogo de jogos multi-tcg e atualizar schema de produto"
```

---

### Task 2: Multi-TCG Provider Architecture & Conectors

**Files:**
- Create: `backend/src/tcg/types.ts`
- Create: `backend/src/tcg/providers/pokemonProvider.ts`
- Create: `backend/src/tcg/providers/onePieceProvider.ts`
- Create: `backend/src/tcg/providers/yugiohProvider.ts`
- Create: `backend/src/tcg/providers/magicProvider.ts`
- Create: `backend/src/tcg/providers/lorcanaProvider.ts`
- Create: `backend/src/tcg/providers/digimonProvider.ts`
- Create: `backend/src/tcg/providers/genericMypProvider.ts`
- Create: `backend/src/tcg/registry.ts`
- Test: `backend/tests/tcgProviders.test.ts`

**Interfaces:**
- Consumes: `backend/src/mypCards.ts` (with `mypApiGet`)
- Produces: `getTcgProvider(gameId: string): TcgCardProvider`, `searchTcgCards(gameId: string, q: string): Promise<CardSearchResult[]>`, `resolveTcgCardById(id: string): Promise<CardSearchResult | null>`.

- [x] **Step 1: Write unit test for provider registry and routing**

Create `backend/tests/tcgProviders.test.ts`:
```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { getTcgProvider } from '../src/tcg/registry.js';

test('Provider registry returns appropriate provider per game', () => {
  assert.equal(getTcgProvider('pokemon').gameId, 'pokemon');
  assert.equal(getTcgProvider('onepiece').gameId, 'onepiece');
  assert.equal(getTcgProvider('yugioh').gameId, 'yugioh');
  assert.equal(getTcgProvider('magic').gameId, 'magic');
  assert.equal(getTcgProvider('lorcana').gameId, 'lorcana');
  assert.equal(getTcgProvider('digimon').gameId, 'digimon');
  assert.equal(getTcgProvider('gundam').gameId, 'gundam');
  assert.equal(getTcgProvider('unknown_game').gameId, 'pokemon');
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npm test -w backend -- tests/tcgProviders.test.ts`
Expected: FAIL with module not found.

- [x] **Step 3: Implement `TcgCardProvider` interface and all 7 providers**

1. `backend/src/tcg/types.ts`: Define `TcgCardProvider`, `MarketPrice`, `CardSearchResult`.
2. `pokemonProvider.ts`: Wraps existing `searchCards` from `backend/src/cardSearch.ts`.
3. `onePieceProvider.ts`:
   - Calls `https://optcgapi.com/api/cards?name=${q}` and MYP `/onepiece/carta/${q}` in parallel.
   - Extracts number, name, set, image, and `marketPrice` (`avg_price`, `min_price`).
4. `yugiohProvider.ts`:
   - Calls `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${q}` and MYP `/yugioh/carta/${q}` in parallel.
   - Normalizes Konami passcode, attribute, rarity, sets, and attaches BRL market price.
5. `magicProvider.ts`:
   - Calls `https://api.scryfall.com/cards/search?q=${q}` and MYP `/magic/carta/${q}` in parallel.
6. `lorcanaProvider.ts`:
   - Calls `https://api.lorcana-api.com/cards/fetch?search=${q}` and MYP `/lorcana/carta/${q}` in parallel.
7. `digimonProvider.ts`:
   - Calls `https://digimoncard.io/api-public/search.php?n=${q}` and MYP `/digimon/carta/${q}` in parallel.
8. `genericMypProvider.ts`:
   - Queries `/{gameId}/carta/{q}` and `/{gameId}/precos` directly for all remaining games.
9. `registry.ts`:
   - Dispatches by gameId, caches query results with TTL 15min in memory.

- [x] **Step 4: Run test to verify it passes**

Run: `npm test -w backend -- tests/tcgProviders.test.ts`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add backend/src/tcg/ backend/tests/tcgProviders.test.ts
git commit -m "feat(tcg): implementar provedores especializados de busca e registro unificado"
```

---

### Task 3: Backend API Integration & Search Routes

**Files:**
- Modify: `backend/src/index.ts`
- Test: `backend/tests/tcgEndpoints.test.ts`

**Interfaces:**
- Consumes: `searchTcgCards` from `backend/src/tcg/registry.js`
- Modifies: `GET /api/cards/search?q=...&game=...`, `GET /api/products?game=...`, `productSchema` in `backend/src/index.ts`.

- [x] **Step 1: Write integration tests for API search route with `game` query param**

Create `backend/tests/tcgEndpoints.test.ts`:
```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { searchTcgCards } from '../src/tcg/registry.js';

test('searchTcgCards accepts game parameter and returns array', async () => {
  const opHits = await searchTcgCards('onepiece', 'Nami');
  assert.ok(Array.isArray(opHits));
  const ygoHits = await searchTcgCards('yugioh', 'Dark Magician');
  assert.ok(Array.isArray(ygoHits));
});
```

- [x] **Step 2: Run test to verify it passes / executes correctly**

Run: `npm test -w backend -- tests/tcgEndpoints.test.ts`
Expected: PASS

- [x] **Step 3: Update endpoints in `backend/src/index.ts`**

- In `GET /api/cards/search`:
  Extract `const game = String(req.query.game ?? 'pokemon')`.
  Call `searchTcgCards(game, parsed.data)` with pagination.
- In `productSchema` validator:
  Add `game: z.enum(GAME_IDS).default('pokemon')`.
  Update `type: z.string().min(1).max(30).default('colorless')`.
- In `GET /api/products`:
  If `q.game` is passed, filter `filter.game = q.game`.
- In `GET /api/cards/games`:
  Endpoint returning `{ topGames: TOP_GAMES, extendedGames: EXTENDED_GAMES }`.

- [x] **Step 4: Run full backend test suite**

Run: `npm test -w backend`
Expected: ALL 18+ tests PASS.

- [x] **Step 5: Commit**

```bash
git add backend/src/index.ts backend/tests/tcgEndpoints.test.ts
git commit -m "feat(api): suportar parametro game na busca de cartas e filtro de produtos"
```

---

### Task 4: Frontend `CardPicker` with Top TCG Tabs & Suggested Market Price

**Files:**
- Modify: `frontend/src/components/CardPicker.tsx`
- Modify: `frontend/src/styles.css`
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Consumes: `api.cardSearch(q, page, pageSize, game)`
- Produces: `CardPicker` emitting `onPick(card)` with `marketPrice` and `game`.

- [x] **Step 1: Add `game` parameter to `api.cardSearch` in `frontend/src/lib/api.ts`**

Update `frontend/src/lib/api.ts`:
```ts
cardSearch: (q: string, page = 1, pageSize = 40, game = 'pokemon') =>
  request<CardSearchPage>(`/cards/search?q=${encodeURIComponent(q)}&page=${page}&pageSize=${pageSize}&game=${encodeURIComponent(game)}`),
```

- [x] **Step 2: Update `CardPicker.tsx` with game tabs and market price pill**

In `frontend/src/components/CardPicker.tsx`:
- Add state `selectedGame` (default `'pokemon'`).
- Render top bar with buttons for each Top TCG (`⚡ Pokémon`, `🏴‍☠️ One Piece`, `👁️ Yu-Gi-Oh!`, `🔮 Magic`, `✨ Lorcana`, `🦖 Digimon`, `🐉 Dragon Ball`, `🤖 Gundam`) + dropdown select for `Outros TCGs`.
- Pass `selectedGame` to `api.cardSearch(term, 1, 40, selectedGame)`.
- If selected card has `c.marketPrice`, render the suggestion card with:
  - Average price and min price in BRL.
  - Button `[ ✨ Aplicar preço médio (R$ X,XX) ]`.
  - Pass `marketPrice` in `onPick(c)`.

- [x] **Step 3: Add CSS for game tabs, active state and market price callout in `frontend/src/styles.css`**

- Responsive horizontal scroll on mobile for game tabs.
- Highlighted gold/blue styling for the market price pill.

- [x] **Step 4: Verify frontend build compiles without errors**

Run: `npm run build -w frontend`
Expected: SUCCESS (`vite build` completes cleanly).

- [x] **Step 5: Commit**

```bash
git add frontend/src/components/CardPicker.tsx frontend/src/styles.css frontend/src/lib/api.ts
git commit -m "feat(ui): adicionar abas multi-tcg e badge de cotacao de mercado no CardPicker"
```

---

### Task 5: Dynamic Product Form & Marketplace Catalog Filters

**Files:**
- Modify: `frontend/src/pages/SellerDashboard.tsx`
- Modify: `frontend/src/pages/Admin.tsx`
- Modify: `frontend/src/pages/Products.tsx` (or `Catalog.tsx`)
- Modify: `frontend/src/pages/Home.tsx`
- Modify: `frontend/src/components/ProductCard.tsx` (or equivalent)

**Interfaces:**
- Consumes: `card.game`, `card.attribute`, `card.marketPrice` from `CardPicker`.
- Produces: Dynamic attribute dropdown, auto-applied price, and `game` filtering in store.

- [x] **Step 1: Update `SellerDashboard.tsx` and `Admin.tsx` product creation forms**

- When picking a card:
  - If card has `marketPrice`, provide 1-click button to fill `price` field with `card.marketPrice.avg`.
  - Auto-set `game` on product form state.
  - Dynamically render the attribute/color select based on `GAME_CARD_ATTRIBUTES[game]`.

- [x] **Step 2: Add Game filter pills in store catalog (`Products.tsx` / `Catalog.tsx`)**

- Filter bar at the top with `[ Todos os TCGs ] [ Pokémon ] [ One Piece ] [ Yu-Gi-Oh! ] [ Magic ] [ Lorcana ] [ Digimon ] [ Mais TCGs ▾ ]`.
- Update URL query `?game=...`.
- In product card component, display game badge if `game !== 'pokemon'`.

- [x] **Step 3: Run frontend build to verify compilation**

Run: `npm run build -w frontend`
Expected: SUCCESS

- [x] **Step 4: Commit**

```bash
git add frontend/src/pages/SellerDashboard.tsx frontend/src/pages/Admin.tsx frontend/src/pages/ frontend/src/components/
git commit -m "feat(marketplace): formulario de anuncio dinamico por jogo e filtros multi-tcg no catalogo"
```

---

### Task 6: Comprehensive Testing, Verification & Integration Check

**Files:**
- Test: `backend/tests/`
- Full build: `package.json`

- [x] **Step 1: Run all unit and integration tests**

Run: `npm test`
Expected: All tests pass.

- [x] **Step 2: Run complete monorepo build**

Run: `npm run build`
Expected: Both backend `tsc` and frontend `vite build` complete with 0 errors.

- [x] **Step 3: Verification check on sample queries**

Run a scratch script to query cards for One Piece, Yu-Gi-Oh, Magic, Lorcana, Digimon, Gundam and verify prices are populated.

- [x] **Step 4: Commit and finalize**

```bash
git commit --allow-empty -m "chore: validar e finalizar implementacao do marketplace multi-tcg"
```

