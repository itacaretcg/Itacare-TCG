# Catálogo: busca, filtros, comprar direto e ofertas agregadas

Documenta as melhorias trazidas da análise competitiva (Liga Pokémon, Jornada Games, MyPcards)
na página de produtos (`/produtos`, `Catalog.tsx`). Leia antes de mexer em `ProductCard.tsx`,
`Catalog.tsx`, no `catalogRef` do `Product` ou no endpoint `GET /api/products`.

## O que já existia (não é novo)

Paginação numerada (Anterior/Próxima, 24 por página) e busca por texto (`?q=`) **já existiam**
antes dessa rodada — a busca só ficava isolada no cabeçalho grande da Home/Produtos (`Scene.tsx`),
sem afordance visível perto dos filtros. Confirmado por pesquisa: nenhum dos três concorrentes
usa paginação numerada (usam "carregar mais" ou lista única) — a escolha atual do itacare-tcg não
está desalinhada do mercado.

## O que foi adicionado

### 1. Busca visível junto dos filtros
`Catalog.tsx` ganhou um campo de busca próprio (`.catalog-search`), com debounce de 450ms,
sincronizado com o mesmo parâmetro `?q=` da URL que o header grande já usa — os dois convivem
sem conflito (`useEffect` que resincroniza o rascunho local quando `q` muda de fora).

### 2. Contador por filtro ("Rara (30)")
`GET /api/products` agora devolve `facets: { category, condition }` — quantos produtos cada
opção traria, calculado com os demais filtros ativos mas **sem** contar o próprio filtro (função
`countBy` em `index.ts`, uma agregação `$group` por filtro, time de execução desprezível pro
tamanho atual do catálogo). Se o catálogo crescer muito (dezenas de milhares de produtos), vale
revisitar — hoje são 2 agregações extras por request de listagem, sem índice dedicado pra elas.

### 3. Comprar direto da lista
`ProductCard` e `ProductRow` (`components/ProductCard.tsx`) têm um `AddToCart` embutido: stepper
de quantidade + botão, sem precisar abrir a ficha do produto. `useCart().add` passou a aceitar
um `qty` opcional (`add(product, qty = 1)`). Pra isso, o card inteiro deixou de ser um único
`<Link>` — só a miniatura+nome (`.product-card-media`) viram link pra ficha do produto; favoritar
e adicionar ao carrinho ficam como ações irmãs, não aninhadas dentro do link (`WishlistButton`
já dava `preventDefault()`, o que também segura a navegação do `Link` por bolhar o evento).

### 4. Alternador grid/lista
Estado local (`view`, não vai pra URL) em `Catalog.tsx`, alternando entre `.grid-4` (cards) e
`.rows` (`ProductRow`, mesmo estilo de "Últimas ofertas locais" da Home). Ícones `GridIcon`/
`MenuIcon` (ambos já existiam em `Icons.tsx`, reaproveitados).

## 5. "Mesma carta/produto, vários vendedores" (agregação de ofertas)

A peça maior. MyPcards mostra "Ver ofertas · X un · a partir de R$Y" quando a mesma carta tem
several vendedores — aqui funciona por uma referência de catálogo opcional por anúncio.

### `Product.catalogRef`

Campo string, vazio por padrão. Só é preenchido quando o anúncio nasce de uma busca:
- `CardPicker` (carta avulsa, API pokemontcg.io/tcgdex) → `catalogRef = "card:<id da fonte>"`
- `CatalogPicker` (produto lacrado, catálogo TCGplayer espelhado) → `catalogRef = "sealed:<id do SealedProduct>"`

Anúncio preenchido 100% à mão (sem busca) fica com `catalogRef: ''` e **nunca agrupa com
ninguém** — é a degradação esperada, não um bug. Isso significa que a cobertura da agregação
depende de quantos vendedores realmente usam o buscador em vez de digitar tudo manualmente.

**Limitação conhecida:** o `catalogRef` gravado na hora do pick não é limpo se o vendedor depois
mudar o nome manualmente sem buscar de novo — ele continua "vinculado" à carta que escolheu
originalmente. Não constrói validação pra isso de propósito (edge case raro, não vale a
complexidade agora).

