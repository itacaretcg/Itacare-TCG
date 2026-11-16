# Venda de Set — Preço por Carta Editável + Modo "Apenas Avulsas" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No editor de "Vender Set Completo", deixar o preço de cada carta editável (afetando soma do set e avulsas) e adicionar um modo "Apenas Avulsas" que publica as cartas marcadas como anúncios avulsos sem criar nenhum produto de set.

**Architecture:** Mudança cirúrgica concentrada em `frontend/src/components/SetFullPageEditor.tsx` (novo estado `cardPrices` e `publishMode`, um novo branch em `handleSubmit`, ajustes de UI condicionais). Dois arquivos chamadores (`SellerDashboard.tsx`, `Admin.tsx`) ganham um branch no callback `onSaved` pra lidar com o caso "nenhum set foi criado, só avulsas". Zero mudança de backend — reaproveita `api.bulkCreateProducts` que já existe e já é usado pelo excedente de hoje e pelo cadastro em lote manual.

**Tech Stack:** React 18 + TypeScript (frontend existente), sem framework de testes de componente (projeto não tem; verificação é `tsc`/build + checagem manual no navegador).

**Spec:** `docs/superpowers/specs/2026-11-16-set-singles-mode-design.md`

## Global Constraints

- Zero mudança de contrato/rota no backend.
- Não refatorar o padrão existente de sincronização manual de `price` (chamadas explícitas a `setPrice` dentro de cada handler) — só estender, não substituir por `useEffect` reativo.
- Preço por carta: `min="0"` no input (restrição nativa do HTML), sem regra de negócio adicional de mínimo/máximo.
- Toggle de modo só aparece criando um anúncio novo (`!initialProduct`); editando um set existente, modo fica travado em `'set'`.

## Review Focus

- Modo "Apenas Avulsas" com nenhuma carta marcada (ou todas com Qtd 0) — publicar deve bloquear com erro claro, não criar um `bulkCreateProducts([])` silencioso.
- Carta marcada sem `imageUrl` confirmada no modo Apenas Avulsas — deve ser pulada e contada em `skippedNoPhotoCount`, igual já acontece hoje pro excedente do modo Set.
- Editar o preço de uma carta para vazio/negativo no input — deve virar `0`, nunca `NaN` nem negativo contaminando a soma do set.
- Trocar de coleção (`handlePickSet`) depois de já ter customizado preços de cartas — o mapa `cardPrices` da coleção anterior precisa ser limpo, não vazar pra nova coleção.
- Editar um set já existente (`initialProduct` presente) continua se comportando exatamente como hoje — o toggle não aparece e o modo fica forçado em `'set'`, sem alterar o fluxo de edição atual.

---

## File Structure

- Modify: `frontend/src/components/SetFullPageEditor.tsx` — preço por carta editável (Task 1) e modo de publicação + submit de avulsas (Task 2).
- Modify: `frontend/src/pages/SellerDashboard.tsx` — branch no `onSaved` do `SetFullPageEditor` pra notificar publicação só-avulsas (Task 3).
- Modify: `frontend/src/pages/Admin.tsx` — mesmo branch, versão admin (Task 3).
- Modify: `frontend/src/styles.css` — uma classe nova pro input de preço na tabela e uma pro toggle de modo (Task 1 e Task 2).

---

### Task 1: Preço por carta editável

**Files:**
- Modify: `frontend/src/components/SetFullPageEditor.tsx:84-137` (estado + `calculateMarketPrice`/`totalMarketPrice`)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:163-236` (seed ao carregar cartas / trocar set)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:254-323` (`toggleCard`, `handleQuantityChange`)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:417-455` (preço do excedente em `handleSubmit`, modo Set)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:869-874` (célula "Ref. Mercado" da tabela)
- Modify: `frontend/src/styles.css` (nova classe `.set-table-price-input`, perto de `.set-table-qty-input` na linha ~5039)

**Interfaces:**
- Produces: `priceOf(c: CardHit): number` — preço efetivo de uma carta (editado ou cotação de mercado). Usado por Task 2 no branch de avulsas.
- Produces: `cardPrices: Record<string, number>` (estado) e `setCardPrices` — Task 2 só precisa resetar/ler via `priceOf`, não mexe direto no estado.
- Produces: `handleCardPriceChange(cardId: string, rawPrice: number): void`.
- Modifies: `calculateMarketPrice(unselectedSet: Set<string>, cardList?: CardHit[], priceMap?: Record<string, number>): number` — ganha um 3º parâmetro opcional `priceMap = cardPrices`; chamadas existentes que não passam o 3º argumento continuam corretas (usam o estado atual).

