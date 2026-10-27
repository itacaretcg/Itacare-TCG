# Busca global + "Adicionar à minha loja" — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar a lacuna onde uma carta/produto que ninguém vende ainda no Itacaré TCG não
leva a lugar nenhum: busca global (Home) → ficha da carta (mesmo sem vendedor) → "Adicionar à
minha loja".

**Architecture:** Estende peças já existentes em vez de criar sistemas paralelos —
`/produtos/ofertas/:catalogRef` ganha capacidade de resolver a carta direto das fontes externas
quando não há `Product` local; `/api/cards/search` e `/api/catalog/search` (hoje só usados
dentro do modal do vendedor) viram públicos pra alimentar uma página de busca nova na Home.

**Tech Stack:** Node/Express + Mongoose (backend), React 18 + TS + Vite (frontend), sem
framework de teste automatizado neste projeto — cada task termina em **verificação manual**
(curl com cookie jar, ou Playwright com conta descartável criada e apagada na hora), seguindo o
padrão já usado nesta sessão. "Rode os testes" nos passos abaixo significa `npx tsc -p
tsconfig.json --noEmit` em `backend/` e `frontend/` + a verificação manual descrita.

**Spec:** `docs/superpowers/specs/2026-10-27-busca-global-adicionar-loja-design.md`

## Global Constraints

- Campos novos (`cardLanguage`, `variant`) são aditivos — documentos `Product` existentes sem eles
  continuam funcionando via default do schema (spec, seção "Modelo de dados").
