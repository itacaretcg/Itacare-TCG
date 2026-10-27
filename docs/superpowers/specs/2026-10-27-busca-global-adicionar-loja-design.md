# Busca global + "Adicionar à minha loja"

**Status:** aprovado em conversa, pendente de escrita de plano de implementação.
**Fase:** 1 de 2 — lado vendedor (busca → ficha da carta → listar na própria loja). A fase 2
(lado comprador: status "comprar" / lista de desejo com rota própria no perfil) é um projeto
separado, desenhado depois que esta fase estiver no ar.

## Objetivo

Hoje, achar uma carta/produto que **ninguém vende ainda** no Itacaré TCG não leva a lugar
nenhum — a busca de catálogo existente (`CardPicker`/`CatalogPicker`) só vive dentro do modal
de criação de anúncio do painel do vendedor. Inspirado em como a MYP Cards trata isso
(`mypcards.com/pokemon?...query=pikachu` → ficha da carta → "adicionar à minha pasta"):

1. A busca da Home ganha um seletor **"Itacaré TCG" / "Catálogo global"**.
2. Buscar no modo global leva a uma página de resultados de verdade (não modal), selados
   primeiro, avulsas depois — igual à página da MYP.
3. Clicar num resultado leva à ficha da carta/produto — **mesma rota que já existe**,
   `/produtos/ofertas/:catalogRef`, só que agora ela funciona mesmo quando ninguém vende ainda
   (hoje ela fica incompleta nesse caso — ver "Problema encontrado no código existente" abaixo).
4. Nessa ficha, um botão **"Adicionar à minha loja"** (só pra quem já tem loja) abre um modal
   de cadastro pré-preenchido com os dados da carta clicada — sem precisar buscar de novo.

## Fora de escopo (fase 2, não construir agora)

- Status "comprar" / "procurando esta carta" e a rota de perfil "cards à procura".
- Qualquer agrupamento visual da grade principal do catálogo por `catalogRef` — decisão já
  documentada como deliberadamente não feita (`docs/catalogo-e-ofertas.md`, seção final).
- Campos "idioma"/"versão" no formulário compacto do **Cadastro em lote**
  (`BulkSingleModal`) — cada linha nasce com `cardLanguage: ''` / `variant: 'normal'`; quem
  quiser ajustar edita o anúncio depois. Evita re-apertar uma UI que acabou de ser redesenhada
  pra ficar compacta.

## Problema encontrado no código existente (motivo da escolha de reaproveitar a rota)

`GET /api/products/offers/:catalogRef` hoje é só `Product.find({status:'ativo', catalogRef:
ref}).sort({price:1})` — devolve `[]` quando ninguém vende. `ProductOffers.tsx` tira nome/
imagem do **primeiro item da lista de ofertas** (`offers[0]?.name`); com `offers` vazio, a
página renderiza só "Produto" / "Nenhum vendedor ativo no momento", sem nenhuma informação da
carta em si. Essa é exatamente a lacuna que esse projeto fecha — por isso a decisão é
**estender essa página/endpoint**, não criar uma rota paralela.

## Modelo de dados

`backend/src/data.ts` — dois arrays novos (mesmo padrão de `CONDITIONS`/`RARITIES`):

```ts
export const LANGUAGES = ['pt', 'en', 'jp'] as const; // vazio ('') = "não informado"
export const CARD_VARIANTS = [
  'normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol',
] as const;
```

`backend/src/models.ts` — `productSchema` ganha dois campos opcionais, aditivos (não mexe em
nenhum documento existente, `strict` do Mongoose já preenche default sozinho):

```ts
cardLanguage: { type: String, enum: ['', ...LANGUAGES], default: '' },
variant: { type: String, enum: CARD_VARIANTS, default: 'normal' },
```

`backend/src/index.ts` — `productSchema` (zod, do `POST /api/products`) e `bulkSingleSchema`
ganham `cardLanguage: z.enum(['', ...LANGUAGES]).default('')` e `variant: z.enum(CARD_VARIANTS)
.default('normal')`. `variant` só é relevante pra `category === 'single'`; nas outras
categorias o campo existe no schema mas o formulário não mostra (mesmo padrão que `Condição`/
`Raridade` já usam hoje, gated por `kind === 'single'`).

`frontend/src/lib/api.ts` — `LANGUAGE_LABEL`/`VARIANT_LABEL` (PT-BR), mesmo padrão de
`RARITY_LABEL`:

```ts
export const LANGUAGE_LABEL: Record<Language | '', string> = { '': 'Não informado', pt: 'Português', en: 'Inglês', jp: 'Japonês' };
export const VARIANT_LABEL: Record<CardVariant, string> = {
  normal: 'Normal', reverse_holo: 'Reverse Holo', foil: 'Foil', poke_ball: 'Poké Ball',
  master_ball: 'Master Ball', dusk_ball: 'Dusk Ball', friend_ball: 'Friend Ball', energy_symbol: 'Energy Symbol',
};
```