- [ ] **Step 1: Adicionar estado e helper `priceOf`**

Logo após a declaração de `cardQuantities` (linha ~85), adicionar:
```ts
const [cardPrices, setCardPrices] = useState<Record<string, number>>({});
```
Logo antes de `calculateMarketPrice` (linha ~106), adicionar:
```ts
const priceOf = (c: CardHit): number => cardPrices[c.id] ?? getCardReferencePrice(c);
```

- [ ] **Step 2: Dar um 3º parâmetro a `calculateMarketPrice` e usar `priceOf`**

Trocar a assinatura de `calculateMarketPrice` (linha ~106) pra aceitar o mapa de preços e somar com ele:
```ts
const calculateMarketPrice = (
  unselectedSet: Set<string>,
  cardList = cards,
  priceMap: Record<string, number> = cardPrices,
) => {
  let sum = 0;
  for (const c of cardList) {
    if (!unselectedSet.has(c.id)) sum += priceMap[c.id] ?? getCardReferencePrice(c);
  }
  return Math.round(sum * 100) / 100;
};
```
Adicionar `cardPrices` ao array de dependências do `useMemo` de `totalMarketPrice` (linha ~117-119).

- [ ] **Step 3: Semear `cardPrices` ao carregar cartas e ao trocar de set**

No `useEffect` de carregamento de cartas (linha ~174-212), junto da construção de `initialQtyMap`, construir também:
```ts
const initialPriceMap: Record<string, number> = {};
for (const c of fetched) initialPriceMap[c.id] = getCardReferencePrice(c);
```
e chamar `setCardPrices(initialPriceMap)` antes do `setCardQuantities(initialQtyMap)`.

Em `handlePickSet` (linha ~226-236), junto de `setCardQuantities({})`, adicionar `setCardPrices({})` (limpa antes do próximo load popular de novo — cobre o caso de troca de coleção do Review Focus).

- [ ] **Step 4: Usar `priceOf` em vez de `getCardReferencePrice` nos cálculos de ajuste de preço**

Em `toggleCard` (linha ~257) e `handleQuantityChange` (linha ~293), trocar:
```ts
const cardPrice = card ? getCardReferencePrice(card) : 0;
```
por:
```ts
const cardPrice = card ? priceOf(card) : 0;
```

- [ ] **Step 5: Usar `priceOf` no preço do excedente (modo Set)**

Em `handleSubmit`, no loop que monta `excessItems` (linha ~435), trocar `const cardRefPrice = getCardReferencePrice(c);` por `const cardRefPrice = priceOf(c);`.

- [ ] **Step 6: Tornar a célula "Ref. Mercado" editável e adicionar `handleCardPriceChange`**

Adicionar, perto de `handleQuantityChange`:
```ts
const handleCardPriceChange = (cardId: string, rawPrice: number) => {
  const sanitized = Math.max(0, Math.round((rawPrice || 0) * 100) / 100);
  const nextPrices = { ...cardPrices, [cardId]: sanitized };
  setCardPrices(nextPrices);
  if (!isPriceCustomized) {
    setPrice(calculateMarketPrice(unselectedCardIds, cards, nextPrices));
  }
};
```
Na tabela (linha ~872-874), trocar o `<strong className="set-table-price">{brl(refPrice)}</strong>` por um input numérico:
```tsx
<input
  type="number"
  step="0.01"
  min="0"
  className="set-table-price-input"
  value={priceOf(c)}
  onClick={(e) => e.stopPropagation()}
  onChange={(e) => handleCardPriceChange(c.id, parseFloat(e.target.value) || 0)}
  aria-label={`Preço de ${c.name}`}
/>
```
(a `<td>` que envolve já precisa de `onClick={(e) => e.stopPropagation()}` pra não disparar o `toggleCard` da `<tr>` — adicionar esse `onClick` na própria `<td>`, igual já existe nas outras células de input da mesma tabela). Remover a variável `refPrice` que ficava sem uso (ou trocar seu cálculo por `priceOf(c)` se ainda for referenciada em outro lugar da linha).

- [ ] **Step 7: CSS do novo input**

Em `frontend/src/styles.css`, perto de `.set-table-qty-input` (linha ~5039), adicionar:
```css
.set-table-price-input {
  width: 84px;
  height: 28px;
  padding: 2px 6px;
  text-align: right;
  border: 1px solid var(--border-soft, #cbd5e1);
  border-radius: 6px;
  font-weight: 600;
  font-size: 0.86rem;
  background: #ffffff;
  color: var(--blue-dark);
}
.set-table-price-input:focus {
  outline: none;
  border-color: var(--blue, #0b6fd6);
  box-shadow: 0 0 0 3px rgba(11, 111, 214, 0.15);
}
```