- `catalogRef` mantém o formato já gravado hoje: `card:<id>` / `sealed:<id>` (spec, "Backend —
  resolver carta/produto por id exato").
- Nome do campo de tipo de referência é `refType` (`'card' | 'sealed'`) — **nunca** `kind`, que
  já significa outra coisa (`ProductKind` em `SellerDashboard.tsx`) (spec, nota na seção do
  endpoint de ofertas).
- `GET /api/products/offers/:catalogRef` muda de forma: de `Product[]` pra `{ reference, offers
  }` — único consumidor é `ProductOffers.tsx` (confirmado por grep antes de aprovar a spec).
- Rate limit nas rotas que ficam públicas: reaproveitar `limiter()` de `auth.ts` (exportar — hoje
  não é exportado), nunca escrever um segundo limitador do zero.
- `/api/cards/search` e `/api/catalog/search` também são usados, logados, pelo `CardPicker`/
  `CatalogPicker` dentro do **Cadastro em lote** (`BulkSingleModal`) — um vendedor catalogando
  uma coleção grande dispara buscas em sequência rápida (debounce de 380ms já existe no
  cliente). O limite de rate limit dessas duas rotas tem que acomodar esse uso legítimo —
  **100 requisições/minuto por IP**, não os 30/min que a spec original sugeriu (ajuste feito
  nesta revisão do plano, motivo: 30/min quebraria exatamente o fluxo que acabamos de construir
  pro vendedor com muitas cartas). `GET /api/products/offers/:catalogRef` continua em
  **30/min** — ali cada chamada é "uma pessoa abriu uma página", não digitação contínua.
- Idioma/versão **não** entram no formulário compacto do Cadastro em lote (decisão já tomada na
  spec) — só no "Novo anúncio" (`SellerProductModal`) e no modal novo `AddToStoreModal`.

## Review Focus

- `catalogRef` da URL não bate com `card:`/`sealed:` nenhum, ou o id depois do prefixo não
  existe em nenhuma fonte (alguém edita a URL à mão, ou a carta saiu da fonte externa) →
  `reference: null`, página mostra "Carta não encontrada", nunca um erro 500.
- Fonte externa (PokemonTCG API / Tcgdex) fora do ar ou devolvendo timeout durante o fallback de
  resolução → `resolveCardById`/`resolveSealedById` devolvem `null` em vez de deixar a exceção
  subir e derrubar a rota de ofertas inteira.
- Rate limit das rotas de busca dimensionado baixo demais quebraria o Cadastro em lote (ver
  Global Constraints acima) — a task 3 testa explicitamente um burst de buscas compatível com
  uso real de lote, não só "menos de 100".
- Visitante sem login (ou logado sem loja) chegando na ficha da carta por busca global — vê CTA
  de entrar/abrir loja, nunca o botão "Adicionar à minha loja" nem um erro de permissão cru.
- `Product` criado **antes** dessa mudança (sem `cardLanguage`/`variant` gravado) continua
  carregando e sendo editável normalmente — o default do schema cobre isso, a task 1 verifica
  isso explicitamente com um documento real já existente no banco de dev.

---

## Task 1: Campos idioma/versão no schema de produto (backend)

**Files:**
- Modify: `backend/src/data.ts`
- Modify: `backend/src/models.ts`
- Modify: `backend/src/index.ts` (só os schemas zod `productSchema` e `bulkSingleSchema`, não as
  rotas — isso fica pras tasks seguintes)

**Interfaces:**
- Produces: `LANGUAGES = ['pt','en','jp'] as const`, `type Language`; `CARD_VARIANTS = ['normal',
  'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball',
  'energy_symbol'] as const`, `type CardVariant` — exportados de `data.ts`, usados pelas tasks
  seguintes no backend e no frontend.
- Produces: `Product.cardLanguage: string` (enum `''` + `LANGUAGES`, default `''`), `Product.variant:
  string` (enum `CARD_VARIANTS`, default `'normal'`) — campos Mongoose.
- Produces: `POST /api/products` e `POST /api/products/bulk` aceitam `cardLanguage`/`variant`
  opcionais no corpo (zod `.default()` cobre ausência).

- [ ] **Step 1: Adicionar `LANGUAGES`/`CARD_VARIANTS` em `backend/src/data.ts`**

  Mesmo padrão de `CONDITIONS`/`RARITIES` já existentes no arquivo (`as const` + `type X =
  (typeof X)[number]`). Valores exatos: `LANGUAGES = ['pt', 'en', 'jp']`; `CARD_VARIANTS =
  ['normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball',
  'energy_symbol']`.

- [ ] **Step 2: Adicionar os dois campos em `productSchema` (Mongoose) em `backend/src/models.ts`**

  `cardLanguage: { type: String, enum: ['', ...LANGUAGES], default: '' }` e `variant: { type: String,
  enum: CARD_VARIANTS, default: 'normal' }`. Importar `LANGUAGES`/`CARD_VARIANTS` de `./data.js`
  no topo do arquivo (mesmo padrão dos outros imports de enum já existentes ali).

- [ ] **Step 3: Adicionar os dois campos em `productSchema` (zod) e `bulkSingleSchema` em `backend/src/index.ts`**

  `cardLanguage: z.enum(['', ...LANGUAGES]).default('')`, `variant: z.enum(CARD_VARIANTS)
  .default('normal')`. `bulkSingleSchema` é `productSchema.omit({ category: true })` — confirmar
  que o `.omit()` não precisa de ajuste pra herdar os dois campos novos automaticamente (deve
  herdar, são campos adicionados ao schema base antes do `.omit`).

- [ ] **Step 4: Rodar typecheck do backend**

  Rodar: `cd backend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros.

- [ ] **Step 5: Verificação manual — produto novo com os campos, produto antigo sem eles**

  Com uma conta de vendedor descartável (registrar, abrir loja, logar, apagar tudo no final —
  padrão já usado nesta sessão): `POST /api/products` com `cardLanguage: "jp"` e `variant:
  "reverse_holo"` no corpo → confirmar na resposta que os dois campos voltam preenchidos.
  `POST /api/products` **sem** mandar `cardLanguage`/`variant` → confirmar que voltam `""` e
  `"normal"` (default). Depois, buscar (`GET /api/products/mine/list`) um produto **criado antes
  dessa task** (qualquer um já existente no banco de dev) → confirmar que a API não erra e devolve
  esse produto com os defaults aplicados (Mongoose preenche campo ausente no documento antigo
  automaticamente na leitura, graças ao `default` do schema — é exatamente o que essa
  verificação confirma).

- [ ] **Step 6: Commit**

  ```bash
  git add backend/src/data.ts backend/src/models.ts backend/src/index.ts
  git commit -m "feat(produto): adiciona campos idioma e versao (aditivos)"
  ```

---

## Task 2: Resolver carta/produto por id exato + endpoint de ofertas reformulado (backend)

**Files:**
- Modify: `backend/src/auth.ts` (exportar `limiter`)
- Modify: `backend/src/cardSearch.ts` (nova função `resolveCardById`)
- Modify: `backend/src/sealedCatalog.ts` (nova função `resolveSealedById`)
- Modify: `backend/src/index.ts` (rota `GET /api/products/offers/:catalogRef`)

**Interfaces:**
- Consumes: `LANGUAGES`/`CARD_VARIANTS` não são usados aqui — essa task é independente da 1.
- Produces: `limiter(max: number, windowMs: number): RequestHandler` exportado de `auth.ts`
  (assinatura já existe, só precisa do `export`).
- Produces: `resolveCardById(id: string): Promise<CardSearchResult | null>` exportado de
  `cardSearch.ts`.
- Produces: `resolveSealedById(id: string): Promise<SealedCatalogHit | null>` exportado de
  `sealedCatalog.ts`.
- Produces: `GET /api/products/offers/:catalogRef` passa a devolver `{ reference:
  ReferenceData | null, offers: Product[] }`, onde `ReferenceData = { name: string; imageUrl:
  string; imageZoomUrl: string; setName: string; number?: string; rarity?: string; refType:
  'card' | 'sealed' }`. Esse é o contrato que a task 4 (frontend `api.ts`) espelha.

- [ ] **Step 1: Exportar `limiter` em `backend/src/auth.ts`**

  Trocar `const limiter = ...` por `export const limiter = ...` (linha ~96). Nenhuma outra
  mudança nesse arquivo.

- [ ] **Step 2: Implementar `resolveCardById` em `backend/src/cardSearch.ts`**

  Decide pela fonte a partir do prefixo de `id`:
  - Prefixo `ptcg:` → `GET https://api.pokemontcg.io/v2/cards/<resto>` (mesmo header de API key
    que `fromPokemonTcg` já usa), resposta `{ data: PokemonTcgCard }` (objeto único, não lista) —
    mapear pros campos de `CardSearchResult` igual ao `.map()` que `fromPokemonTcg` já faz pra
    cada item da lista. `id` de volta deve ser o `id` completo com prefixo (não o id cru), pra
    bater com o que foi gravado no `catalogRef`.
  - Prefixo `tcgdex:` → `GET https://api.tcgdex.net/v2/en/cards/<resto>` — mesma chamada que
    `fromTcgdex` já faz pra cada `brief.id`; extrair esse mapeamento (`TcgdexFull` → `CardSearchResult`)
    pra uma função interna reaproveitada tanto aqui quanto em `fromTcgdex`, em vez de duplicar o
    corpo do `.map()`.
  - Sem prefixo (catálogo JP local) → `localJpCards.find(c => c.id === id)`, mapear igual ao que
    `fromLocalJp` já faz pra cada item.
  - Qualquer chamada de rede que falhe (usar o `getJson` já existente, que já captura erro e
    devolve `null`) ou não encontrar nada → a função devolve `null`, nunca lança.

