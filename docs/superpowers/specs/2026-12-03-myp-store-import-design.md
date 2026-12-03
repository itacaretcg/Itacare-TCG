# Spec — Importação Inteligente de Loja MYP Cards (Arquivada + Publicação Manual)

**Data:** 2026-12-03  
**Repositório:** `itacare-tcg`  
**Status:** Em revisão pelo dono do produto

---

## 1. Problema e Objetivo

Vendedores de TCG que já mantêm estoque no `mypcards.com` não conseguem exportar suas cartas e desistem de abrir loja no ItacaréTCG pelo atrito de recadastrar carta por carta.

Esta entrega resolve dois bloqueios de aquisição de vendedores ao mesmo tempo:
1. **Remove a trava mensal de 10 produtos** (`MONTHLY_SELLER_PRODUCT_LIMIT`) para todos os tipos de produto no ItacaréTCG.
2. **Adiciona o importador inteligente de loja MYP** dentro das configurações do lojista (`SellerDashboard`): o vendedor informa o link ou usuário público da sua loja no MYP, o sistema lê todas as **single cards** (multi-TCG) com progresso em tempo real e **arquiva o estoque dentro das configs do lojista** para conferência. **Nenhuma carta é publicada automaticamente** — a publicação (e qualquer sincronização de preço/estoque/pausa) na vitrine só acontece mediante ação manual explícita do lojista.

---

## 2. Escopo e Regras de Negócio

### Dentro do escopo (MVP)
- Remoção total do limite mensal de cadastro de produtos para qualquer categoria (`single`, `booster`, `box`, `deck`, `set`, `acessorio`), no backend e na UI do vendedor.
- Leitura da vitrine pública `https://mypcards.com/{username}` (com descoberta automática de jogos suportados pelo ItacaréTCG em `GAME_IDS` e paginação completa).
- Extração exclusiva de **single cards**; itens não-avulsos (selados/decks sem estrutura de carta) são ignorados e contabilizados no resumo exibido ao lojista.
- Persistência em staging (`MypArchivedItem`) vinculada ao `Seller`, sobrevivendo a reload/saída da página.
- Revisão, busca, filtros por jogo/status, edição inline de preço e estoque, ajuste percentual em lote (`0%`, `-5%`, `-10%`, personalizado) e remoção de itens do arquivo.
- Publicação manual selecionada ou total na vitrine (`Product` com `category: 'single'`, `status: 'ativo'`, taxa 0%).
- Re-sincronização inteligente (diff por `mypStockKey`): classifica itens em `arquivado` (novas), `publicado` (iguais), `alterado` (preço/estoque mudou no MYP) e `removido_myp` (sumiu da loja MYP), sempre exigindo clique manual para aplicar na vitrine.
- Vínculo 1-para-1 (`Seller.mypUsername` único) para evitar clonagem de loja alheia, com opção de desvínculo pelo próprio vendedor (ou pelo admin em caso de disputa).

### Fora do escopo (fases futuras)
- Importação de produtos selados ou decks fechados do MYP.
- Sincronização automática em background (cron) sem ação do lojista.
- Extensão de navegador ou upload de CSV genérico.
- Enriquecimento via chamada extra por carta na API do MYP durante o scan (o HTML da vitrine já contém `data-id`, `data-ga-item-id`, edição, foto, idioma, condição, variante, estoque e preço).

---

## 3. Remoção da Trava Mensal de Produtos

### Backend
- Em `backend/src/index.ts`:
  - Remover o bloqueio por `MONTHLY_SELLER_PRODUCT_LIMIT` em `POST /api/products` e `POST /api/products/bulk`.
  - Em `GET /api/products/mine/quota`, manter a rota ativa por retrocompatibilidade retornando `{ count: 0, limit: 0, remaining: 999999, isExempt: true }`.
- Em `backend/src/commission.ts`: remover a constante não utilizada `MONTHLY_SELLER_PRODUCT_LIMIT` (ou mantê-la apenas se ainda referenciada por testes, removendo o uso na trava).

