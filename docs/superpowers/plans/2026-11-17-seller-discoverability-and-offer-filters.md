# Vendedores Descobríveis + Filtros de Ofertas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tornar o vendedor avulso descobrível (link da loja) e dar à página de ofertas (mesma carta, vários vendedores) os filtros que ela não tem hoje, enriquecendo também a vitrine do vendedor (abas, edições, nota em 3 critérios).

**Architecture:** Mudança incremental em cima de páginas e rotas já existentes (`/loja/:id`, `/produtos/ofertas/:catalogRef`, `/api/products`) — sem framework novo, sem tabela nova (só campos novos em `Seller`/`Review` já existentes). Backend Node/Express/Mongoose; frontend React/TS sem framework de teste de componente (verificação é `tsc`/build + leitura cuidadosa, igual o resto do projeto).

**Tech Stack:** Node/Express/Mongoose (backend, com `tsx --test` pros testes), React/TypeScript/Vite (frontend).

**Spec:** `docs/superpowers/specs/2026-11-17-seller-discoverability-and-offer-filters-design.md`

## Global Constraints

- Zero mudança em pagamento/frete/checkout.
- Graduação de carta, leilões, "tipo de loja" (física/verificada) e tempo médio de envio ficam de fora por completo — nem campo de schema reservado (decisão explícita, ver spec Non-goals).
- Telefone do vendedor nunca fica público na vitrine.
- `recomputeSellerRating` deve continuar funcionando para avaliações antigas sem as 3 notas por critério (Mongo `$avg` ignora campo ausente — não precisa de migração).
- Reaproveitar padrões já existentes: dropdown `select-wrap` (`Catalog.tsx`/`SellerStorefront.tsx`), `andClauses` em `/api/products`, `StarPicker`/`StarDisplay` (`StarRating.tsx`), normalização de `setName` (`stripped = sn.replace(/^ME:\s*/i, '')`) já usada em `/api/products`.

## Review Focus

- Avaliação antiga (sem `shippingStars`/`packagingStars`/`accuracyStars`) não pode quebrar `recomputeSellerRating` nem a tela da vitrine — `detailedRatingCount` deve ficar 0 até a primeira avaliação nova chegar.
- Filtro `minRating` na página de ofertas não pode quebrar quando o vendedor ainda não tem avaliação nenhuma (`ratingAvg: 0` por padrão) — não pode aparecer como se tivesse "0 estrelas de 5 reais".
- Duas variações do mesmo nome de edição (`"30th Celebration"` vs `"ME: 30th Celebration"`) não podem virar 2 abas/linhas diferentes em "Edições" — é o bug já documentado no projeto.
- Carta com oferta só em japonês (`cardLanguage: 'jp'`) num jogo que não é Pokémon não deve disparar o aviso de torneio (o aviso é especificamente sobre regra de torneio oficial de Pokémon no Brasil).
- Filtro de categoria `$in` em `/api/products` não pode quebrar as chamadas existentes que mandam `category` como valor único (string), usadas em várias telas (`Catalog.tsx`, `SellerStorefront.tsx` antes desta mudança, `GlobalCatalogProducts.tsx`).

---

## File Structure

- Modify: `backend/src/models.ts` — `Seller` ganha `state`, `shippingRatingAvg`, `packagingRatingAvg`, `accuracyRatingAvg`, `detailedRatingCount`; `Review` ganha `shippingStars`, `packagingStars`, `accuracyStars`.
- Modify: `backend/src/reviews.ts` — `recomputeSellerRating` agrega os 3 novos campos.
- Modify: `backend/src/index.ts` — rota de ofertas ganha filtros (via `offersFilter.ts`); `sellerSchema` ganha `state`; `/api/products` aceita `category` em lista; nova rota de edições do vendedor (via `sellerEditions.ts`); `reviewInput`/rota de avaliação trocam `stars` único pelas 3 notas.
- Create: `backend/src/offersFilter.ts` — `buildOffersFilter`, função pura (ver nota da Task 2: não pode viver em `index.ts`, que roda `main()`/conecta no Mongo incondicionalmente ao ser importado).
- Create: `backend/src/sellerEditions.ts` — `groupEditionsByNormalizedSetName`, mesmo motivo.
- Modify: `frontend/src/lib/api.ts` — tipos (`Seller`, `SellerStorefront`, `Review`) e assinaturas (`productOffers`, `submitReview`, novo `sellerEditions`).
- Modify: `frontend/src/components/ProductCard.tsx` — nome do vendedor vira link.
- Modify: `frontend/src/pages/ProductOffers.tsx` — filtros + aviso de torneio.
- Modify: `frontend/src/pages/SellerSignup.tsx` — campo de estado.
- Modify: `frontend/src/pages/SellerStorefront.tsx` — abas, filtro de edição, estado no cabeçalho, nota em 3 critérios.
- Modify: `frontend/src/pages/OrderDetail.tsx` — formulário de avaliação com 3 `StarPicker`.

---

### Task 1: Link do vendedor nos cards de produto