- [ ] **Step 3: Implementar `resolveSealedById` em `backend/src/sealedCatalog.ts`**

  `SealedProduct.findById(id)` (envolver em try/catch — um `id` que não é um ObjectId válido faz
  o Mongoose lançar `CastError`; capturar e devolver `null` em vez de deixar subir). Se achar,
  mapear pros campos de `SealedCatalogHit` igual ao `.map()` que `searchSealedCatalog` já faz.

- [ ] **Step 4: Reescrever `GET /api/products/offers/:catalogRef` em `backend/src/index.ts`**

  Importar `limiter` de `./auth.js` e aplicar `limiter(30, 60_000)` como middleware dessa rota
  (antes do handler). Lógica do handler:
  1. `Product.find({status:'ativo', catalogRef: ref}).sort({price:1})` — igual hoje.
  2. Se achou ofertas: `reference` vem do primeiro item (`name`, `imageUrl`, `imageZoomUrl`,
     `setName`, `cardNumber` → `number`, `rarity`, `refType: ref.startsWith('sealed:') ?
     'sealed' : 'card'`).
  3. Se não achou nenhuma: parsear o prefixo de `ref` (`card:<id>` ou `sealed:<id>` — tudo depois
     dos dois-pontos é o `id`, incluindo os dois-pontos internos de `ptcg:`/`tcgdex:`, já que só o
     PRIMEIRO `:` separa o tipo do id). Chamar `resolveCardById`/`resolveSealedById` conforme o
     prefixo. Se vier algo, montar `reference` a partir disso (mesma forma do passo 2). Se vier
     `null`, ou o prefixo não bate com nenhum dos dois, `reference: null`.
  4. O handler atual já termina com `res.json(await attachOffers(docs.map(presentProduct)))`
     (confirmado lendo `index.ts:216-223` antes de escrever este plano) — manter exatamente essa
     chamada a `attachOffers`, só trocar o `res.json(...)` de cima pelo objeto novo: `res.json({
     reference, offers: await attachOffers(docs.map(presentProduct)) })`.

