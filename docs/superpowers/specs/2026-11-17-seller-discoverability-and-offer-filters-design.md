# Vendedores avulsos: loja descobrível + ofertas com filtros

## Intenção e porquê

Hoje um comprador não consegue navegar pelo catálogo inteiro de um vendedor
avulso: o nome dele aparece como texto puro no card do produto, nunca como
link pra `/loja/:id` (que já existe e já é uma página completa). E quando
várias lojas vendem a mesma carta, a página de ofertas (`/produtos/ofertas/:catalogRef`,
já existe, já ordena por preço) não tem nenhum filtro — o comprador vê a
lista inteira sem poder restringir por condição, idioma, etc., diferente do
que ligapokemon/MyPcards oferecem.

Pesquisa feita no ligapokemon.com.br (navegação pública, só leitura) pra
levantar quais filtros/recursos eles têm nessas duas telas.

## Goals

- Vendedor vira descobrível: clicar no nome leva pra loja dele.
- Página de ofertas ganha filtro (condição, idioma, variante, estoque
  mínimo, nota mínima do vendedor) + aviso de idioma não-oficial pra
  torneio (Pokémon).
- Loja do vendedor ganha abas (Avulsas/Produtos/Edições), filtro por
  edição, e nota dividida em 3 critérios (envio, embalagem, exatidão).

## Non-goals / Anti-goals

- **Graduação de carta (PSA/CGC) e leilões** — ficam de fora por completo,
  nem como campo de schema reservado. São modelo de negócio novo, decidido
  explicitamente com o Wallax como "projeto futuro separado", não uma
  extensão dessas duas telas.
- **Tipo de loja (física/verificada)** — fora. Não existe hoje nenhum
  processo de verificação de vendedor; adicionar o filtro sem o conceito
  por trás seria um checkbox decorativo.
- **Tempo médio de envio** — fora. Não há instrumentação (timestamp de
  quando um pedido virou "confirmado" vs "a caminho" por vendedor) pra
  calcular isso honestamente hoje.
- **Telefone do vendedor público na vitrine** — fora, decisão explícita
  (dado pessoal exposto sem necessidade; a plataforma já intermedia
  pagamento/frete).

## Constraints

- Reaproveitar os padrões já existentes no código (dropdown `select-wrap`
  de `Catalog.tsx`/`SellerStorefront.tsx`; mesmo estilo de rota com
  `andClauses`/query params que `/api/products` já usa).
- Não migrar dados: avaliações antigas (sem as 3 notas por critério) devem
  continuar funcionando — a nota geral do vendedor já é um agregado
  calculado (`recomputeSellerRating`), não quebra com documentos antigos
  sem os novos campos (o `$avg` do Mongo ignora campo ausente).
- Zero mudança em fluxo de pagamento/frete/checkout.

## Approaches

Pra quase tudo aqui existe um jeito só sensato (reaproveitar os filtros e
padrões de UI que `Catalog.tsx`/`SellerStorefront.tsx` já usam). O único
ponto com decisão real foi a nota em 3 critérios:

- **A) Substituir** a nota geral única por 3 notas obrigatórias (envio,
  embalagem, exatidão) no formulário de avaliação; a nota geral vira a
  média das 3, calculada no servidor.
- **B) Adicionar**: manter a nota geral como está (1 clique) e pedir as 3
  extras como um segundo passo opcional.

Escolhido **A** (conversado e aprovado): menos clique no fim das contas
pro comprador que já ia avaliar mesmo, nota geral deixa de ser arbitrária
(vira consequência das 3 notas reais), e é o que o ligapokemon faz de
fato.

## O que foi decidido (conversa com o Wallax)

### 1. Link do vendedor

`product.seller` (nome, hoje `<span>` puro) vira `<Link to={/loja/${product.sellerId}}>`
em `ProductCard.tsx` (card de grade) e `ProductRow` (lista densa).

### 2. Filtros na página de ofertas (`ProductOffers.tsx` + `GET /api/products/offers/:catalogRef`)

Novos query params na rota (mesmo padrão de `andClauses` que `/api/products`
já usa): `condition`, `cardLanguage`, `variant`, `minStock` (número),
`minRating` (número, filtra por `seller.ratingAvg` via lookup/populate já
existente). Front: dropdowns no mesmo estilo `select-wrap` da
`SellerStorefront.tsx`, acima da lista de ofertas.