### Frontend
- Em `frontend/src/pages/SellerDashboard.tsx`: remover o banner de alerta "Limite mensal atingido" e o stat card "Cota mensal".

---

## 4. Modelo de Dados (MongoDB / Mongoose)

### 4.1. Alterações em `Seller` (`backend/src/models.ts`)
```ts
mypUsername: { type: String, default: undefined, lowercase: true, trim: true },
mypLastSyncedAt: { type: Date },
```
- Índice: `sellerSchema.index({ mypUsername: 1 }, { unique: true, sparse: true })`.
- Nota: usar `undefined` (nunca `''`) quando desvinculado para que o índice `unique + sparse` permita múltiplos vendedores sem conta MYP vinculada.

### 4.2. Alterações em `Product` (`backend/src/models.ts`)
```ts
mypStockKey: { type: String, default: undefined, trim: true },
```
- Índice: `productSchema.index({ seller: 1, mypStockKey: 1 }, { unique: true, sparse: true })`.
- Impede duplicação da mesma oferta MYP na mesma loja mesmo em cliques duplos ou retries.

### 4.3. Nova coleção `MypArchivedItem` (`backend/src/models.ts`)
Armazena o snapshot revisável da loja MYP do vendedor fora da coleção `Product`.

```ts
export const MYP_SYNC_STATES = ['arquivado', 'publicado', 'alterado', 'removido_myp'] as const;

const mypArchivedItemSchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    mypUsername: { type: String, required: true, lowercase: true, trim: true },
    mypStockKey: { type: String, required: true, trim: true }, // data-key no HTML do MYP
    mypProductId: { type: String, default: '', trim: true },   // data-id no HTML do MYP
    mypCardCode: { type: String, default: '', trim: true },    // data-ga-item-id (ex: pokemon_pre_012/131)
    mypUrl: { type: String, default: '', trim: true },         // /pokemon/produto/260318/...

    game: { type: String, enum: GAME_IDS, required: true, default: 'pokemon' },
    name: { type: String, required: true, trim: true },
    originalName: { type: String, default: '', trim: true },
    setName: { type: String, default: '', trim: true },
    editionCode: { type: String, default: '', trim: true },
    cardNumber: { type: String, default: '', trim: true },
    condition: { type: String, enum: CONDITIONS, default: 'NM' },
    cardLanguage: { type: String, enum: ['', ...LANGUAGES], default: '' },
    variant: { type: String, enum: CARD_VARIANTS, default: 'normal' },
    imageUrl: { type: String, required: true, trim: true },
    imageZoomUrl: { type: String, default: '', trim: true },
    catalogRef: { type: String, default: '', trim: true },

    // Valores originais trazidos do MYP no último sync
    mypPrice: { type: Number, required: true, min: 0 },
    mypStock: { type: Number, required: true, min: 0 },

    // Valores editáveis pelo lojista no arquivo (inicializados com mypPrice/mypStock)
    customPrice: { type: Number, required: true, min: 0 },
    customStock: { type: Number, required: true, min: 0 },

    // Estado de sincronização em relação à vitrine (Product)
    syncState: { type: String, enum: MYP_SYNC_STATES, default: 'arquivado', index: true },
    publishedProductId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    publishedPrice: { type: Number, default: null }, // último preço publicado na vitrine (para diff visual)
    publishedStock: { type: Number, default: null }, // último estoque publicado na vitrine (para diff visual)
    lastSeenAt: { type: Date, required: true },
  },
  { timestamps: true, toJSON },
);

mypArchivedItemSchema.index({ seller: 1, mypStockKey: 1 }, { unique: true });
mypArchivedItemSchema.index({ seller: 1, syncState: 1, game: 1 });
```

---

## 5. Arquitetura Backend (Separação de Responsabilidades)

Três módulos focados, sem inflar `backend/src/index.ts` (que já passa de 3.600 linhas):