- [ ] **Step 8: Build de verificação**

Run: `cd frontend && npm run build`
Expected: build limpo, sem erro de tipo (o 3º parâmetro opcional de `calculateMarketPrice` não quebra chamadas existentes).

- [ ] **Step 9: Checagem manual**

Rodar `npm run start:dev` (ou o dev server já ativo), abrir "Vender Set Completo", escolher uma coleção, editar o preço de 2-3 cartas na tabela e confirmar que: (a) o valor digitado fica salvo no input ao trocar de carta/linha; (b) com o preço do set NÃO customizado, a soma em "✨ Cotação" e o campo de preço do set refletem a edição; (c) colocar Qtd 2 numa carta cujo preço foi editado e confirmar no próprio código (`excessItems`) que o preço usado seria o editado (ok revisar via leitura do payload enviado, não precisa publicar de fato); (d) apagar o valor do input de preço de uma carta (deixar vazio) e confirmar que não quebra pra `NaN` — a soma deve tratar como `0`; (e) clicar "Trocar Coleção" e escolher outra coleção, confirmar que os preços voltam todos pra cotação de mercado da nova coleção (não ficam com valor editado da coleção anterior).

- [ ] **Step 10: Commit**

```bash
git add frontend/src/components/SetFullPageEditor.tsx frontend/src/styles.css
git commit -m "feat(sets): preco por carta editavel no editor de set completo"
```

---

### Task 2: Modo de publicação "Apenas Avulsas"

