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
- `GET /api/products/offers/:catalogRef` — lista todos os anúncios ativos daquele catalogRef,
  ordenados por preço crescente.
- `/produtos/ofertas/:catalogRef` (`ProductOffers.tsx`) — página de comparação, reaproveita
  `ProductRow` (cada linha já é "comprar direto", então a comparação já sai com ação).

### O que **não** foi feito (decisão deliberada, não esquecimento)

- **A grade principal do catálogo não agrupa visualmente** — cada anúncio continua aparecendo
  como seu próprio card/linha, só com o selo indicando que há mais ofertas. Agrupar a grade de
  verdade (um tile por `catalogRef`, escolhendo qual imagem/nome representa o grupo) é bem mais
  arriscado — ambiguidade de qual imagem priorizar, quebra a navegação atual — e não foi feito.
  Se for fazer depois, pensar em: qual anúncio "representa" o grupo na grade (o mais barato? o
  mais recente?), e o que acontece quando o representante é desativado.