### 5.1. `backend/src/mypStoreParser.ts` (puro, zero I/O, zero dependências)
Responsável apenas por validação e parsing determinístico do HTML do MYP:
- **`parseMypUsername(input: string): string | null`**
  - Aceita `Wallax`, `@Wallax`, `mypcards.com/Wallax`, `https://mypcards.com/Wallax/pokemon?page=2`.
  - Anti-SSRF estrito: se contiver protocolo ou barra, faz `new URL(...)` e valida `hostname === 'mypcards.com' || hostname === 'www.mypcards.com'`. Extrai o primeiro segmento de path, rejeita segmentos reservados (`pokemon`, `magic`, `yugioh`, `onepiece`, `lorcana`, `digimon`, `api`, `login`, `acesso-api`, `produto`, `carrinho`) e valida `^[a-zA-Z0-9._-]{2,50}$`.
- **`extractSellerGames(html: string, username: string): GameId[]`**
  - Lê links `href="/{username}/{game}"` (case-insensitive no username) e filtra contra `GAME_IDS`.
  - Se o link do jogo padrão da página principal não estiver na lista, infere o jogo a partir dos links de produto (`/pokemon/produto/...`) ou `data-ga-item-id` (`pokemon_...`).
- **`parseMypStorePage(html: string, fallbackGame: GameId): { items: ParsedMypSingle[]; skippedNonSingles: number; skippedNoImage: number; hasMore: boolean }`**
  - Divide em blocos `<li class="stream-item" ...>`.
  - Para cada bloco, extrai: `data-key`, `data-ga-item-id`, `data-id`, `href`, `<h3>`, `.nome-original`, `.card-edicao` (código + `title`), `.card-qualidade` (bandeira + chips), `.quantidade-num`, `.card-preco`, `.card-thumb`.
  - **Filtro de single card:** exige presença de `card-edicao` ou `card-qualidade` (selados/acessórios sem esses marcadores incrementam `skippedNonSingles` e são descartados).
  - **Normalização de campos:**
    - `name`: remove sufixo redundante ` (012/131)` ou ` (050)` do `<h3>` mantendo o número limpo em `cardNumber` (extraído do `data-ga-item-id` após a 2ª `_` ou dos parênteses do título).
    - `condition`: `NM → 'NM'`, `SP → 'LP'`, `MP → 'MP'`, `HP → 'HP'`, `D`/`DM` → `'DMG'`, fallback `'NM'`.
    - `cardLanguage`: `Português` / `br.svg` → `'pt'`, `Inglês` / `us.svg` / `gb.svg` → `'en'`, `Japonês` / `jp.svg` → `'jp'`, outros → `''`.
    - `variant`: varre chips de qualidade (ordem de prioridade): `master ball → 'master_ball'`, `poke ball`/`poké ball → 'poke_ball'`, `dusk ball → 'dusk_ball'`, `friend ball → 'friend_ball'`, `energy symbol → 'energy_symbol'`, `reverse foil`/`reverse holo → 'reverse_holo'`, `foil`/`holo → 'foil'`, senão `'normal'`.
    - `imageUrl` / `imageZoomUrl`: ignora `carta-nao-encontrada.png` (se a imagem vier vazia ou placeholder, o item é contabilizado em `skippedNoImage` para respeitar o `PhotoGuard` de `Product`). Quando termina em `_thumb.jpg`, gera `imageZoomUrl` substituindo `_thumb.jpg` por `.jpg` (e mantendo `imageUrl` com a URL original garantidamente válida).
    - `catalogRef`:
      - Para `game === 'pokemon'`: `card:myp:${slug}__${mypProductId}` (mesmo formato de `mypCards.ts` / `cardSearch.ts`).
      - Para outros jogos: `card:myp:${game}__${encodeURIComponent(slug)}__${mypProductId}`.
      - O `slug` é derivado de `originalName || name` (normalizado) para maximizar agrupamento entre lojas.
  - **`hasMore`:** `true` quando a página retornou itens (`items.length + skippedNonSingles >= 20`) e contém `#btn-carregar-mais-itens` (ou até uma página vir vazia / repetir `data-key` da página anterior).

