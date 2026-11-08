# Venda de Set Completo de Pokémon Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable sellers to list and sell a complete Pokémon card set (e.g. 30th Anniversary, 151, Crown Zenith) in a single action, automatically calculating the aggregated market value of the set in BRL via MYP Cards edições API, and displaying the complete collection to buyers.

**Architecture:** Extend backend data schemas and models to support `category: 'set'`, implement cached set catalog & pricing estimation endpoints using MYP Cards API (`/pokemon/edicoes` and `/pokemon/edicoes/{id}/precos`), and build frontend UI components (`SetPicker`, updated product forms in `SellerDashboard` and `Admin`, catalog filters in `Catalog`, and card viewer in `ProductDetail`).

**Tech Stack:** TypeScript (ESM), Node.js / Express, MongoDB / Mongoose, React 18, Vite.

**Spec:** `docs/superpowers/specs/2026-11-08-sell-complete-set-design.md`

## Global Constraints

- Backwards compatibility: Existing products, orders, and commission logic must remain intact.
- Safe escrow: Products in category `set` must be included in `FEE_CATEGORIES` for Mercado Pago protection.
- MYP Cards rate limiting: Cache sets and edition pricing in memory to strictly honor the 50 req/min limit.
- External API resilience: Endpoints must handle MYP 404/429 gracefully with `AbortSignal.timeout(4000)` and return clean fallbacks.
- Strictly Brazilian Portuguese (PT-BR) copy for all user-facing strings.

## Review Focus

1. **Category validation in product schema:** Adding `category: 'set'` succeeds in validation for `Product.create`.
2. **Set market price lookup:** `GET /api/cards/sets/:setId/estimate` returns `{ setValue, currency: 'BRL', totalCards }` for a valid edition, or 404/null without 500 crashes.
3. **Set search query:** `GET /api/cards/sets?q=30` filters sets by Portuguese/English name and edition code.
4. **Seller modal selection:** Selecting a set fills the product name, set name, total cards, and presents the suggested price pill.
5. **Product Detail display:** If product has `category === 'set'`, an interactive drawer renders all included cards via `api.cardsBySet`.

---

### Task 1: Domain Modeling & Data Schema (Backend & Frontend Types)

**Files:**
- Modify: `backend/src/data.ts`
- Modify: `backend/src/commission.ts`
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/lib/api.ts`
- Test: `backend/tests/setCategory.test.ts`

**Interfaces:**
- Updates `CATEGORIES` to `['booster', 'single', 'box', 'acessorio', 'deck', 'set']`.
- Updates `FEE_CATEGORIES` to include `'set'`.
- Updates frontend `Category` and `ProductKind` definitions.

- [ ] **Step 1: Write failing test for `set` category and commission**

Create `backend/tests/setCategory.test.ts`:
```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, type Category } from '../src/data.js';
import { FEE_CATEGORIES, isFeeCategory } from '../src/commission.js';

test('Set category definition and commission fee rules', () => {
  assert.ok(CATEGORIES.includes('set' as Category), 'CATEGORIES must include "set"');
  assert.ok(FEE_CATEGORIES.includes('set' as Category), 'FEE_CATEGORIES must include "set"');
  assert.equal(isFeeCategory('set' as Category), true);
  assert.equal(isFeeCategory('single'), false);
});
```

- [ ] **Step 2: Run test to make sure it fails**

Run: `npm test -w backend`
Confirm `setCategory.test.ts` fails because `'set'` is not in `CATEGORIES` / `FEE_CATEGORIES`.

- [ ] **Step 3: Update `backend/src/data.ts` and `backend/src/commission.ts`**

Update `CATEGORIES` in `backend/src/data.ts`:
```ts
export const CATEGORIES = ['booster', 'single', 'box', 'acessorio', 'deck', 'set'] as const;
```

Update `FEE_CATEGORIES` in `backend/src/commission.ts`:
```ts
export const FEE_CATEGORIES: Category[] = ['booster', 'box', 'acessorio', 'deck', 'set'];
```

- [ ] **Step 4: Update frontend types in `frontend/src/types.ts` and `frontend/src/lib/api.ts`**

In `frontend/src/lib/api.ts` and `frontend/src/types.ts`:
```ts
export type Category = 'booster' | 'single' | 'box' | 'acessorio' | 'deck' | 'set';
```

- [ ] **Step 5: Run tests and verify they pass**

Run: `npm test -w backend`
Confirm `setCategory.test.ts` and all 47 tests pass.

- [ ] **Step 6: Commit changes**

```bash
git add backend/src/data.ts backend/src/commission.ts frontend/src/types.ts frontend/src/lib/api.ts backend/tests/setCategory.test.ts
git commit -m "feat(domain): add 'set' category to categories and fee categories"
```

---

### Task 2: Backend Set Catalog & Valuation Endpoints

**Files:**
- Create: `backend/src/setCatalog.ts`
- Modify: `backend/src/index.ts`
- Test: `backend/tests/setCatalog.test.ts`

**Interfaces:**
- `fetchPokemonEditions(): Promise<PokemonEdition[]>` (with 1-hour in-memory cache).
- `getEditionMarketPrice(editionId: number): Promise<EditionPriceEstimate | null>`.
- `GET /api/cards/sets` (queries available sets with optional `?q=`).
- `GET /api/cards/sets/:editionId/estimate` (returns aggregated `setValue` in BRL).

- [ ] **Step 1: Write test for set catalog and pricing estimation functions**

Create `backend/tests/setCatalog.test.ts`:
```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { searchSets, getSetMarketEstimate } from '../src/setCatalog.js';

