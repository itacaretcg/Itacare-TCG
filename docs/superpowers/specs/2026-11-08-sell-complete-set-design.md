# Especificação de Design: Venda de Set Completo de Pokémon Cards (Coleção Fechada)

## 1. Visão Geral & Objetivo
Permitir que colecionadores e lojistas anunciem e vendam **Sets/Coleções Completas de Pokémon** (ex: *ME: 30th Celebration*, *Escarlate e Violeta 151*, *Crown Zenith*, *Coleção Básica*, etc.) como um único produto consolidado, sem precisar cadastrar as dezenas ou centenas de cartas uma por uma.

A plataforma:
1. Permite ao vendedor buscar e selecionar a coleção/set oficial desejado.
2. Identifica automaticamente a quantidade de cartas do set e consulta a cotação oficial do mercado brasileiro (via endpoint de edições do MYP Cards: `/{jogo}/edicoes/{edition_id}/precos` ou somatório de preços de cartas).
3. Apresenta ao vendedor o valor de mercado aproximado calculado para o set inteiro com 1 clique para aplicar ao preço do anúncio.
4. Salva o produto na nova categoria oficial `'set'`.
5. Apresenta na loja/catálogo o produto com o selo especial **Set Completo** e uma seção interativa para o comprador inspecionar todas as cartas inclusas na coleção antes de comprar.

---

## 2. Arquitetura Técnica

### 2.1 Backend

#### A. Modelo de Dados e Categorias
- **Categorias:** Atualizar `CATEGORIES` em `backend/src/data.ts` para incluir `'set'`:
  `export const CATEGORIES = ['booster', 'single', 'box', 'acessorio', 'deck', 'set'] as const;`
- **Comissão e Segurança:** Em `backend/src/commission.ts`, adicionar `'set'` a `FEE_CATEGORIES`:
  `export const FEE_CATEGORIES: Category[] = ['booster', 'box', 'acessorio', 'deck', 'set'];`
  *(Garante proteção de escrow via Mercado Pago para transações de lotes de alto valor).*
- **Produto:** Modelo `Product` em `backend/src/models.ts` suporta `category: 'set'`, e armazena:
  - `setName`: Nome da coleção (ex: `ME: 30th Celebration`).
  - `cardNumber`: Quantidade de cartas (ex: `161 cartas`).
  - `catalogRef`: Referência do set (ex: `set:myp:2560` ou `set:ptcg:...` / `set:tcgdex:...`).
  - `condition`: Estado geral do set (geralmente `NM`).

#### B. Novos Endpoints no Backend
1. **`GET /api/cards/sets`**
   - Parâmetros: `?game=pokemon&q=...`
   - Retorna a lista de coleções/edições oficiais.
   - Fonte primária: Endpoint `/pokemon/edicoes` do MYP Cards (cacheado em memória por 1 hora para alta performance e zero estouro de rate-limit).
   - Retorna: `[{ id: string, name: string, code: string, totalCards: number, releaseDate?: string, mypEditionId?: number, setRef: string }]`.
2. **`GET /api/cards/sets/:setId/estimate`**
   - Retorna o valor estimado de mercado do set inteiro.
   - Consulta o endpoint oficial `/{jogo}/edicoes/{edition_id}/precos` do MYP Cards, que calcula o valor do set fechado (`set_value`) atualizado semanalmente.
   - Retorno: `{ setValue: number, currency: 'BRL', totalCards: number, week: string, changePct?: number }`.

---

### 2.2 Frontend

#### A. Modal de Criação de Anúncio (`SellerDashboard.tsx` & `Admin.tsx`)
- Adiciona o tipo de produto **Set Completo** (ao lado de Carta Avulsa, Deck e Produto Lacrado).
- Ao escolher **Set Completo**:
  - Exibe o seletor `SetPicker` para pesquisar e escolher a coleção oficial (com busca em tempo real).
  - Ao selecionar a coleção:
    - Preenche o nome padrão: `Set Completo: [Nome da Coleção] ([N] Cartas)`.
    - Busca a estimativa de valor em BRL do set e exibe a pílula com brilho:
      `✨ Cotação de mercado do Set: R$ X,XX` + Botão `[Aplicar no Preço]`.
    - Permite adicionar fotos do lote real do vendedor e descrição.

#### B. Exibição na Loja e Catálogo (`Catalog.tsx`, `ProductCard.tsx`, `ProductDetail.tsx`)
- **Filtros do Catálogo:** Adicionar a categoria **Sets / Coleções** aos filtros.
- **Card do Produto:** Exibir badge/tag `Set Completo` ou `Coleção`.
- **Página de Detalhes do Produto (`ProductDetail.tsx`):**
  - Para produtos da categoria `set`, exibir um painel expansível/gaveta **"Cartas Inclusas na Coleção ([N] Cartas)"**.
  - O painel carrega a lista das cartas do set (usando `api.cardsBySet(setRef)`) com visualização de cada carta e numeração.

---

## 3. Casos de Borda e Resiliência
1. **Coleção sem cotação agregada no MYP:**
   - Se `set_value` for nulo ou indisponível para uma coleção muito antiga ou não mapeada, a API responde graciosamente sem erro, permitindo ao vendedor preencher seu preço manualmente.
2. **Cache de Edições:**
   - A lista de coleções de Pokémon possui ~200 itens e muda raramente. É armazenada em cache em memória no servidor com TTL de 1 hora para economizar chamadas de API.
3. **Compatibilidade Regressiva:**
   - Todos os produtos existentes continuam funcionando normalmente sem quebras no banco ou nas rotas de pedidos.