### 5.2. `backend/src/mypStoreImporter.ts` (fetch + diff inteligente)
- **Lock por `sellerId`:** `Set<string>` em memória impede 2 scans simultâneos do mesmo vendedor (retorna `409`).
- **Fetch seguro:**
  - Só acessa `https://mypcards.com/${encodeURIComponent(username)}` e `https://mypcards.com/${encodeURIComponent(username)}/${game}?page=${page}`.
  - `User-Agent` padrão de browser, `AbortSignal.timeout(10_000)`, intervalo educado de `400ms` entre páginas, teto defensivo de `100` páginas por jogo (`2.000` cartas/jogo) e `5.000` cartas totais por sync.
  - Detecta página de usuário inexistente (404 ou ausência de `.nome-vendedor`) e retorna erro amigável *"Loja não encontrada no MYP Cards"*.
  - Detecta bloqueio transitório (403/429/5xx) com 1 retry após 1.5s; se persistir, emite evento `error` claro sem corromper o arquivo já salvo.
- **Lógica de Diff Inteligente (`reconcileArchive`):**
  Para cada carta lida no scan atual (com `lastSeenAt = syncStartedAt`):
  - **Não existia em `MypArchivedItem`:** cria com `syncState: 'arquivado'`, `customPrice = mypPrice`, `customStock = mypStock`.
  - **Já existia com `syncState === 'arquivado'`:** atualiza metadados, `mypPrice`, `mypStock`, `lastSeenAt`; só sobrescreve `customPrice`/`customStock` se o lojista ainda não havia editado manualmente (ou seja, quando `customPrice === prev.mypPrice`).
  - **Já existia com `publishedProductId` (`publicado`, `alterado` ou `removido_myp`):**
    - Compara `mypPrice` vs `publishedPrice` e `mypStock` vs `publishedStock`.
    - Se diferirem: marca `syncState = 'alterado'` e atualiza `customPrice = mypPrice`, `customStock = mypStock` (a vitrine **não** muda até o lojista clicar em aplicar).
    - Se forem iguais: marca `syncState = 'publicado'`.
  Para itens antigos desse `seller` em `MypArchivedItem` que **não apareceram** neste scan (`lastSeenAt < syncStartedAt`):
  - Se `publishedProductId` existe (já estava na vitrine): marca `syncState = 'removido_myp'` (não altera o `Product` automaticamente; o lojista decide se pausa).
  - Se `publishedProductId` é `null` (nunca foi publicado): remove do arquivo (já não existe mais no MYP).

### 5.3. `backend/src/mypImportRoutes.ts` (Express Router)
Montado em `app.use('/api/seller/myp-import', mypImportRouter)` em `backend/src/index.ts`, com `requireAuth` + resolução de `ownSeller(req)` + rate limiter dedicado (`5` syncs por 15 minutos por seller).