**Files:**
- Modify: `frontend/src/components/ProductCard.tsx:165` (card de grade, dentro de `export default function ProductCard`)
- Modify: `frontend/src/components/ProductCard.tsx:188` (dentro de `export function ProductRow`)

**Interfaces:**
- Consumes: `product.sellerId: string` (já existe em `Product`, `frontend/src/lib/api.ts:168`) e `product.seller: string` (nome, já existe).

- [ ] **Step 1: Trocar o `<span>` do nome do vendedor por um `<Link>` no card de grade**

Em `ProductCard.tsx:165`, trocar:
```tsx
<span className="muted">{product.seller}</span>
```
por:
```tsx
<Link to={`/loja/${product.sellerId}`} className="muted seller-link" onClick={(e) => e.stopPropagation()}>{product.seller}</Link>
```
(`onClick` com `stopPropagation` porque esse `<p className="meta-line">` fica dentro do `<Link to={/produtos/:id}>` do card inteiro — sem isso, clicar no nome do vendedor também navegaria pra ficha do produto.)

- [ ] **Step 2: Mesma troca no `ProductRow`**

Em `ProductCard.tsx:188` (dentro de `ProductRow`, onde `product.seller` aparece como texto — ver o `<span className="muted">` equivalente nessa função), aplicar a mesma troca por `<Link to={`/loja/${product.sellerId}`} className="muted seller-link">`. `ProductRow` não está dentro de outro `<Link>` nesse ponto específico (confirmar lendo a função antes de editar) — se não estiver, não precisa do `stopPropagation`.

- [ ] **Step 3: CSS do link (herdar a cor "muted" em vez da cor padrão de link)**

Em `frontend/src/styles.css`, perto de onde `.muted` é definido, adicionar:
```css
.seller-link { text-decoration: none; }
.seller-link:hover { text-decoration: underline; }
```

- [ ] **Step 4: Build de verificação**

Run: `cd frontend && npm run build`
Expected: build limpo, sem erro de tipo.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/ProductCard.tsx frontend/src/styles.css
git commit -m "feat(storefront): nome do vendedor no card vira link pra loja"
```

---

### Task 2: Backend — filtros na rota de ofertas

**Files:**
- Modify: `backend/src/index.ts:412-470` (rota `GET /api/products/offers/:catalogRef`)
- Test: `backend/tests/offers.test.ts` (novo)

**Interfaces:**
- Produces: a rota passa a aceitar os query params `condition` (`Condition`), `cardLanguage` (`Language`), `variant` (`CardVariant`), `minStock` (número), `minRating` (número 0-5) — todos opcionais, sem nenhum mudando o formato da resposta (`{ reference, offers }`, igual hoje).
- Produces: `buildOffersFilter(q: Record<string, string | undefined>): Record<string, unknown>` — função pura exportada (sem tocar Mongo), monta o filtro `condition`/`cardLanguage`/`variant`/`minStock` a partir da query (não inclui `minRating`, que depende do `seller` populado e só dá pra aplicar depois da busca).

> **Nota (ruling registrado no ledger):** este projeto não tem nenhum teste que suba o Express nem conecte no Mongo — os 57 testes existentes são todos unitários contra função pura ou schema em memória. Em vez de testar a rota inteira contra o banco, a parte determinística (montagem do filtro) vira uma função pura testável do jeito que a suíte já testa; a parte que depende do banco de verdade (query + populate + o filtro de `minRating`) é verificada manualmente (instância isolada numa porta separada, só leitura, mesmo método já usado nesta sessão).

- [ ] **Step 1: Escrever o teste que falha**

```ts
// backend/tests/offersFilter.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOffersFilter } from '../src/index.js'; // exportar a função (ver Step 3)

test('buildOffersFilter monta filtro vazio sem query params', () => {
  assert.deepEqual(buildOffersFilter({}), {});
});

test('buildOffersFilter inclui condition/cardLanguage/variant quando presentes', () => {
  const filter = buildOffersFilter({ condition: 'NM', cardLanguage: 'en', variant: 'foil' });
  assert.deepEqual(filter, { condition: 'NM', cardLanguage: 'en', variant: 'foil' });
});

test('buildOffersFilter inclui stock com $gte quando minStock vem', () => {
  const filter = buildOffersFilter({ minStock: '3' });
  assert.deepEqual(filter, { stock: { $gte: 3 } });
});