- [ ] **Step 5: Rodar typecheck do backend**

  Rodar: `cd backend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros.

- [ ] **Step 6: Verificação manual — os 4 casos do endpoint de ofertas**

  Usando `curl` direto (sem precisar de conta, a rota é pública):
  1. `catalogRef` de um produto **que já tem vendedor** no banco de dev → `reference` vem
     preenchido, sem demora perceptível (não deveria bater na API externa — se quiser confirmar,
     rodar com o backend em `start:dev` e checar que nenhum log de chamada externa aparece).
  2. `catalogRef` válido (`card:ptcg:...` ou `card:tcgdex:...` de uma busca real feita antes) mas
     que **nenhum vendedor local tem** → `reference` preenchido via resolução externa, `offers:
     []`.
  3. `catalogRef` com prefixo errado ou id inventado (ex.: `card:ptcg:carta-que-nao-existe-123`)
     → `reference: null`, sem erro 500.
  4. Rodar a mesma chamada do caso 1 **31 vezes em menos de 1 minuto** → a última deve voltar
     `429`.

- [ ] **Step 7: Commit**

  ```bash
  git add backend/src/auth.ts backend/src/cardSearch.ts backend/src/sealedCatalog.ts backend/src/index.ts
  git commit -m "feat(ofertas): resolve carta/produto por id exato quando ninguem vende ainda"
  ```

---

## Task 3: `/api/cards/search` e `/api/catalog/search` viram públicos (backend)

**Files:**
- Modify: `backend/src/index.ts`

**Interfaces:**
- Consumes: `limiter` exportado de `./auth.js` (Task 2, Step 1).
- Produces: as duas rotas continuam com a mesma assinatura de resposta de hoje — só perdem
  `requireAuth` e ganham `limiter(100, 60_000)`.

- [ ] **Step 1: Remover `requireAuth` e adicionar `limiter(100, 60_000)` nas duas rotas**

  `GET /api/cards/search` e `GET /api/catalog/search` — trocar o middleware `requireAuth` por
  `limiter(100, 60_000)` na assinatura do `app.get(...)`.

- [ ] **Step 2: Rodar typecheck do backend**

  Rodar: `cd backend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros.

- [ ] **Step 3: Verificação manual**

  `curl` **sem** cookie de sessão nas duas rotas com uma query válida (ex.: `?q=pikachu`) →
  `200`, resultados normais (confirma que ficaram públicas). Depois, **com** uma sessão de
  vendedor logada, abrir o modal "Cadastrar em lote" no navegador e buscar/adicionar 5+ cartas
  em sequência rápida → confirmar que nenhuma busca retorna `429` nesse uso normal (é a
  verificação do item de Review Focus sobre não quebrar o lote). Por fim, confirmar que o
  limitador *funciona de verdade*: disparar 101 chamadas pra mesma rota em menos de 1 minuto
  (loop de `curl`) → a última deve voltar `429` — sem essa checagem, um bug que deixasse o
  `limiter` sem efeito (ex.: middleware não aplicado) passaria despercebido pelas outras
  verificações desta task, que só testam o caminho "abaixo do limite".

- [ ] **Step 4: Commit**

  ```bash
  git add backend/src/index.ts
  git commit -m "feat(busca): cards/search e catalog/search ficam publicos, com rate limit"
  ```

---

## Task 4: Contrato novo no `api.ts` do frontend

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Consumes: formato de `ReferenceData` e `{ reference, offers }` definido na Task 2, Step 4;
  `LANGUAGES`/`CARD_VARIANTS` valores definidos na Task 1, Step 1 (os literais, não um import —
  frontend e backend não compartilham módulo hoje; replicar os mesmos valores em TS do frontend,
  mesmo padrão que `Condition`/`Rarity` já seguem).
- Produces: `type Language = 'pt' | 'en' | 'jp'`, `type CardVariant = 'normal' | 'reverse_holo' |
  'foil' | 'poke_ball' | 'master_ball' | 'dusk_ball' | 'friend_ball' | 'energy_symbol'`,
  `LANGUAGE_LABEL: Record<Language | '', string>`, `VARIANT_LABEL: Record<CardVariant, string>` —
  usados pelas tasks 5 e 8.