**Aviso de idioma não-oficial pra torneio**: calculado no frontend, sem
mudança de backend — quando `effectiveRef.game === 'pokemon'` e alguma
oferta tem `cardLanguage === 'jp'`, mostra um aviso fixo acima da lista
("cartas em japonês não valem em torneios oficiais no Brasil").

### 3. Loja do vendedor (`SellerStorefront.tsx`)

- **Abas** Avulsas / Produtos / Edições substituem o dropdown de categoria
  atual. Mapeamento das 6 categorias reais (`CATEGORIES` em `data.ts`),
  decidido com o Wallax: **Avulsas = só `single`**; **Produtos = `deck` +
  `set` + `booster` + `box` + `acessorio`** (tudo vendido como unidade
  fechada, preço único — Set Completo e Deck entram aqui, não em Avulsas,
  mesmo tendo campo de condição). Isso exige `GET /api/products` aceitar
  `category` como lista (`$in`) além do valor único que já aceita hoje —
  mudança pequena e localizada (`backend/src/index.ts`, perto de onde já
  lê `q.category`), só pra aba Produtos poder pedir as 5 categorias de
  uma vez.
- "Edições" lista os `setName` distintos do vendedor (com contagem). Pra
  não reproduzir o caso "30th Celebration" (mesma coleção virando 2 abas
  por causa do prefixo "ME: " às vezes presente, às vezes não — já
  documentado como incidente passado), o agrupamento usa a mesma
  normalização que `/api/products` já aplica no filtro de `setName`
  (`stripped = sn.replace(/^ME:\s*/i, '')`): agrupa pelo nome normalizado,
  mostra o nome sem o prefixo. Decisão minha, não é ambíguo — qualquer
  outra coisa reproduz um bug já conhecido.
- Clicar numa edição filtra a aba Avulsas por aquele `setName` (usa a
  mesma normalização pra casar com qualquer uma das variações gravadas).
- **Filtro por edição**: novo param `setName` na mesma query paginada que
  a loja já usa (`/api/products?sellerId=...`) — já aceita `setName` hoje,
  só reaproveita.
- **Estado do vendedor**: novo campo `Seller.state` (string, UF), coletado
  no cadastro de loja (`SellerSignup.tsx`) junto da cidade que já existe.
  Mostrado no cabeçalho da vitrine ("Itacaré, Bahia" vira "Itacaré - BA").

### 4. Nota em 3 critérios

- `Review` ganha `shippingStars`, `packagingStars`, `accuracyStars`
  (cada um `Number, required, min:1, max:5`). `stars` (geral) deixa de vir
  do corpo da requisição — o backend calcula `stars = (shippingStars +
  packagingStars + accuracyStars) / 3` e salva isso (pode ser fracionário,
  igual `Seller.ratingAvg` já é).
- `Seller` ganha `shippingRatingAvg`, `packagingRatingAvg`,
  `accuracyRatingAvg` (cache, igual `ratingAvg` já funciona) e
  `detailedRatingCount` (quantas avaliações têm as 3 notas — separado de
  `ratingCount`, que conta todas, incluindo as antigas sem elas).
  `recomputeSellerRating` ganha os 3 `$avg` novos (Mongo ignora documento
  sem o campo).
- Formulário de avaliação (`OrderDetail.tsx`): troca o `StarPicker` único
  por 3 (um por critério, rótulo "Envio" / "Embalagem" / "Exatidão"),
  mesmo componente `StarPicker` reaproveitado 3x.
- Vitrine (`SellerStorefront.tsx`): mostra a nota geral (como já mostra) e,
  só quando `detailedRatingCount > 0`, as 3 notas por critério abaixo.

## O que fica igual

- Pagamento, frete, checkout — nada muda.
- `CARD_VARIANTS` do projeto já é mais rico que o do ligapokemon (tem
  poke_ball/master_ball/etc. que eles nem têm) — reaproveita como está,
  sem copiar a lista deles.
- Condição (`CONDITIONS`) e idioma (`LANGUAGES`) já existem como estão.

## O que fica pro builder

- Exato texto/rótulo dos dropdowns novos (seguir o tom direto já usado nos
  outros filtros do site).
- Decidir se o filtro `minRating` na página de ofertas usa um `select`
  com degraus fixos (ex.: "4+ estrelas", "4.5+ estrelas") ou um input livre
  — degraus fixos é mais consistente com o resto da UI do site.