test('buildOffersFilter ignora minStock invalido (nao numerico)', () => {
  assert.deepEqual(buildOffersFilter({ minStock: 'abc' }), {});
});
```

- [ ] **Step 2: Rodar o teste pra confirmar que falha**

Run: `cd backend && npm test -- offersFilter`
Expected: FAIL (`buildOffersFilter` ainda não existe/não está exportado)

- [ ] **Step 3: Implementar `buildOffersFilter` e usar na rota**

Em `backend/src/index.ts`, perto da rota `GET /api/products/offers/:catalogRef` (linha ~412), adicionar e **exportar** (pro teste da Step 1 poder importar):
```ts
export function buildOffersFilter(q: Record<string, string | undefined>): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (q.condition) filter.condition = String(q.condition);
  if (q.cardLanguage) filter.cardLanguage = String(q.cardLanguage);
  if (q.variant) filter.variant = String(q.variant);
  const minStock = q.minStock ? Number(q.minStock) : undefined;
  if (Number.isFinite(minStock)) filter.stock = { $gte: minStock };
  return filter;
}
```
Na rota, depois de montar o filtro base (`{ status: 'ativo', catalogRef: ref }`), espalhar o resultado de `buildOffersFilter(req.query as Record<string, string | undefined>)` nele, preservando o bloco especial do `30th Celebration` logo abaixo (que também precisa herdar esses mesmos filtros opcionais).

Pro `minRating`: como filtra por um campo do `Seller` populado (não do `Product`), fica fora de `buildOffersFilter` (que é só sobre `Product`) e é aplicado depois da busca. Mudar o `.populate('seller', 'name isOfficial')` dessa rota pra `.populate('seller', 'name isOfficial ratingAvg')`, e depois de buscar os `docs`, filtrar em memória antes de montar `offers`:
```ts
const minRating = req.query.minRating ? Number(req.query.minRating) : undefined;
if (Number.isFinite(minRating)) {
  docs = docs.filter((d: any) => (d.seller?.ratingAvg ?? 0) >= minRating!);
}
```
(ratingAvg default é 0 — um vendedor sem avaliação nenhuma fica de fora de qualquer `minRating > 0`, o que é o comportamento correto: sem dado real, não aparece como "atende o mínimo".)

- [ ] **Step 4: Rodar o teste pra confirmar que passa**

Run: `cd backend && npm test -- offersFilter`
Expected: PASS

- [ ] **Step 5: Rodar a suíte inteira (garantir que não quebrou nada em volta)**

Run: `cd backend && npm test`
Expected: todos os testes existentes continuam passando.

- [ ] **Step 6: Verificação manual contra o banco real (a parte que `buildOffersFilter` sozinho não cobre)**

Subir uma instância isolada do backend numa porta separada (ex. `PORT=3777 npm run start:dev -w backend`, sem mexer na instância que já estiver rodando), e com `curl` (só leitura, nenhuma escrita):
1. Achar um `catalogRef` real com 2+ ofertas ativas (`curl .../api/products?limit=50` e procurar um `catalogRef` repetido, ou usar um já conhecido de sessão anterior).
2. `GET /api/products/offers/<catalogRef>` sem filtro — confirmar que devolve todas as ofertas, igual hoje.
3. Mesma chamada com `?condition=NM` (ou outra condição presente nos dados) — confirmar que só as ofertas com essa condição voltam.
4. Mesma chamada com `?minRating=4` — confirmar que nenhum erro 500 acontece mesmo se algum vendedor tiver `ratingAvg: 0` (comportamento: esse vendedor simplesmente não aparece).
5. Encerrar a instância isolada ao final.

- [ ] **Step 7: Commit**

```bash
git add backend/src/index.ts backend/tests/offersFilter.test.ts
git commit -m "feat(offers): filtros de condicao, idioma, variante, estoque e nota minima"
```

---

### Task 3: Frontend — filtros e aviso de torneio na página de ofertas

**Files:**
- Modify: `frontend/src/lib/api.ts` (assinatura de `productOffers`)
- Modify: `frontend/src/pages/ProductOffers.tsx`

**Interfaces:**
- Consumes (da Task 2): os query params `condition`, `cardLanguage`, `variant`, `minStock`, `minRating` na rota `GET /api/products/offers/:catalogRef`.
- Consumes: `Condition`, `Language`, `CardVariant` (tipos já exportados em `api.ts:144-148`); `CONDITION_LABEL`, `LANGUAGE_LABEL`, `VARIANT_LABEL` (mapas já exportados em `api.ts`).

- [ ] **Step 1: Atender a assinatura de `api.productOffers`**

Em `frontend/src/lib/api.ts`, localizar `productOffers: (catalogRef: string) => ...` e mudar pra aceitar um segundo parâmetro opcional de filtros:
```ts
productOffers: (catalogRef: string, filters?: { condition?: string; cardLanguage?: string; variant?: string; minStock?: number; minRating?: number }) =>
  request<{ reference: ReferenceData | null; offers: Product[] }>(
    `/products/offers/${encodeURIComponent(catalogRef)}${filters ? `?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}` : ''}`,
  ),