- Produces: `Product.cardLanguage: string`, `Product.variant: string`, `SellerProductInput.cardLanguage:
  string`, `SellerProductInput.variant: string`.
- Produces: `type ReferenceData = { name: string; imageUrl: string; imageZoomUrl: string;
  setName: string; number?: string; rarity?: string; refType: 'card' | 'sealed' }`;
  `api.productOffers` passa a devolver `Promise<{ reference: ReferenceData | null; offers:
  Product[] }>`.

- [ ] **Step 1: Adicionar `Language`/`CardVariant`/labels**

  Mesmo padrão de `CONDITION_LABEL`/`RARITY_LABEL` já existentes no arquivo. Rótulos PT-BR:
  `LANGUAGE_LABEL = { '': 'Não informado', pt: 'Português', en: 'Inglês', jp: 'Japonês' }`;
  `VARIANT_LABEL = { normal: 'Normal', reverse_holo: 'Reverse Holo', foil: 'Foil', poke_ball:
  'Poké Ball', master_ball: 'Master Ball', dusk_ball: 'Dusk Ball', friend_ball: 'Friend Ball',
  energy_symbol: 'Energy Symbol' }`.

- [ ] **Step 2: Adicionar os campos na interface `Product` e em `SellerProductInput`**

  `cardLanguage: string; variant: string;` nos dois (mesmo lugar onde `condition`/`rarity` já
  aparecem em cada interface).

- [ ] **Step 3: Adicionar `ReferenceData` e trocar o tipo de retorno de `productOffers`**

  `productOffers: (catalogRef: string) => request<{ reference: ReferenceData | null; offers:
  Product[] }>(...)` — mesma URL de hoje, só muda o `request<T>`.

- [ ] **Step 4: Rodar typecheck do frontend**

  Rodar: `cd frontend && npx tsc -p tsconfig.json --noEmit`
  Esperado: **erro em `ProductOffers.tsx`** (`offers[0]?.name` etc. não existe mais no tipo
  retornado) — isso é esperado nesse ponto do plano, a Task 5 corrige. Confirmar que o erro
  aparece exatamente ali e em nenhum outro lugar inesperado.

- [ ] **Step 5: Commit**

  ```bash
  git add frontend/src/lib/api.ts
  git commit -m "feat(api): tipos de idioma/versao e novo contrato de productOffers"
  ```

---

## Task 5: `ProductOffers.tsx` + `AddToStoreModal.tsx`

**Files:**
- Modify: `frontend/src/pages/ProductOffers.tsx`
- Create: `frontend/src/components/AddToStoreModal.tsx`
- Modify: `frontend/src/lib/api.ts` (nova função compartilhada `guessSealedCategory`)
- Modify: `frontend/src/pages/SellerDashboard.tsx` (`pickCatalog` passa a usar
  `guessSealedCategory` em vez do regex inline que já tem hoje)

**Interfaces:**
- Consumes: `api.productOffers` (Task 4, Step 3), `ReferenceData`, `LANGUAGE_LABEL`,
  `VARIANT_LABEL` (Task 4, Step 1), `Thumb` (já exportado de `components/ProductCard.tsx`),
  `useAuth()` (já existe em `lib/auth.tsx`), `api.mySeller()` (já existe, mesmo usado em
  `SellerSignup.tsx`), `api.createProduct` (já existe).
- Produces: `guessSealedCategory(name: string): Category` em `lib/api.ts` (perto de
  `RARITY_CLASS`) — extrai o heurístico que `pickCatalog` em `SellerDashboard.tsx` já tem hoje
  (`/box/i` → `'box'`, `/booster|pack/i` → `'booster'`, senão `'acessorio'`), reaproveitado por
  `AddToStoreModal` e por `pickCatalog`.
- Produces: `AddToStoreModal` exporta `{ reference: ReferenceData & { catalogRef: string };
  onClose: () => void; onDone: (saved: Product) => void }` como props — é o que a Task 8 também
  vai reaproveitar como referência de padrão (não reaproveita o componente em si, mas o mesmo
  conjunto de campos).