| Método e Rota | Finalidade |
| :--- | :--- |
| `POST /api/seller/myp-import/sync` | Recebe `{ input?: string }` (usa `seller.mypUsername` se já vinculado e `input` omitido). Valida vínculo 1-para-1 (retorna `409` se o `mypUsername` já pertence a outro `Seller`). Responde `Content-Type: text/event-stream` emitindo eventos `start`, `progress` (`{ game, page, foundCount }`), `done` (resumo completo com contadores de novas/alteradas/iguais/removidas/ignoradas) ou `error`. |
| `GET /api/seller/myp-import/archive` | Query params: `syncState`, `game`, `q` (busca por nome/edição), `page` (default 1), `limit` (default 50, máx 100). Retorna `{ mypUsername, lastSyncedAt, summary: { total, arquivado, publicado, alterado, removido_myp, totalValue, games: [{ game, count }] }, items, pagination }`. |
| `PATCH /api/seller/myp-import/archive/item/:id` | Edita `customPrice` e/ou `customStock` de um item arquivado do próprio vendedor. |
| `PATCH /api/seller/myp-import/archive/bulk-price` | Aplica ajuste percentual (`percent` entre `-90` e `+200`, ex: `-5`, `-10`, ou `0` para restaurar `mypPrice`) sobre `{ itemIds }` ou `{ scope: 'all_arquivado' | 'all_alterado' | 'all', game? }`, arredondando com 2 casas decimais e piso mínimo `R$ 0,10`. |
| `DELETE /api/seller/myp-import/archive/items` | Remove `{ itemIds }` do arquivo (apenas itens não publicados ou desvincula do arquivo; **nunca** exclui `Product` já publicado na vitrine). |
| `POST /api/seller/myp-import/publish` | **Publicação manual:** recebe `{ itemIds?: string[], mode?: 'selected' | 'all_arquivado' | 'all_alterado' }`. Processa até 500 itens por chamada (retornando `remainingCount` caso existam mais, permitindo ao frontend chamar em sequência automaticamente até zerar): para `arquivado` cria `Product` (`category: 'single'`, `status: customStock > 0 ? 'ativo' : 'inativo'`, `mypStockKey`), grava `publishedProductId`, `publishedPrice`, `publishedStock` e marca `syncState = 'publicado'`. Para `alterado`, atualiza `price` e `stock` (e reativa/pausa conforme estoque) no `Product` existente e marca `syncState = 'publicado'`. Retorna `{ publishedCount, updatedCount, skippedCount, remainingCount, errors }`. |
| `POST /api/seller/myp-import/pause-removed` | **Pausa manual:** recebe `{ itemIds?: string[], mode?: 'selected' | 'all_removido' }`. Atualiza `Product` correspondente para `{ stock: 0, status: 'inativo' }` e remove o alerta `removido_myp` (exclui o rascunho arquivado já tratado). |
| `DELETE /api/seller/myp-import/unlink` | Limpa `seller.mypUsername` (`$unset`) e `mypLastSyncedAt`, e limpa apenas os `MypArchivedItem` deste `seller._id`. Produtos já publicados na vitrine permanecem intactos. |

Adicional para o admin em `backend/src/index.ts` (ou rota admin dedicada):
- `DELETE /api/admin/sellers/:id/myp-link` — permite ao admin desvincular um `mypUsername` em caso de disputa entre vendedores.

---

## 6. Interface do Lojista (`frontend/src/components/MypStoreImportPanel.tsx`)

Integrado no `SellerDashboard.tsx` em dois pontos coerentes com o layout atual:
1. **Dentro da área de configurações do lojista** (ao lado/abaixo de `StoreNamePanel` e `PixSettingsPanel`): card compacto mostrando o status da loja MYP vinculada (ou CTA "Trazer minha loja do MYP") + botão para abrir o gerenciador da loja arquivada.
2. **Aba de acesso rápido em `nav.seller-dash-tabs`:** botão **"Importar do MYP"** com badge numérico quando houver cartas arquivadas/alteradas aguardando revisão (`A publicar` + `Alteradas` + `Sumiram`).

### Estados obrigatórios (piso visual Lovable, responsivo 375px a 1440px+)
1. **Não vinculado (Empty State rico):** campo para colar link ou usuário (`https://mypcards.com/Wallax`), botão primário **"Buscar minha loja no MYP"**, e aviso claro: *"Suas cartas ficam arquivadas aqui para conferência. Nada vai para a vitrine antes de você aprovar. Singles têm taxa 0%."*
2. **Escaneando (Loading com progresso SSE real):** barra animada mostrando jogo atual, página e contagem de cartas encontradas em tempo real, com botão **Cancelar**.
3. **Loja Arquivada (Painel de Conferência):**
   - **Cabeçalho:** nome da loja vinculada (`mypcards.com/Wallax`), data do último sync, botões **"Sincronizar novamente"** e **"Desvincular"**.
   - **Cards/Pills de resumo clicáveis:** `A publicar (N)`, `Alteradas (N)`, `Sumiram do MYP (N)`, `Publicadas (N)` + valor total estimado do estoque arquivado.
   - **Barra de ferramentas em lote:**
     - Filtros: jogo (quando há >1 jogo) + busca por nome/coleção.
     - Ajuste rápido de preço: chips `Preço do MYP (0%)`, `-5%`, `-10%`, `Personalizado %` — com dica *"Single aqui é taxa 0% — repassar 5–10% faz vender mais rápido"*.
     - Ação principal contextual à aba:
       - Em `A publicar`: **"Publicar selecionadas (N)"** e **"Publicar todas arquivadas (M)"** (abre modal de confirmação listando quantidade e valor total antes de enviar).
       - Em `Alteradas`: **"Aplicar alterações na vitrine (N)"** (mostrando preço/estoque *antes → depois*).
       - Em `Sumiram do MYP`: **"Pausar selecionadas na vitrine (N)"**.
   - **Lista responsiva:** tabela limpa no desktop e cards empilhados no mobile (`375px`) com miniatura da carta (clicável para zoom), nome, coleção + número, badges de condição/idioma/variante, inputs compactos para editar preço e estoque inline, e botão de remover do arquivo.