**Files:**
- Modify: `frontend/src/components/SetFullPageEditor.tsx:17-22` (prop `onSaved`)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:72` (novo estado `publishMode`)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:368-472` (`handleSubmit` — branch avulsas)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:474-508` (header: badge e botão)
- Modify: `frontend/src/components/SetFullPageEditor.tsx:619-749` (sidebar: toggle novo + ocultar campos)
- Modify: `frontend/src/styles.css` (classe `.set-publish-mode-toggle`)

**Interfaces:**
- Consumes (de Task 1): `priceOf(c: CardHit): number`.
- Produces: `onSaved: (p: Product | null, extraSinglesCount?: number, skippedNoPhotoCount?: number) => void` — `p` agora pode ser `null` quando só avulsas foram publicadas (nenhum produto de set criado). Task 3 consome esse `null`.
- Produces: estado `publishMode: 'set' | 'singles'` (só relevante quando `!initialProduct`; com `initialProduct` fica sempre `'set'`).

- [ ] **Step 1: Estado do modo + derivado `mode`, travado em `'set'` ao editar**

Logo após `isChangingSet` (linha ~74):
```ts
const [publishMode, setPublishMode] = useState<'set' | 'singles'>('set');
```
Junto dos outros valores derivados no topo do componente (`totalCardsCount`/`includedCardsCount`/`isComplete`, linha ~101-103), adicionar:
```ts
const mode = initialProduct ? 'set' : publishMode;
```
Esse `mode` (não `publishMode` direto) é o que toda a task usa daqui pra frente — no corpo do componente ele fica acessível tanto no JSX (Steps 6-7) quanto dentro de `handleSubmit` por closure (Step 3), sem precisar recalcular em cada lugar. Isso cobre o Review Focus de edição sempre ficar em modo Set.

- [ ] **Step 2: Contagem de avulsas selecionadas (pro badge do header)**

Perto de `excessCardsInfo` (linha ~239), adicionar:
```ts
const singlesSelectedCount = useMemo(() => {
  let n = 0;
  for (const c of cards) {
    const isInc = !unselectedCardIds.has(c.id);
    const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
    if (isInc && qty > 0) n++;
  }
  return n;
}, [cards, unselectedCardIds, cardQuantities]);
```

- [ ] **Step 3: Branch de `handleSubmit` pro modo avulsas**

No topo de `handleSubmit` (linha ~368), usar o `mode` do Step 1 (via closure, não recalcular) e envolver as validações de `name`/`price` existentes (linhas ~370-377) num `if (mode === 'set') { ... }` (elas não se aplicam ao modo avulsas).

Depois de calcular `targetSetName` (linha ~383, mantém igual — usado nos dois modos), adicionar o branch novo ANTES do `payload`/fluxo atual de set:
```ts
if (mode === 'singles') {
  const singleItems: Omit<SellerProductInput, 'category'>[] = [];
  let skippedNoPhotoCount = 0;
  for (const c of cards) {
    const isInc = !unselectedCardIds.has(c.id);
    if (!isInc) continue;
    const qty = cardQuantities[c.id] ?? 1;
    if (qty <= 0) continue;
    if (!c.imageUrl) {
      skippedNoPhotoCount += qty;
      continue;
    }
    singleItems.push({
      name: c.name,
      description: `Carta avulsa da coleção ${targetSetName}.`,
      price: priceOf(c),
      type: 'colorless',
      condition,
      rarity: sanitizeRarity(c.rarity),
      setName: targetSetName,
      cardNumber: c.number,
      stock: qty,
      imageUrl: c.imageUrl,
      imageZoomUrl: c.imageLarge || c.imageUrl,
      catalogRef: `card:${c.id}`,
      game,
      cardLanguage: language,
      variant: 'normal',
    });
  }
  if (singleItems.length === 0) {
    setError('Selecione ao menos uma carta avulsa (com quantidade maior que 0 e foto confirmada) para publicar.');
    setSaving(false);
    return;
  }
  try {
    const result = await api.bulkCreateProducts(singleItems);
    onSaved(null, result.created.length, skippedNoPhotoCount);
    onClose();
  } catch (err) {
    setError((err as Error).message || 'Falha ao publicar as cartas avulsas');
  } finally {
    setSaving(false);
  }
  return;
}
```
(isso substitui o resto da função pro caso avulsas — o fluxo de set existente, linhas ~386 em diante, continua só pro `mode === 'set'`, sem mudança de lógica além da já feita na Task 1).

- [ ] **Step 4: Atualizar a assinatura de `onSaved` na prop**

Linha ~21: trocar `onSaved: (p: Product, extraSinglesCount?: number, skippedNoPhotoCount?: number) => void;` por `onSaved: (p: Product | null, extraSinglesCount?: number, skippedNoPhotoCount?: number) => void;`.

- [ ] **Step 5: Toggle de modo na sidebar**

Logo após o bloco "Coleção Oficial" (depois da linha ~617, antes do bloco "Título do Anúncio"), adicionar, só quando `!initialProduct`:
```tsx
{!initialProduct && (
  <div className="set-sidebar-block">
    <label className="set-sidebar-label">Modo de Publicação</label>
    <div className="set-publish-mode-toggle">
      <button type="button" className={`chip ${publishMode === 'set' ? 'on' : ''}`} onClick={() => setPublishMode('set')}>
        📦 Set
      </button>
      <button type="button" className={`chip ${publishMode === 'singles' ? 'on' : ''}`} onClick={() => setPublishMode('singles')}>
        🃏 Apenas Avulsas
      </button>
    </div>
    <small className="muted" style={{ display: 'block', marginTop: 4 }}>
      {publishMode === 'set'
        ? 'Cria o anúncio do set. Cartas com quantidade maior que 1 viram avulsas automaticamente.'
        : 'Não cria anúncio de set — cada carta marcada vira um anúncio avulso, com a quantidade escolhida como estoque.'}
    </small>
  </div>
)}
```

- [ ] **Step 6: Ocultar campos irrelevantes no modo avulsas**

Usar o `mode` derivado no Step 1 (já é um valor de nível de componente, acessível no JSX).
- Bloco "Título do Anúncio" (linha ~620-629): envolver em `{mode === 'set' && ( ... )}`.
- Bloco "Estoque (Sets)" dentro de `.set-sidebar-row-2` (linha ~677-691): envolver em `{mode === 'set' && ( ... )}`; quando oculto, adicionar `style={{ gridColumn: mode === 'set' ? undefined : '1 / -1' }}` no bloco "Condição Geral" vizinho (linha ~692) pra não sobrar coluna vazia.
- Bloco "Cartas Faltantes / Observações" (linha ~723-740): envolver em `{mode === 'set' && ( ... )}`.

- [ ] **Step 7: Badge do header e texto dos botões**

No `.set-header-pill` (linha ~493-498), trocar o conteúdo condicionalmente:
```tsx
{mode === 'singles' ? (
  <span className="pill ativo">{singlesSelectedCount} carta(s) avulsa(s) selecionada(s)</span>
) : (
  <>
    <span className={`pill ${isComplete ? 'ativo' : 'pendente'}`}>
      {isComplete ? '✓ 100% Completo' : `⚠️ ${includedCardsCount}/${totalCardsCount} cartas`}
    </span>
    <strong className="set-header-price">{brl(price || totalMarketPrice || 0)}</strong>
  </>
)}
```
Nos dois botões de publicar (linha ~499-506 e ~742-749), trocar o texto fixo por:
```tsx
{saving ? 'Publicando...' : mode === 'singles' ? '✓ Publicar Avulsas' : '✓ Publicar Anúncio'}
```
e
```tsx
{saving ? 'Salvando...' : mode === 'singles' ? '✓ Publicar Avulsas' : '✓ Salvar e Publicar Set'}
```

- [ ] **Step 8: CSS do toggle**

Em `frontend/src/styles.css`, perto de `.set-sidebar-row-2`:
```css
.set-publish-mode-toggle {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
```

- [ ] **Step 9: Build de verificação**

Run: `cd frontend && npm run build`
Expected: build limpo.

- [ ] **Step 10: Checagem manual (cobre o Review Focus desta task)**

Com o dev server rodando: (a) criar anúncio novo, trocar pro modo "Apenas Avulsas", desmarcar todas as cartas e tentar publicar → deve mostrar o erro "Selecione ao menos uma carta avulsa..." sem chamar a API; (b) marcar 2 cartas com Qtd ≥ 1 e publicar → deve chamar só `bulkCreateProducts`, sem nenhuma chamada a `createProduct`; (c) abrir a edição de um set já existente → confirmar que o toggle não aparece e o botão continua "Salvar e Publicar Set"; (d) no modo Apenas Avulsas, marcar uma carta cujo `imageUrl` esteja vazio (ou simular isso numa coleção com cartas sem foto) junto de uma carta com foto, publicar, e confirmar que só a carta com foto vira avulsa e a contagem de `skippedNoPhotoCount` retornada reflete a sem foto.

- [ ] **Step 11: Commit**

```bash
git add frontend/src/components/SetFullPageEditor.tsx frontend/src/styles.css
git commit -m "feat(sets): modo de publicacao apenas avulsas no editor de set completo"
```

---

### Task 3: Propagar o `onSaved(null, ...)` pros dois chamadores

**Files:**
- Modify: `frontend/src/pages/SellerDashboard.tsx:1271-1288`
- Modify: `frontend/src/pages/Admin.tsx:3380-3390`

**Interfaces:**
- Consumes (de Task 2): `onSaved: (p: Product | null, extraSinglesCount?: number, skippedNoPhotoCount?: number) => void` — `p === null` significa "só avulsas publicadas, nenhum set criado"; `extraSinglesCount` nesse caso é a contagem TOTAL de avulsas criadas (não "extra" sobre 1 unidade).

- [ ] **Step 1: `SellerDashboard.tsx` — branch pro caso `saved === null`**

No `onSaved` do `SetFullPageEditor` (linha ~1271-1288), antes de montar `extraMsg`/`skippedMsg` com `saved.name`, adicionar o branch:
```tsx
onSaved={(saved, extraCount, skippedNoPhotoCount) => {
  setSetFullPageEditorOpen(false);
  setEditingSetProduct(null);
  load();
  setActiveTab('anuncios');
  if (saved === null) {
    const skippedMsg = skippedNoPhotoCount && skippedNoPhotoCount > 0
      ? ` ${skippedNoPhotoCount} carta(s) não foram anunciadas por falta de foto confirmada no catálogo oficial.`
      : '';
    setNotice(`${extraCount ?? 0} carta(s) avulsa(s) publicada(s) com sucesso!${skippedMsg}`);
    return;
  }
  // ... resto do código existente (extraMsg/skippedMsg com saved.name) sem mudança
}}
```

- [ ] **Step 2: `Admin.tsx` — mesmo branch**

Mesma mudança no `onSaved` do `SetFullPageEditor` admin (linha ~3380-3390), usando `await reloadAll();` no lugar de `load()` (igual já faz o resto da função) antes do `setNotice`.

- [ ] **Step 3: Build de verificação**

Run: `cd frontend && npm run build`
Expected: build limpo (TypeScript aceita `Product | null` nos dois call sites sem narrowing quebrado).

- [ ] **Step 4: Checagem manual**

Repetir o cenário (b) do Step 10 da Task 2 em `SellerDashboard` e em `Admin` (criar anúncio novo, modo avulsas, publicar 2 cartas) e confirmar que a mensagem de sucesso aparece como "2 carta(s) avulsa(s) publicada(s) com sucesso!" e a lista de anúncios recarrega mostrando as 2 avulsas novas.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/SellerDashboard.tsx frontend/src/pages/Admin.tsx
git commit -m "feat(sets): trata publicacao so-avulsas nas telas de vendedor e admin"
```