**Atenção antes de produção — formato de `card:<id>` mudou:** até a feat(ofertas)/resolve carta
por id exato (prefixo `card:ptcg:...`/`card:tcgdex:...`), `CardPicker` gravava `card:<id cru>`,
sem prefixo — necessário porque ids do pokemontcg.io e do Tcgdex podem colidir (ex.: `base1-1`
em ambas as fontes). Hoje (banco de dev) não existe nenhum `Product` real com o formato antigo —
só havia 2 fixtures de teste (`card:test-charizard-xyz`, já removidos). Mas se este app já tiver
ido a produção com vendedores reais antes dessa mudança, rode uma migração (`Product.updateMany`
reescrevendo `catalogRef` que bate em `^card:` mas não em `^card:(ptcg:|tcgdex:)` nem é um id do
catálogo local JP, pro prefixo certo) antes do primeiro deploy — sem isso, a mesma carta vendida
antes e depois da mudança vira dois grupos de oferta diferentes, e a ficha de referência
(`/produtos/ofertas/:catalogRef`) não acha a carta quando ninguém mais vende o `catalogRef`
antigo.

### Como a contagem é calculada

`attachOffers()` em `index.ts`: dado uma lista de produtos já apresentados (`presentProduct`),
agrupa por `catalogRef` com uma agregação (`$match: status ativo + catalogRef in [...] → $group
por catalogRef, conta + preço mínimo`) e anexa `offersCount` e `fromPrice` em cada item. Produto
sem `catalogRef` sempre fica com `offersCount: 1` (nunca mostra o selo).

**Todo endpoint que devolve produtos pro catálogo público passa por `attachOffers`** —
`GET /api/products`, `/products/featured`, `/products/latest`, `/products/:id` e
`/products/offers/:catalogRef`. Se adicionar um novo endpoint público de listagem de produtos,
**lembre de chamar `attachOffers` nele também** — é fácil esquecer (foi esquecido uma vez
durante a construção disso, no endpoint de ofertas, e quebrou o front com `offersCount`
undefined). Endpoints de gerenciamento (seller/admin, que alimentam tabelas internas, não
`ProductCard`) não passam por `attachOffers` de propósito — não precisam e seria consulta à toa
a cada salvamento.

### Onde aparece

- `OffersBadge` (`ProductCard.tsx`, exportado) — selo "N vendedores · a partir de R$X", só
  quando `offersCount > 1`. Usado em `ProductCard`, `ProductRow` e `ProductPage.tsx`.
- `GET /api/products/offers/:catalogRef` — ver seção 6 abaixo, o contrato mudou.
- `/produtos/ofertas/:catalogRef` (`ProductOffers.tsx`) — página de comparação, reaproveita
  `ProductRow` (cada linha já é "comprar direto", então a comparação já sai com ação).

### O que **não** foi feito (decisão deliberada, não esquecimento)

- **A grade principal do catálogo não agrupa visualmente** — cada anúncio continua aparecendo
  como seu próprio card/linha, só com o selo indicando que há mais ofertas. Agrupar a grade de
  verdade (um tile por `catalogRef`, escolhendo qual imagem/nome representa o grupo) é bem mais
  arriscado — ambiguidade de qual imagem priorizar, quebra a navegação atual — e não foi feito.
  Se for fazer depois, pensar em: qual anúncio "representa" o grupo na grade (o mais barato? o
  mais recente?), e o que acontece quando o representante é desativado.

## 6. Busca global e "Adicionar à minha loja" direto da ficha

Antes, `/produtos/ofertas/:catalogRef` só existia pra cartas/produtos que **já tinham** vendedor
— sem oferta nenhuma, a página não tinha o que mostrar. Agora a ficha existe mesmo sem vendedor
nenhum, igual o "Ver detalhes" do MyPcards: a referência (nome, imagem, coleção) é resolvida
direto na fonte externa, e quem tem loja pode ser o primeiro a anunciar ali mesmo.