```

- [ ] **Step 2: Estado de filtro e dropdowns em `ProductOffers.tsx`**

Adicionar 5 `useState` pros filtros (`condition`, `cardLanguage`, `variant`, `minStock`, `minRating`, todos string, default `''`), e um bloco de `<label className="select-wrap">` (mesmo estilo de `SellerStorefront.tsx`) acima de `<div className="rows">`, com 5 selects:
- Condição: options = `['', 'NM', 'LP', 'MP', 'HP', 'DMG']`, rótulo via `CONDITION_LABEL`.
- Idioma: options = `['', 'pt', 'en', 'jp']`, rótulo via `LANGUAGE_LABEL`.
- Variante: options = `['', 'normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol']`, rótulo via `VARIANT_LABEL`.
- Estoque mínimo: options fixas `[{ value: '', label: 'Qualquer quantidade' }, { value: '2', label: '2 ou mais' }, { value: '3', label: '3 ou mais' }, { value: '4', label: '4 ou mais' }]`.
- Nota mínima do vendedor: options fixas `[{ value: '', label: 'Qualquer nota' }, { value: '4', label: '4+ estrelas' }, { value: '4.5', label: '4,5+ estrelas' }]`.

Cada `onChange` chama `load()` de novo (a função `load()` já existe no arquivo) passando os filtros atuais pra `api.productOffers`.

- [ ] **Step 3: Passar os filtros pra `load()`**

Atualizar a chamada `api.productOffers(catalogRef)` dentro de `load()` pra `api.productOffers(catalogRef, { condition, cardLanguage, variant, minStock: minStock ? Number(minStock) : undefined, minRating: minRating ? Number(minRating) : undefined })`, e adicionar `condition, cardLanguage, variant, minStock, minRating` ao array de dependências do `useEffect` que chama `load()`.

- [ ] **Step 4: Aviso de idioma não-oficial pra torneio**

Antes do bloco `<div className="rows">`, adicionar:
```tsx
{effectiveRef?.game === 'pokemon' && offers.some((o) => o.cardLanguage === 'jp') && (
  <p className="tournament-warning">
    ⚠️ Esta carta tem oferta em japonês — cartas de Pokémon em japonês não podem ser usadas em torneios oficiais no Brasil.
  </p>
)}
```
(usa `offers` do estado, que já reflete os filtros ativos — some sozinho se o filtro de idioma excluir as ofertas em japonês.)

- [ ] **Step 5: CSS do aviso**

Em `frontend/src/styles.css`, adicionar:
```css
.tournament-warning { background: #fff8e1; border: 1px solid #ffd54f; border-radius: 8px; padding: 10px 14px; font-size: 0.85rem; color: #7a5c00; margin-bottom: 12px; }
```

- [ ] **Step 6: Build de verificação**

Run: `cd frontend && npm run build`
Expected: build limpo.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/pages/ProductOffers.tsx frontend/src/styles.css
git commit -m "feat(offers): filtros na pagina de ofertas e aviso de idioma pra torneio"
```

---

### Task 4: Estado (UF) do vendedor

**Files:**
- Modify: `backend/src/models.ts:27-57` (`sellerSchema`)
- Modify: `backend/src/index.ts:582-588` (`sellerSchema` zod) e as rotas que usam esse zod (POST/PATCH de `/api/sellers`, ver `backend/src/index.ts:594` e `:632`)
- Modify: `frontend/src/lib/api.ts` (`Seller` interface)
- Modify: `frontend/src/pages/SellerSignup.tsx`
- Modify: `frontend/src/pages/SellerStorefront.tsx:114-116` (cabeçalho, onde mostra `{store.city}`)

**Interfaces:**
- Produces: `Seller.state: string` (Mongoose: `{ type: String, default: '', trim: true, maxlength: 2 }`, mesmo padrão de `addressSchema.state` em `models.ts` — não é enum, só texto livre de até 2 caracteres, igual o endereço do comprador já faz).

- [ ] **Step 1: Campo no Mongoose**

Em `backend/src/models.ts`, dentro de `sellerSchema` (linha ~31, logo depois de `city`), adicionar:
```ts
state: { type: String, default: '', trim: true, maxlength: 2 },
```

- [ ] **Step 2: Campo no zod**

Em `backend/src/index.ts`, dentro do `sellerSchema` zod (linha ~582), adicionar:
```ts
state: z.string().trim().max(2).default(''),
```

- [ ] **Step 3: Campo no tipo do frontend**

Em `frontend/src/lib/api.ts`, na interface `Seller` (linha ~506, logo depois de `city: string;`), adicionar `state: string;`.

- [ ] **Step 4: Campo no formulário de cadastro de loja**

Em `frontend/src/pages/SellerSignup.tsx`, no `useState` do form (linha ~33), adicionar `state: ''` ao objeto inicial. Logo depois do campo "Cidade" (linha ~77), adicionar:
```tsx
<label>
  Estado (UF)
  <input required maxLength={2} style={{ textTransform: 'uppercase' }} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })} placeholder="BA" />
</label>
```

- [ ] **Step 5: Exibir no cabeçalho da vitrine**

Em `frontend/src/pages/SellerStorefront.tsx`, trocar a linha que mostra `{store.city} · vendedor desde ...` (linha ~115) pra incluir o estado quando presente:
```tsx
{store.city}{store.state ? ` - ${store.state}` : ''} · vendedor desde {new Date(store.createdAt).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
```

- [ ] **Step 6: Build e testes de verificação**

Run: `cd backend && npm run build && npm test`
Run: `cd frontend && npm run build`
Expected: ambos limpos.

- [ ] **Step 7: Commit**

```bash
git add backend/src/models.ts backend/src/index.ts frontend/src/lib/api.ts frontend/src/pages/SellerSignup.tsx frontend/src/pages/SellerStorefront.tsx
git commit -m "feat(seller): campo de estado (UF) na loja"
```

---

### Task 5: Abas e filtro de edição na vitrine do vendedor

**Files:**
- Modify: `backend/src/index.ts:292` (filtro `category` em `GET /api/products`)
- Modify: `backend/src/index.ts` (nova rota `GET /api/sellers/:id/editions`, importando de `sellerEditions.ts`)
- Create: `backend/src/sellerEditions.ts` (`groupEditionsByNormalizedSetName`)
- Modify: `frontend/src/lib/api.ts` (`api.products` aceitar `category` como array; novo `api.sellerEditions`)
- Modify: `frontend/src/pages/SellerStorefront.tsx`
- Test: `backend/tests/sellerEditions.test.ts` (novo)

**Interfaces:**
- Consumes (da Task 4): nada diretamente, mas edita o mesmo arquivo `SellerStorefront.tsx` que a Task 4 já tocou — ler o arquivo atual antes de editar, não assumir os números de linha da Task 4.
- Produces: `GET /api/sellers/:id/editions` devolve `{ setName: string; count: number }[]`, agrupado pela mesma normalização de `setName` que `/api/products` já usa (sem o prefixo `"ME: "`).
- Produces: `GET /api/products` aceita `category` repetido na query string (`?category=booster&category=box`) além do valor único que já aceita — Express já entrega isso como array em `req.query.category` quando vem repetido.
- Produces: `groupEditionsByNormalizedSetName(rows: { _id: string; count: number }[]): { setName: string; count: number }[]` — função pura exportada em `backend/src/sellerEditions.ts` (**não** em `index.ts`: `index.ts` roda `main()` incondicionalmente ao ser importado — conecta no Mongo de verdade e dá `process.exit(1)` se falhar — então importar qualquer coisa de lá num teste mata o processo de teste. Mesmo motivo já confirmado na Task 2 pro `buildOffersFilter`, que por isso também foi pra um arquivo próprio, `backend/src/offersFilter.ts` — mesmo padrão, nome de arquivo adaptado pra este caso).

> **Nota (mesmo ruling da Task 2 — ver ledger):** sem harness de teste de rota+banco neste projeto, a parte pura (normalização/agrupamento de `setName`, que é exatamente o que o Review Focus do "30th Celebration" cobre) vira função testável isolada; o `Product.aggregate` em si e a rota `category` em `$in` são verificados manualmente contra o banco real (Step 7).

- [ ] **Step 1: `category` como lista em `/api/products`**

Em `backend/src/index.ts:292` (`if (q.category) andClauses.push({ category: String(q.category) });`), trocar por:
```ts
if (q.category) {
  const cats = Array.isArray(q.category) ? q.category.map(String) : [String(q.category)];
  andClauses.push(cats.length > 1 ? { category: { $in: cats } } : { category: cats[0] });
}
```
(mantém o comportamento atual pra quem manda um valor só — só os 3 lugares que hoje montam a aba "Produtos" vão mandar vários.)

- [ ] **Step 2: Escrever o teste de `groupEditionsByNormalizedSetName`**

```ts
// backend/tests/sellerEditions.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupEditionsByNormalizedSetName } from '../src/sellerEditions.js';

test('groupEditionsByNormalizedSetName junta "ME: X" e "X" na mesma entrada', () => {
  const result = groupEditionsByNormalizedSetName([
    { _id: 'ME: 30th Celebration', count: 3 },
    { _id: '30th Celebration', count: 2 },
  ]);
  assert.deepEqual(result, [{ setName: '30th Celebration', count: 5 }]);
});

test('groupEditionsByNormalizedSetName mantem edicoes distintas separadas', () => {
  const result = groupEditionsByNormalizedSetName([
    { _id: 'Scarlet & Violet', count: 4 },
    { _id: 'Paldean Fates', count: 1 },
  ]);
  assert.deepEqual(result.map((r) => r.setName).sort(), ['Paldean Fates', 'Scarlet & Violet']);
});
```

- [ ] **Step 3: Rodar o teste pra confirmar que falha**

Run: `cd backend && npm test -- sellerEditions`
Expected: FAIL (`groupEditionsByNormalizedSetName` ainda não existe/não está exportada)

- [ ] **Step 4: Implementar `groupEditionsByNormalizedSetName` e a rota de edições**

Criar `backend/src/sellerEditions.ts`:
```ts
export function groupEditionsByNormalizedSetName(rows: { _id: string; count: number }[]): { setName: string; count: number }[] {
  const bySetName = new Map<string, number>();
  for (const r of rows) {
    const normalized = r._id.replace(/^ME:\s*/i, '').trim();
    bySetName.set(normalized, (bySetName.get(normalized) ?? 0) + r.count);
  }
  return Array.from(bySetName.entries())
    .map(([setName, count]) => ({ setName, count }))
    .sort((a, b) => a.setName.localeCompare(b.setName, 'pt-BR'));
}
```
Em `backend/src/index.ts`, importar `groupEditionsByNormalizedSetName` de `./sellerEditions.js`. Perto das outras rotas de `/api/sellers/:id` (ver onde `/api/sellers/:id/reviews` ou equivalente já existe, pra manter o agrupamento), adicionar:
```ts
app.get(
  '/api/sellers/:id/editions',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.json([]);
    const rows = await Product.aggregate<{ _id: string; count: number }>([
      { $match: { status: 'ativo', seller: new mongoose.Types.ObjectId(id), setName: { $ne: '' } } },
      { $group: { _id: '$setName', count: { $sum: 1 } } },
    ]);
    res.json(groupEditionsByNormalizedSetName(rows));
  }),
);
```

- [ ] **Step 5: Rodar o teste pra confirmar que passa, depois a suíte inteira**

Run: `cd backend && npm test -- sellerEditions`
Expected: PASS
Run: `cd backend && npm test`
Expected: todos passando.

- [ ] **Step 6: `api.products` aceitar `category` em lista, e novo `api.sellerEditions`**

Em `frontend/src/lib/api.ts`: achar a assinatura de `products: (params: ...)` e mudar o tipo do campo `category` de `string` pra `string | string[]` (o helper `qs`/montagem de query string desse arquivo precisa aceitar array — se o helper atual (`qs`, linha ~1024) não suportar array, ajustar pra, quando o valor for array, adicionar uma entrada por item com a mesma chave, ex. `usp.append(k, v)` em vez de `usp.set(k, v)` quando `Array.isArray`). Adicionar:
```ts
sellerEditions: (sellerId: string) => request<{ setName: string; count: number }[]>(`/sellers/${sellerId}/editions`),
```

- [ ] **Step 7: Abas e filtro de edição em `SellerStorefront.tsx`**

Ler o arquivo atual primeiro (a Task 4 já editou o cabeçalho). Trocar o controle de categoria: hoje a tela usa só os filtros `condition`/`rarity`/`sort` (sem categoria nenhuma, mostra tudo junto) — adicionar um novo estado derivado da URL (`tab`, via `params.get('tab') ?? 'avulsas'`) com 3 valores: `'avulsas'`, `'produtos'`, `'edicoes'`. Renderizar 3 botões de aba acima dos filtros existentes (mesmo estilo dos outros chips/abas do projeto, ex. `chip`/`chip.on`, ver `SET_GAMES` em `SetFullPageEditor.tsx` pro padrão visual). `setFilter({ tab: ... })` (reaproveitar a função `setFilter` que já existe) limpa a página ao trocar de aba.

- Aba "Avulsas": chama `api.products({ sellerId: id, category: 'single', condition, rarity, sort, page, limit: 24 })` (como já faz hoje, só fixando `category: 'single'`).
- Aba "Produtos": mesma chamada, `category: ['deck', 'set', 'booster', 'box', 'acessorio']` (consome o `$in` da Step 1/6).
- Aba "Edições": chama `api.sellerEditions(id)` (não usa a query paginada de produtos) e renderiza uma lista de botões, um por `{ setName, count }`; clicar num botão muda pra aba "Avulsas" com `setFilter({ tab: 'avulsas', setName })` (o filtro `setName` já existe na query de `/api/products`, que já normaliza o prefixo "ME: " do lado do servidor).

- [ ] **Step 8: Build e testes de verificação**

Run: `cd backend && npm run build && npm test`
Run: `cd frontend && npm run build`
Expected: ambos limpos.

- [ ] **Step 9: Verificação manual contra o banco real**

Subir uma instância isolada numa porta separada (mesmo método da Task 2 Step 6, só leitura):
1. `GET /api/sellers/<id>/editions` pra um vendedor com produtos reais — confirmar que a lista bate com os `setName` desse vendedor (sem duplicar nenhum por causa do prefixo "ME: ", se esse vendedor tiver algum).
2. `GET /api/products?sellerId=<id>&category=deck&category=set` (ou via querystring `?category=deck&category=box`) — confirmar que devolve produtos de QUALQUER uma das categorias pedidas, não só a primeira.
3. Encerrar a instância isolada ao final.

- [ ] **Step 10: Commit**

```bash
git add backend/src/index.ts backend/tests/sellerEditions.test.ts frontend/src/lib/api.ts frontend/src/pages/SellerStorefront.tsx
git commit -m "feat(seller): abas avulsas/produtos/edicoes na vitrine do vendedor"
```

---

### Task 6: Nota do vendedor em 3 critérios

**Files:**
- Modify: `backend/src/models.ts` (`sellerSchema`, `reviewSchema`)
- Modify: `backend/src/reviews.ts` (`recomputeSellerRating`)
- Modify: `backend/src/index.ts:1664-1704` (`reviewInput` zod e a rota `POST /api/orders/:id/reviews`)
- Modify: `frontend/src/lib/api.ts` (`Seller`, `Review` interfaces; `submitReview`)
- Modify: `frontend/src/pages/OrderDetail.tsx:55-96` (formulário de avaliação)
- Modify: `frontend/src/pages/SellerStorefront.tsx` (exibição da nota)
- Test: `backend/tests/reviews.test.ts` (novo, ou adicionar a um já existente que cubra `recomputeSellerRating` se houver)

**Interfaces:**
- Produces: `Review.shippingStars`, `Review.packagingStars`, `Review.accuracyStars` (cada um `Number, required, min:1, max:5`). `Review.stars` continua existindo, mas passa a ser calculado no servidor como a média dos 3 (não vem mais do corpo da requisição).
- Produces: `Seller.shippingRatingAvg`, `Seller.packagingRatingAvg`, `Seller.accuracyRatingAvg` (`Number, default: 0, min: 0, max: 5`), `Seller.detailedRatingCount` (`Number, default: 0, min: 0`).
- Produces: `computeOverallStars(shipping: number, packaging: number, accuracy: number): number` — função pura exportada, calcula a nota geral a partir das 3 (sem tocar Mongo).

> **Nota (mesmo ruling da Task 2/5 — ver ledger):** `recomputeSellerRating` em si (aggregate + `Seller.updateOne`) é inerentemente ligado ao banco — sem harness de teste de banco neste projeto, essa parte é verificada manualmente (Step 6), não por teste automatizado. A única conta que é pura (média das 3 notas virando a nota geral) vira função testável isolada.

- [ ] **Step 1: Campos novos no Mongoose**

Em `backend/src/models.ts`, no `reviewSchema` (linha ~322, antes de `comment`), adicionar:
```ts
shippingStars: { type: Number, required: true, min: 1, max: 5 },
packagingStars: { type: Number, required: true, min: 1, max: 5 },
accuracyStars: { type: Number, required: true, min: 1, max: 5 },
```
No `sellerSchema` (depois de `ratingCount`), adicionar:
```ts
shippingRatingAvg: { type: Number, default: 0, min: 0, max: 5 },
packagingRatingAvg: { type: Number, default: 0, min: 0, max: 5 },
accuracyRatingAvg: { type: Number, default: 0, min: 0, max: 5 },
detailedRatingCount: { type: Number, default: 0, min: 0 },
```

- [ ] **Step 2: Escrever o teste de `computeOverallStars`**

```ts
// backend/tests/reviews.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeOverallStars } from '../src/reviews.js';

test('computeOverallStars calcula a media das 3 notas, arredondada a 1 casa', () => {
  assert.equal(computeOverallStars(4, 5, 3), 4);
  assert.equal(computeOverallStars(5, 5, 5), 5);
  assert.equal(computeOverallStars(5, 4, 4), 4.3);
});
```

- [ ] **Step 3: Rodar o teste pra confirmar que falha**

Run: `cd backend && npm test -- reviews`
Expected: FAIL (`computeOverallStars` ainda não existe)

- [ ] **Step 4: Implementar `computeOverallStars` e atualizar `recomputeSellerRating`**

Em `backend/src/reviews.ts`, adicionar e **exportar**:
```ts
export function computeOverallStars(shipping: number, packaging: number, accuracy: number): number {
  return Math.round(((shipping + packaging + accuracy) / 3) * 10) / 10;
}
```
Trocar o `$group` do aggregate de `recomputeSellerRating` pra incluir os 3 novos `$avg` e um contador de quantos documentos têm `shippingStars` (usar `$sum` com `$cond` checando existência do campo, já que `$avg` sozinho não diz quantos entraram) — esta parte continua sem teste automatizado (ver nota acima), verificada manualmente na Step 6:
```ts
const [agg] = await Review.aggregate<{
  _id: null; avg: number; count: number;
  shippingAvg: number | null; packagingAvg: number | null; accuracyAvg: number | null;
  detailedCount: number;
}>([
  { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
  {
    $group: {
      _id: null,
      avg: { $avg: '$stars' },
      count: { $sum: 1 },
      shippingAvg: { $avg: '$shippingStars' },
      packagingAvg: { $avg: '$packagingStars' },
      accuracyAvg: { $avg: '$accuracyStars' },
      detailedCount: { $sum: { $cond: [{ $ifNull: ['$shippingStars', false] }, 1, 0] } },
    },
  },
]);
await Seller.updateOne(
  { _id: sellerId },
  {
    ratingAvg: agg ? Math.round(agg.avg * 10) / 10 : 0,
    ratingCount: agg?.count ?? 0,
    shippingRatingAvg: agg?.shippingAvg ? Math.round(agg.shippingAvg * 10) / 10 : 0,
    packagingRatingAvg: agg?.packagingAvg ? Math.round(agg.packagingAvg * 10) / 10 : 0,
    accuracyRatingAvg: agg?.accuracyAvg ? Math.round(agg.accuracyAvg * 10) / 10 : 0,
    detailedRatingCount: agg?.detailedCount ?? 0,
  },
);
```

- [ ] **Step 5: Rodar o teste pra confirmar que passa**

Run: `cd backend && npm test -- reviews`
Expected: PASS

- [ ] **Step 6: Atualizar `reviewInput` e a rota de criação de avaliação**

Em `backend/src/index.ts:1664` (`reviewInput`), trocar `stars: z.number().int().min(1).max(5)` pelas 3 notas:
```ts
const reviewInput = z.object({
  seller: z.string().refine((v) => mongoose.isValidObjectId(v)),
  shippingStars: z.number().int().min(1).max(5),
  packagingStars: z.number().int().min(1).max(5),
  accuracyStars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
});
```
Na rota `POST /api/orders/:id/reviews` (linha ~1689, dentro do `Review.create`), calcular `stars` a partir das 3 notas em vez de ler `parsed.data.stars` (que não existe mais):
```ts
const stars = Math.round(((parsed.data.shippingStars + parsed.data.packagingStars + parsed.data.accuracyStars) / 3) * 10) / 10;
const review = await Review.create({
  seller: parsed.data.seller,
  order: order._id,
  buyer: req.currentUser!._id,
  buyerName: req.currentUser!.name,
  stars,
  shippingStars: parsed.data.shippingStars,
  packagingStars: parsed.data.packagingStars,
  accuracyStars: parsed.data.accuracyStars,
  comment: parsed.data.comment,
});
```

- [ ] **Step 7: Rodar a suíte inteira**

Run: `cd backend && npm test`
Expected: todos passando (incluindo o teste de reviews da Step 5 e qualquer teste existente que crie `Review` em outro lugar — se algum teste existente criar uma `Review` de teste sem as 3 notas novas e isso quebrar validação em algum fluxo que não seja a rota de criação direta, ajustar esse teste pra incluir as 3 notas).

- [ ] **Step 8: Tipos do frontend**

Em `frontend/src/lib/api.ts`: na interface `Seller`, adicionar `shippingRatingAvg: number; packagingRatingAvg: number; accuracyRatingAvg: number; detailedRatingCount: number;`. Na interface `Review`, trocar `stars: number;` por manter `stars: number;` e adicionar `shippingStars: number; packagingStars: number; accuracyStars: number;`. Em `submitReview`, trocar a assinatura:
```ts
submitReview: (orderId: string, data: { seller: string; shippingStars: number; packagingStars: number; accuracyStars: number; comment?: string }) =>
  request<Review>(`/orders/${orderId}/reviews`, { method: 'POST', body: JSON.stringify(data) }),
```

- [ ] **Step 9: Formulário de avaliação em `OrderDetail.tsx`**

Trocar o único `useState(0)` de `stars` (linha ~55) por 3: `shippingStars`, `packagingStars`, `accuracyStars`. Trocar o único `<StarPicker value={stars} onChange={setStars} />` (linha ~83) por 3, cada um com rótulo:
```tsx
<label className="review-criterion">Eficiência no envio<StarPicker value={shippingStars} onChange={setShippingStars} /></label>
<label className="review-criterion">Embalagem<StarPicker value={packagingStars} onChange={setPackagingStars} /></label>
<label className="review-criterion">Exatidão do envio<StarPicker value={accuracyStars} onChange={setAccuracyStars} /></label>
```
Na validação do `submit` (linha ~69, `if (stars === 0) ...`), trocar por checar as 3: `if (!shippingStars || !packagingStars || !accuracyStars) return setError('Dê uma nota pros 3 critérios.');`. Atualizar a chamada `api.submitReview` pra mandar as 3 notas em vez de `stars`.

- [ ] **Step 10: Exibição em `SellerStorefront.tsx`**

Logo abaixo do bloco de `<StarDisplay value={store.ratingAvg} />` já existente (linha ~119), adicionar, só quando `store.detailedRatingCount > 0`:
```tsx
<div className="rating-breakdown">
  <div><StarDisplay value={store.shippingRatingAvg} size={14} /> Eficiência no envio</div>
  <div><StarDisplay value={store.packagingRatingAvg} size={14} /> Embalagem</div>
  <div><StarDisplay value={store.accuracyRatingAvg} size={14} /> Exatidão do envio</div>
</div>
```

- [ ] **Step 11: CSS**

Em `frontend/src/styles.css`, adicionar:
```css
.review-criterion { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; }
.rating-breakdown { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; font-size: 0.82rem; color: var(--muted); }
```

- [ ] **Step 12: Build e testes de verificação**

Run: `cd backend && npm run build && npm test`
Run: `cd frontend && npm run build`
Expected: ambos limpos.

- [ ] **Step 13: Verificação manual contra o banco real (o `recomputeSellerRating` em si)**

Subir uma instância isolada numa porta separada (mesmo método das Tasks 2/5, só leitura — **não** enviar uma avaliação de verdade contra um pedido real; se quiser confirmar o cálculo ponta a ponta, usar um pedido de teste já existente e marcado como tal, nunca um pedido/conta real):
1. Conferir num vendedor que já tenha pelo menos 1 avaliação antiga (sem as 3 notas, de antes desta mudança) que `GET /api/sellers/:id` (ou a rota que a vitrine usa) continua devolvendo `ratingAvg`/`ratingCount` sem erro, e `detailedRatingCount: 0`.
2. Encerrar a instância isolada ao final.

- [ ] **Step 14: Commit**

```bash
git add backend/src/models.ts backend/src/reviews.ts backend/src/index.ts backend/tests/reviews.test.ts frontend/src/lib/api.ts frontend/src/pages/OrderDetail.tsx frontend/src/pages/SellerStorefront.tsx frontend/src/styles.css
git commit -m "feat(seller): avaliacao em 3 criterios (envio, embalagem, exatidao)"
```