`Product` (interface em `api.ts`) ganha `cardLanguage: string; variant: string;`.

## Backend — resolver carta/produto por id exato (não por busca textual)

Hoje só existe busca fuzzy (`searchCards`, `searchSealedCatalog`). Preciso de "dado este id
exato, me devolve os dados" pra montar a ficha quando não há nenhum `Product` local.

**`backend/src/cardSearch.ts`** — nova função exportada `resolveCardById(id: string):
Promise<CardSearchResult | null>`, decidindo pela fonte a partir do prefixo do id (mesmo
prefixo já gravado em `fromPokemonTcg`/`fromTcgdex` depois da correção das chaves duplicadas):

- `id` começa com `ptcg:` → `GET https://api.pokemontcg.io/v2/cards/<resto>` (endpoint de item
  único da própria API, devolve `{ data: PokemonTcgCard }`, não lista — mapeia igual ao que
  `fromPokemonTcg` já faz pra cada item).
- `id` começa com `tcgdex:` → `GET https://api.tcgdex.net/v2/en/cards/<resto>` — **a mesma
  chamada que `fromTcgdex` já faz** pra pegar o detalhe de cada briefing; só extrair esse
  pedaço pra uma função reaproveitável em vez de duplicar o mapeamento.
- Sem prefixo (catálogo JP local, ids tipo `serebii__...`) → `localJpCards.find(c => c.id ===
  id)`, já carregado em memória.

**`backend/src/sealedCatalog.ts`** — nova função `resolveSealedById(id: string):
Promise<SealedCatalogHit | null>` — mais simples, é só `SealedProduct.findById(id)` (o próprio
`_id` do Mongo já é o id usado no `catalogRef`).

## Backend — `GET /api/products/offers/:catalogRef` (endpoint existente, resposta muda de forma)

Hoje devolve `Product[]` direto. **Isso é uma mudança de contrato** — só tem um consumidor
(`ProductOffers.tsx`), então é seguro trocar os dois lados juntos. Nova forma:

```ts
{
  reference: {
    name, imageUrl, imageZoomUrl, setName,
    number?: string, rarity?: string, // só fazem sentido pra refType 'card' — ausentes em 'sealed'
    refType: 'card' | 'sealed', // nome escolhido pra não colidir com o `ProductKind` ('single'/'deck'/'produto') que `SellerDashboard.tsx` já usa — são dois conceitos diferentes
  } | null,
  offers: Product[], // mesmo presentProduct de sempre, já passa por attachOffers
}
```

Lógica:

1. `Product.find({status:'ativo', catalogRef: ref}).sort({price:1})` — igual hoje.
2. Se `offers.length > 0`: `reference` vem do **primeiro item de `offers`** (já tem tudo —
   nome, imagem, setName; não precisa bater na API externa de novo, é o caminho mais comum e
   deve ficar rápido).
3. Se `offers.length === 0`: parseia o prefixo do `catalogRef` (`card:<id>` ou `sealed:<id>`) e
   chama `resolveCardById`/`resolveSealedById`. Se resolver, monta `reference` a partir disso.
   Se não resolver (id inválido/carta removida da fonte/typo na URL), `reference: null` — o
   front mostra "Carta não encontrada" em vez de uma ficha vazia.

**Rate limit**: esse fallback faz uma chamada de rede pra fora a cada request sem oferta local
— alguém pode forçar isso repetidamente com `catalogRef`s inventados. Exportar o `limiter()` já
existente em `auth.ts` (hoje só usado em login/registro) e aplicar algo como `limiter(30, 60_000)`
nessa rota. Mesmo tratamento pros dois endpoints que ficam públicos abaixo.

## Backend — `/api/cards/search` e `/api/catalog/search` precisam virar públicos

Essas duas rotas hoje exigem `requireAuth` (só eram usadas dentro do fluxo de anúncio do
vendedor, logado). A busca global da Home precisa funcionar pra visitante não-logado também
(igual MYP — qualquer um busca, só precisa de conta pra *vender*). **Tirar `requireAuth`
dessas duas rotas** e aplicar o mesmo `limiter(30, 60_000)` nelas — sem isso, abrir pro público
sem limite nenhum é o tipo de fronteira de confiança que não dá pra simplificar.

## Frontend — seletor de fonte na busca da Home

`Scene.tsx`: estado local `searchMode: 'local' | 'global'` (default `'local'`, preserva o
comportamento atual pra quem não mexe no seletor). Dois botões tipo pill do lado do campo de
busca existente (`.search`). No submit:

- `local` → `navigate('/produtos?q=...')` (inalterado).
- `global` → `navigate('/busca?q=...')` (rota nova).

## Frontend — página de resultados globais (`/busca`, componente novo `GlobalSearch.tsx`)