- [ ] **Step 1: Reescrever `ProductOffers.tsx` pra consumir `{ reference, offers }`**

  `useState` separado pra `reference` e `offers` (em vez do único `offers` de hoje). Topo da
  página, antes da lista: se `reference === null` → "Carta não encontrada" (estado de erro, sem
  lista). Se preenchido → cabeçalho com `Thumb`-like (reaproveitar o mesmo padrão visual de
  `ProductPage.tsx`: imagem grande + nome + `setName`/`number`/`rarity` quando existirem) +
  botão condicional:
  - `!user` (de `useAuth()`) → link "Entrar pra vender essa carta" pro login.
  - `user` sem seller (checar com `api.mySeller()` no mesmo padrão de `SellerSignup.tsx` —
    `.then` tem loja, `.catch` não tem) → link "Abra sua loja" pra `/vender`.
  - `user` com seller → botão "Adicionar à minha loja", abre `AddToStoreModal` com
    `reference={{ ...reference, catalogRef }}`.

  Lista de `offers` abaixo continua igual (mapeando `ProductRow`).

- [ ] **Step 2: Criar `AddToStoreModal.tsx`**

  Modal (reaproveitar `Modal`/`ModalHero`, mesmo padrão de `SellerDashboard.tsx`). Campos:
  Preço, Estoque, Condição (só se `reference.refType === 'card'`), Idioma (sempre, select com
  `LANGUAGE_LABEL`), Versão (só se `refType === 'card'`, select com `VARIANT_LABEL`). Sem busca —
  os dados da carta já vieram prontos, só mostra um preview (imagem pequena + nome) no topo do
  formulário, sem campo editável de nome/imagem.

  Categoria enviada no `POST /api/products`: `refType === 'card'` → `category: 'single'`, `type:
  'colorless'` (mesma limitação que o Cadastro em lote já tem hoje — não dá pra saber a cor sem
  o vendedor escolher). `refType === 'sealed'` → mesmo heurístico por nome que `pickCatalog` em
  `SellerDashboard.tsx` já usa (`/box/i` → `'box'`, `/booster|pack/i` → `'booster'`, senão
  `'acessorio'`) — extrair esse heurístico pra uma função pequena reaproveitada dos dois lugares
  em vez de copiar o regex de novo (ex.: `guessSealedCategory(name: string): Category` em
  `lib/api.ts`, perto de `RARITY_CLASS`).

  No submit: `api.createProduct({ name: reference.name, setName: reference.setName, cardNumber:
  reference.number ?? '', rarity: (reference.rarity as Rarity) ?? 'common', imageUrl:
  reference.imageUrl, imageZoomUrl: reference.imageZoomUrl, catalogRef: reference.catalogRef,
  category, type, condition, price, stock, cardLanguage, variant, description: '' })`. Sucesso →
  `onDone(saved)`, fecha o modal.

- [ ] **Step 3: Em `ProductOffers.tsx`, recarregar a lista de ofertas quando `AddToStoreModal` chama `onDone`**

  `onDone` dispara o mesmo `useEffect`/função que carrega `offers` hoje (refetch de
  `api.productOffers(catalogRef)`), mais um aviso de sucesso (mesmo padrão `setNotice` já usado
  em outros formulários do projeto).