test('searchSets filters editions by query or returns recent sets', async () => {
  const all = await searchSets('');
  assert.ok(Array.isArray(all));
  assert.ok(all.length > 0, 'Should return editions from MYP');
  
  const filtered = await searchSets('Celebration');
  assert.ok(filtered.length > 0);
  assert.ok(filtered.some((s) => s.name.toLowerCase().includes('celebration')));
});

test('getSetMarketEstimate returns estimated set value', async () => {
  // Edition 2560 = ME: 30th Celebration
  const estimate = await getSetMarketEstimate(2560);
  if (estimate) {
    assert.equal(estimate.currency, 'BRL');
    assert.ok(estimate.setValue > 0);
  }
});
```

- [ ] **Step 2: Implement `backend/src/setCatalog.ts`**

Implement `backend/src/setCatalog.ts` with in-memory caching and MYP API calls:
```ts
import { mypApiGet } from './mypCards.js';

export type PokemonEdition = {
  id: string;
  name: string;
  namePt: string | null;
  nameEn: string | null;
  code: string;
  totalCards: number | null;
  releaseDate?: string | null;
  editionId: number;
  setRef: string;
};

export type EditionPriceEstimate = {
  editionId: number;
  editionCode: string;
  name: string;
  currency: string;
  week: string;
  totalCards: number;
  setValue: number;
  changeWeekPct?: number;
};
```

- [ ] **Step 3: Register routes in `backend/src/index.ts`**

Register:
- `GET /api/cards/sets`
- `GET /api/cards/sets/:editionId/estimate`

- [ ] **Step 4: Run tests and verify they pass**

Run: `npm test -w backend`

- [ ] **Step 5: Commit changes**

```bash
git add backend/src/setCatalog.ts backend/src/index.ts backend/tests/setCatalog.test.ts
git commit -m "feat(api): add set catalog search and edition pricing estimate endpoints"
```

---

### Task 3: Frontend SetPicker & Seller Modal Integration

**Files:**
- Create: `frontend/src/components/SetPicker.tsx`
- Modify: `frontend/src/pages/SellerDashboard.tsx`
- Modify: `frontend/src/pages/Admin.tsx`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/styles.css`

**Interfaces:**
- `api.searchSets(q?: string): Promise<{ items: SetSummary[] }>`
- `api.getSetEstimate(editionId: number): Promise<EditionPriceEstimate>`
- `SetPicker` allows searching sets by name/code, shows card count and release date, and selects one.
- In `SellerDashboard.tsx` and `Admin.tsx`:
  - `ProductKind` includes `'set'`.
  - Selecting `'set'` switches to `SetPicker`.
  - When selected, fetches estimate and shows suggested price pill: `✨ Cotação aproximada do Set: R$ X,XX [Aplicar]`.

- [ ] **Step 1: Add API client methods in `frontend/src/lib/api.ts`**
- [ ] **Step 2: Create `frontend/src/components/SetPicker.tsx`**
- [ ] **Step 3: Update `SellerDashboard.tsx` and `Admin.tsx` product kinds and modal**
- [ ] **Step 4: Add styling in `frontend/src/styles.css`**
- [ ] **Step 5: Verify frontend build passes (`npm run build -w frontend`)**
- [ ] **Step 6: Commit changes**

```bash
git add frontend/src/components/SetPicker.tsx frontend/src/pages/SellerDashboard.tsx frontend/src/pages/Admin.tsx frontend/src/lib/api.ts frontend/src/styles.css
git commit -m "feat(seller): add SetPicker and complete set listing flow with market price suggestion"
```

---

### Task 4: Storefront & Product Display Integration

**Files:**
- Modify: `frontend/src/pages/Catalog.tsx`
- Modify: `frontend/src/components/ProductCard.tsx`
- Modify: `frontend/src/pages/ProductDetail.tsx`
- Modify: `frontend/src/styles.css`

**Interfaces:**
- `Catalog.tsx`: Add `'set'` to category filter tabs ("Sets / Coleções").
- `ProductCard.tsx`: Render badge `Set Completo` when `product.category === 'set'`.
- `ProductDetail.tsx`: For products with `category === 'set'`, display set card count badge and a collapsible section **"Cartas desta Coleção"** listing the cards.

- [ ] **Step 1: Add Set filter to `Catalog.tsx`**
- [ ] **Step 2: Add Set Completo badge to `ProductCard.tsx`**
- [ ] **Step 3: Add interactive set cards drawer to `ProductDetail.tsx`**
- [ ] **Step 4: Verify frontend build passes (`npm run build -w frontend`)**
- [ ] **Step 5: Run end-to-end regression tests on backend and frontend**
- [ ] **Step 6: Commit changes**

```bash
git add frontend/src/pages/Catalog.tsx frontend/src/components/ProductCard.tsx frontend/src/pages/ProductDetail.tsx frontend/src/styles.css
git commit -m "feat(catalog): add set filter, badge and set cards viewer in product details"
```

---

### Task 5: Verification, Sync Memory & Changelog

**Files:**
- Modify: `memory/`

- [ ] **Step 1: Run full test suite and build verification**
  - `npm test -w backend`
  - `npm run build -w frontend`
- [ ] **Step 2: Check `git diff` against strict scope rules**
- [ ] **Step 3: Push changes to `origin/main`**
- [ ] **Step 4: Register automatic Changelog in MongoDB**
  - `npm run changelog -w backend -- "Venda de Sets e Coleções Completas" "Agora vendedores podem anunciar sets e coleções completas em um clique com cálculo automático do valor de mercado pelo MYP Cards."`
- [ ] **Step 5: Sync memory with PowerShell script**
  - `powershell -ExecutionPolicy Bypass -File D:\Repos\claude-memory\scripts\sync-memory.ps1 -CommitMessage "feat(set-sales): complete set sales architecture and implementation plan"`