Chama `api.catalogSearch(q)` e `api.cardSearch(q)` em paralelo (ambas já existem em `lib/api.ts`,
só perdem o requireAuth no backend). Layout: seção "Produtos" (selados, se houver resultado)
primeiro, seção "Cartas avulsas" depois, cartas agrupadas por coleção (mesma função
`groupBySet` que `CardPicker`/`CatalogPicker` já têm — motivo de extrair pra um helper
compartilhado agora que é a 3ª cópia: `frontend/src/lib/groupBySet.ts`). Cada resultado é um
`<Link>` pra `/produtos/ofertas/${catalogRef}` (`card:${id}` ou `sealed:${id}`, mesmo formato
gravado pelos pickers hoje) — **não dispara nenhum cadastro**, só navega pra ficha.

Reaproveita visualmente o motivo já construído pro `CardPicker` (raridade colorida, cards com
`.card-pick`-like) em vez de inventar um terceiro estilo de card de busca.

## Frontend — `ProductOffers.tsx` ganha a ficha de referência + botão de adicionar

Hoje a página só lista `ProductRow` por oferta. Passa a ter, no topo (antes da lista de
ofertas):

- Se `reference` veio `null`: "Carta não encontrada" (estado de erro, sem oferta nenhuma pra
  mostrar).
- Se veio preenchido: imagem grande + nome + coleção/número/raridade — igual ao cabeçalho de
  `ProductPage.tsx` hoje, mesmo componente `Thumb` reaproveitado.
- Botão **"Adicionar à minha loja"**, condicional:
  - sem `user` logado → CTA "Entrar pra vender essa carta" (linka pro login).
  - `user` logado sem `Seller` (mesma checagem que `SellerSignup.tsx` já faz com
    `api.mySeller()`) → CTA "Abra sua loja" → `/vender`.
  - `user` com `Seller` → botão de verdade, abre o modal novo.

Lista de ofertas abaixo continua igual (`ProductRow` por item de `offers`).

## Frontend — modal novo `AddToStoreModal.tsx`

Recebe a `reference` resolvida (nome, imagem, coleção, número, raridade, `catalogRef`, `kind`)
e `onDone`. Formulário: Preço, Estoque, Condição (só se `kind === 'card'`), Idioma (os dois
tipos), Versão (só se `kind === 'card'`) — reaproveita os mesmos selects/labels que
`SellerProductModal` já usa pra Condição/Raridade, só que sem busca (já veio pronto). No
submit, `POST /api/products` com `catalogRef` + os campos acima; categoria vem de `kind`
('single' pra carta; pra selado, mesmo heurístico por nome — box/booster/acessório — que
`pickCatalog` já usa em `SellerDashboard.tsx`, extraído pra reaproveitar dos dois lugares).
Depois de criado, fecha o modal, mostra aviso de sucesso e recarrega a lista de ofertas da
página (o novo anúncio deveria aparecer nela, se já tiver sido aprovado — avulsa nasce ativa
na hora, per o que já implementamos).

## `SellerProductModal` (painel do vendedor) também ganha Idioma/Versão

Pra não ter dois formulários de anúncio com campos diferentes dependendo de por onde a pessoa
entrou, os mesmos dois campos (Idioma sempre; Versão só quando `kind === 'single'`) entram
também no formulário de "Novo anúncio"/edição que já existe hoje.

## Atualizar documentação existente

`docs/catalogo-e-ofertas.md` descreve o estado atual de `/produtos/ofertas/:catalogRef` e do
`catalogRef` — precisa de uma seção nova cobrindo a mudança de contrato do endpoint e a
ficha de referência, seguindo o padrão de escrita que o arquivo já tem.

## Plano de verificação manual

Sem suíte de testes automatizados neste projeto (confirmado nesta sessão) — verificação é
manual, com conta descartável, igual ao resto do trabalho desta sessão:

1. Buscar no modo "Catálogo global" uma carta que **ninguém vende** → ficha mostra
   nome/imagem/coleção reais (resolvidos da API externa), zero ofertas, botão de adicionar.
2. Com uma conta de vendedor, clicar "Adicionar à minha loja", preencher e publicar → aparece
   na lista de ofertas da mesma página sem reload manual, e em "Meus anúncios" do painel.
3. Buscar uma carta que **já tem vendedor** → ficha usa os dados do próprio `Product` (sem
   bater na API externa — conferir via log/console que `resolveCardById` não foi chamado nesse
   caso).
4. Catalog Ref inválido/inventado na URL → "Carta não encontrada", sem travar a página.
5. Visitante **sem login** na ficha → vê CTA de entrar, não o botão de adicionar.
6. Usuário logado **sem loja** → vê CTA de abrir loja.
7. Repetir buscas rápidas (>30/min) nas rotas agora públicas → confirmar 429 do limiter, não
   erro genérico.
8. `SellerProductModal` (fluxo antigo, painel do vendedor) continua funcionando com os campos
   novos opcionais, sem quebrar nenhum anúncio criado antes dessa mudança (campos antigos sem
   `cardLanguage`/`variant` devem continuar exibindo normalmente — default do schema cobre isso).