- [ ] **Step 4: Rodar typecheck do frontend**

  Rodar: `cd frontend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros (o erro da Task 4 Step 4 deve ter sumido).

- [ ] **Step 5: Verificação manual — os 3 cenários de usuário + o fluxo completo**

  Com Playwright e conta(s) descartável(is), criadas e apagadas ao final (padrão já usado nesta
  sessão):
  1. Visitante sem login numa ficha com `reference` preenchido → vê CTA de entrar, não o botão.
  2. Usuário logado sem loja → vê CTA de abrir loja.
  3. Usuário com loja, numa ficha de carta **que ninguém vende** → clica "Adicionar à minha
     loja", preenche preço/estoque/condição/idioma/versão, publica → o novo anúncio aparece na
     lista de ofertas da mesma página sem reload manual (confirma o `onDone`/refetch), e também
     em "Meus anúncios" no painel.
  4. Mesma conta, numa ficha de carta que **ela mesma já vende** (duplicar) → confirmar que o
     sistema permite (mesmo precedente documentado em `docs/catalogo-e-ofertas.md` pra
     `catalogRef`: não há bloqueio de duplicata, decisão deliberada).
  5. Regressão do refactor em `pickCatalog`: no painel do vendedor, "Novo anúncio" → aba
     "Produto lacrado" → buscar e escolher um produto do catálogo → confirmar que a categoria
     ainda é adivinhada certinho pelo nome (box/booster/acessório), igual antes dessa task.

- [ ] **Step 6: Commit**

  ```bash
  git add frontend/src/pages/ProductOffers.tsx frontend/src/components/AddToStoreModal.tsx frontend/src/lib/api.ts
  git commit -m "feat(ofertas): ficha de referencia + botao adicionar a minha loja"
  ```

---

## Task 6: `groupBySet` compartilhado

**Files:**
- Create: `frontend/src/lib/groupBySet.ts`
- Modify: `frontend/src/components/CardPicker.tsx`
- Modify: `frontend/src/components/CatalogPicker.tsx`

**Interfaces:**
- Produces: `groupBySet<T>(items: T[], keyOf: (item: T) => string, fallbackLabel: string):
  [string, T[]][]` — preserva ordem de chegada, agrupa por `keyOf(item) || fallbackLabel`.
  Usado por `CardPicker`, `CatalogPicker` (essa task) e `GlobalSearch` (Task 7).

- [ ] **Step 1: Criar `groupBySet` em `frontend/src/lib/groupBySet.ts`**

  Assinatura exata acima. Corpo: mesma lógica de `Map` que já existe duplicada em
  `CardPicker.tsx` (`groupBySet` local) e `CatalogPicker.tsx` (`groupBySet` local hoje).

- [ ] **Step 2: `CardPicker.tsx` passa a importar de `lib/groupBySet.ts`**

  Remover a função local, trocar a chamada por `groupBySet(results, (h) => h.set, 'Outras
  edições')`.

- [ ] **Step 3: `CatalogPicker.tsx` passa a importar de `lib/groupBySet.ts`**

  Remover a função local, trocar a chamada por `groupBySet(results, (h) => h.setName, 'Outros
  produtos')`.

- [ ] **Step 4: Rodar typecheck do frontend**

  Rodar: `cd frontend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros.

- [ ] **Step 5: Verificação manual — nenhuma mudança de comportamento**

  Abrir "Novo anúncio" no painel do vendedor, buscar uma carta (ex.: "pikachu ex") e confirmar
  que o agrupamento por coleção continua idêntico ao que já estava antes dessa task (é um
  refactor puro, zero mudança visual esperada).

- [ ] **Step 6: Commit**

  ```bash
  git add frontend/src/lib/groupBySet.ts frontend/src/components/CardPicker.tsx frontend/src/components/CatalogPicker.tsx
  git commit -m "refactor(busca): extrai groupBySet compartilhado (3a copia antes do globalsearch)"
  ```

---

## Task 7: Página `/busca` + seletor na Home

**Files:**
- Create: `frontend/src/pages/GlobalSearch.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/Scene.tsx`

**Interfaces:**
- Consumes: `api.cardSearch`, `api.catalogSearch` (já existem, agora públicos — Task 3),
  `groupBySet` (Task 6), link de destino `/produtos/ofertas/${encodeURIComponent(catalogRef)}`
  (rota já existe, consumida pela Task 5).
- Produces: rota `/busca` registrada em `App.tsx`; nenhuma interface nova consumida por outra
  task.

- [ ] **Step 1: Criar `GlobalSearch.tsx`**

  Lê `?q=` da URL (`useSearchParams`, mesmo padrão de `Catalog.tsx`). Chama `api.catalogSearch(q)`
  e `api.cardSearch(q)` em paralelo (`Promise.all`). Layout: seção "Produtos" (resultados de
  `catalogSearch`, se houver) primeiro, seção "Cartas avulsas" depois (resultados de
  `cardSearch`, agrupados por `groupBySet`). Cada resultado é um `<Link>` pra
  `/produtos/ofertas/${encodeURIComponent(refType === 'sealed' ? \`sealed:${id}\` :
  \`card:${id}\`)}` — não dispara nenhum cadastro, só navega. Reaproveitar visualmente as
  classes `.card-pick`/`.card-picker-grid`/raridade colorida já existentes (mesmo CSS do
  `CardPicker`, sem criar um terceiro estilo).

- [ ] **Step 2: Registrar a rota em `App.tsx`**

  `<Route path="/busca" element={<GlobalSearch />} />` — rota pública, sem `RequireAuth` (mesmo
  padrão de `/produtos`).

- [ ] **Step 3: Adicionar o seletor de fonte em `Scene.tsx`**

  Estado local `searchMode: 'local' | 'global'`, default `'local'` (preserva o comportamento
  atual pra quem não mexe). Dois botões tipo pill do lado do campo `.search` existente. No
  `onSubmit`: `searchMode === 'local'` → `navigate(/produtos?q=...)` (inalterado); `'global'` →
  `navigate(/busca?q=...)`.

- [ ] **Step 4: Rodar typecheck do frontend**

  Rodar: `cd frontend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros.

- [ ] **Step 5: Verificação manual**

  Sem login (navegador anônimo ou sessão deslogada): ir na Home, trocar o seletor pra "Catálogo
  global", buscar "pikachu", apertar Enter → cai em `/busca?q=pikachu`, mostra selados (se
  houver) e avulsas agrupadas por coleção, raridade colorida nas avulsas. Clicar num resultado →
  vai pra `/produtos/ofertas/:catalogRef` e mostra a ficha (Task 5). Confirmar que o modo
  "Itacaré TCG" (default) continua levando pra `/produtos?q=` exatamente como antes.

- [ ] **Step 6: Commit**

  ```bash
  git add frontend/src/pages/GlobalSearch.tsx frontend/src/App.tsx frontend/src/components/Scene.tsx
  git commit -m "feat(busca): pagina de busca global e seletor na Home"
  ```

---

## Task 8: Idioma/Versão no formulário "Novo anúncio" (`SellerProductModal`)

**Files:**
- Modify: `frontend/src/pages/SellerDashboard.tsx`

**Interfaces:**
- Consumes: `Language`, `CardVariant`, `LANGUAGE_LABEL`, `VARIANT_LABEL` (Task 4, Step 1).

- [ ] **Step 1: Adicionar os dois campos no formulário**

  No `admin-form-grid` de `SellerProductModal`: select de Idioma (sempre visível, todas as
  `kind`), select de Versão (só quando `kind === 'single'`, mesmo gate que `Condição`/`Raridade`
  já usam ali). Estado inicial do form (`SellerProductInput`) já ganhou os campos na Task 4 —
  só falta inicializar `cardLanguage: ''` / `variant: 'normal'` no `useState` default (produto novo)
  e espelhar do `product` existente (modo edição).

- [ ] **Step 2: Rodar typecheck do frontend**

  Rodar: `cd frontend && npx tsc -p tsconfig.json --noEmit`
  Esperado: sem erros.

- [ ] **Step 3: Verificação manual**

  Abrir "Novo anúncio", categoria carta avulsa → os dois selects aparecem, escolher um valor de
  cada, publicar → conferir no banco (ou reabrindo em modo edição) que os valores persistiram.
  Trocar pra categoria "Produto lacrado" → confirmar que só o select de Idioma aparece (Versão
  some). Depois, abrir em modo **edição** um produto **criado antes desta mudança** (qualquer um
  já existente no banco de dev, sem `cardLanguage`/`variant` gravado) → confirmar que o modal abre
  sem erro, com os selects nos valores default (`''`/`'normal'`), e que salvar sem alterar nada
  não quebra o produto.

- [ ] **Step 4: Commit**

  ```bash
  git add frontend/src/pages/SellerDashboard.tsx
  git commit -m "feat(anuncio): campos idioma e versao no formulario de novo anuncio"
  ```

---

## Task 9: Atualizar `docs/catalogo-e-ofertas.md`

**Files:**
- Modify: `docs/catalogo-e-ofertas.md`

- [ ] **Step 1: Adicionar seção documentando o novo contrato**

  Seguindo o mesmo estilo de prosa do arquivo (seções numeradas, "O que foi adicionado"):
  documentar a mudança de forma de `GET /api/products/offers/:catalogRef` (`Product[]` →
  `{reference, offers}`), a resolução por id exato quando não há vendedor local, e que
  `/api/cards/search`/`/api/catalog/search` agora são públicas. Atualizar a frase "Todo endpoint
  que devolve produtos pro catálogo público passa por `attachOffers`" se o endpoint de ofertas
  mudou de posição nessa lista (conferir contra o que a Task 2 realmente implementou).

- [ ] **Step 2: Commit**

  ```bash
  git add docs/catalogo-e-ofertas.md
  git commit -m "docs: documenta busca global e ficha de referencia sem vendedor"
  ```