### Contrato novo de `GET /api/products/offers/:catalogRef`

Deixou de devolver só `Product[]` — agora é `{ reference: ReferenceData | null, offers:
Product[] }`. `reference` traz o que a ficha precisa pra desenhar o cabeçalho (nome, imagem,
coleção, número, raridade, `refType: 'card' | 'sealed'`) **mesmo com `offers` vazio**:

- Se já existe pelo menos uma oferta ativa, `reference` é montado a partir da primeira (mais
  barata) — nenhuma chamada extra.
- Se `offers` está vazio, o backend separa o prefixo do `catalogRef` (`card:` ou `sealed:`) e
  resolve direto na fonte: `resolveCardById` (`cardSearch.ts`, entende os três formatos de id —
  `ptcg:`, `tcgdex:` e o catálogo local JP) ou `resolveSealedById` (`sealedCatalog.ts`, busca por
  `_id` do `SealedProduct`). `reference: null` só acontece quando nem isso resolve (id inválido
  ou já removido da fonte) — a página mostra "não encontrado".
- Falha da API externa durante a resolução (fora do ar, timeout) é absorvida como `null`
  silencioso, igual o resto de `cardSearch.ts` — a ficha cai pra "não encontrado" em vez de 500.

### Busca pública

`GET /api/cards/search` e `GET /api/catalog/search` deixaram de exigir login — são a base da
busca global (seção abaixo) e da ficha sem vendedor. Ganharam rate limit por IP (`limiter` de
`auth.ts`): 100 buscas/min cada. O endpoint de resolução de referência
(`/products/offers/:catalogRef`) também ganhou limite próprio, 30/min — mais apertado porque cada
chamada pode disparar uma consulta à API externa.

### Busca global (`/busca`, `GlobalSearch.tsx`)

Seletor "Itacaré TCG" / "Catálogo global" ao lado da busca da Home (`Scene.tsx`, estado local
`searchMode`, default `'local'` — quem não mexe não percebe diferença). No modo global, a busca
roda em `api.catalogSearch` + `api.cardSearch` em paralelo e cada resultado é só um link pra
`/produtos/ofertas/:catalogRef` — não cadastra nada, só navega pra ficha.

### "Adicionar à minha loja" (`AddToStoreModal.tsx`)

Quem tem loja vê o botão na ficha (`ProductOffers.tsx`) e abre um modal com
preço/estoque/condição (só carta)/idioma/versão — o mesmo `POST /api/products` de sempre,
só que pré-preenchido com os dados da referência (nome, imagem, coleção, `catalogRef`). A lista
de ofertas da própria página recarrega sem reload manual, mas o item só aparece nela e em "Meus
anúncios" se nasceu `ativo` — carta avulsa (`single`) sempre nasce assim, produto lacrado/deck
(categoria de comissão, `isFeeCategory`) nasce `pendente` até o admin aprovar, e o aviso muda de
acordo ("enviado para aprovação" em vez de "adicionado"). Duplicidade é permitida de propósito —
o mesmo vendedor pode ter mais de um anúncio pro mesmo `catalogRef` (por exemplo, lotes com
condição/preço diferentes); a lista de ofertas simplesmente mostra os dois, ordenados por preço.

### `cardLanguage` / `variant`

Dois campos novos em `Product` (schema + zod), ambos opcionais com default: `cardLanguage` (`''`
| `'pt'` | `'en'` | `'jp'`) e `variant` (`'normal'` | `'reverse_holo'` | `'foil'` | `'poke_ball'`
| `'master_ball'` | `'dusk_ball'` | `'friend_ball'` | `'energy_symbol'`, default `'normal'`).
`variant` só faz sentido pra carta avulsa — o form (`SellerProductModal`) esconde o select
quando a categoria não é `single`. **Cuidado ao adicionar campo novo em `Product`:** `language` é
nome reservado pelo MongoDB pra override de índice de texto (o schema já tem `.index({name:
'text', description: 'text'})`) — por isso o campo se chama `cardLanguage`, não `language`.