4. **Estados de erro:** mensagens claras (loja não encontrada, loja já vinculada a outro vendedor, erro temporário de rede no MYP) com ação de tentar novamente sem perder o arquivo anterior.

---

## 7. Tratamento de Erros e Casos de Borda

- **Clique duplo em "Publicar":** o índice único `{ seller, mypStockKey }` em `Product` + checagem de `publishedProductId` tornam o endpoint idempotente (se já existe `Product` com aquele `mypStockKey`, vincula em vez de duplicar).
- **Vendedor já cadastrou parte das cartas à mão antes:** como cartas manuais não têm `mypStockKey`, o lojista enxerga tudo no arquivo antes de publicar e pode desmarcar/remover as que já tem na vitrine.
- **Produto publicado foi excluído pelo lojista em `Meus anúncios`:** ao detectar no publish/sync que `publishedProductId` não existe mais em `Product`, o sistema trata o item como `arquivado` (sem quebrar por referência órfã).
- **Conexão SSE encerrada pelo usuário (`req.on('close')`):** aborta o loop de paginação imediatamente e libera o lock do `sellerId`.
- **HTML do MYP sem itens ou mudança de markup:** se a página 1 responder HTTP 200 mas o parser encontrar 0 `.stream-item` mesmo havendo texto de produtos na loja, emite erro explícito de parsing (nunca apaga itens existentes nem marca tudo como `removido_myp` por engano!).

---

## 8. Estratégia de Testes e Verificação

1. **Testes unitários (`backend/tests/mypStoreParser.test.ts`):**
   - `parseMypUsername`: URLs válidas (`https://mypcards.com/Wallax`, `Wallax`, `/Wallax/pokemon?page=2`), rejeição anti-SSRF (`https://evil.com/Wallax`, `http://127.0.0.1/Wallax`, `pokemon`, caminhos com `../`).
   - `parseMypStorePage`: fixtures reais do HTML do MYP cobrindo condições (`NM`, `SP→LP`, `DM→DMG`), idiomas (`Português→pt`, `Inglês→en`, `Japonês→jp`), variantes (`Foil`, `Reverse Foil`, `Energy Symbol`), `nome-original`, preços em BRL (`R$ 1.250,50`, `R$ 5,00`), descarte de selados e placeholder de imagem.
2. **Testes unitários de diff (`backend/tests/mypStoreDiff.test.ts`):**
   - Ciclo completo: novo item (`arquivado`) → publicação manual (`publicado`) → mudança de preço/estoque no MYP (`alterado`, mantendo vitrine intocada) → ausência no MYP (`removido_myp`, mantendo vitrine intocada) → proteção contra scan vazio falso-positivo.
3. **Validação de build e tipagem:**
   - `npm run build` no `backend` e `frontend`, e `npm test` no `backend`.
4. **Validação E2E / Visual (375px e 1440px):**
   - Testar o fluxo completo contra `https://mypcards.com/Wallax` em ambiente local/dev (nunca deixar dado de teste em produção), verificando: scan SSE → conferência arquivada → vitrine continua sem os itens → edição de preço → publicação manual de 1 subconjunto → aparecimento na vitrine com foto e agrupamento `catalogRef`.
