# Multi-TCG Marketplace Expansion & Hybrid Search Engine

**Data:** 2026-11-04  
**Status:** Aprovado para Planejamento  
**Autor:** Antigravity & Pair Programming  

---

## 1. Visão Geral e Objetivos

O **Itacaré TCG** nasceu focado em Pokémon TCG e agora está evoluindo para se tornar um **Marketplace Multi-TCG completo**, atendendo a comunidade de colecionadores e jogadores de diversos card games no Brasil.

### Objetivos Principais:
1. **Suporte a Múltiplos TCGs**: Permitir o anúncio e venda de cartas avulsas e produtos de **One Piece Card Game**, **Yu-Gi-Oh!**, **Magic: The Gathering**, **Disney Lorcana**, **Digimon Card Game**, **Dragon Ball Super (Fusion World / Masters)**, **Gundam**, e outros 18 jogos suportados pela API oficial do MYP Cards.
2. **Busca Híbrida Inteligente com Fallback Especializado**:
   - Para os jogos principais, unificar em paralelo as melhores **APIs abertas dedicadas do mundo** (YGOPRODeck, Scryfall, OPTCG API, Lorcana API, DigimonCard.io) com a **API oficial do MYP Cards**.
   - Para os demais card games (Riftbound, Star Wars, Flesh & Blood, etc.), utilizar o catálogo nativo da API do MYP Cards (24 jogos).
3. **Cotação de Mercado em Tempo Real ("Recurso de Luxo")**:
   - Exibir no `CardPicker` do vendedor a cotação média e mínima do mercado brasileiro em reais (`BRL`), com botão de 1 clique para auto-preenchimento do preço do anúncio.
4. **Navegação Adaptativa na Loja**:
   - Filtros dinâmicos por jogo no catálogo (`/produtos?game=onepiece`), badges visuais nos cards de produtos e formulário com atributos/cores adaptativos para cada TCG.
5. **100% de Retrocompatibilidade**:
   - Garantir que todos os anúncios, pedidos, avaliações e carrinhos de Pokémon existentes continuem funcionando perfeitamente sem nenhuma quebra.

---

## 2. Catálogo de Jogos Suportados

### 2.1 Top Games (Abas de Acesso Rápido)
| Jogo | ID | Ícone | Provedor Aberto Dedicado | Provedor Nacional |
| :--- | :--- | :--- | :--- | :--- |
| **Pokémon TCG** | `pokemon` | ⚡ | TCGdex / PokemonTCG.io / JP Local | MYP Cards Pokémon |
| **One Piece** | `onepiece` | 🏴‍☠️ | OPTCG API (`optcgapi.com`) | MYP Cards One Piece |
| **Yu-Gi-Oh!** | `yugioh` | 👁️ | YGOPRODeck API (`ygoprodeck.com`) | MYP Cards Yu-Gi-Oh! |
| **Magic: The Gathering** | `magic` | 🔮 | Scryfall API (`scryfall.com`) | MYP Cards Magic |
| **Disney Lorcana** | `lorcana` | ✨ | Lorcana API (`lorcana-api.com`) | MYP Cards Lorcana |
| **Digimon** | `digimon` | 🦖 | DigimonCard.io (`digimoncard.io`) | MYP Cards Digimon |
| **Dragon Ball Super** | `dbsfusion` | 🐉 | - | MYP Cards DBS Fusion World |
| **Gundam** | `gundam` | 🤖 | - | MYP Cards Gundam |

### 2.2 Jogos Estendidos (Menu Dropdown "Outros TCGs")
Integrados diretamente via catálogo MYP Cards:
- `riftbound` (Riftbound)
- `dbsmasters` (Dragon Ball Super Masters)
- `swunlimited` (Star Wars: Unlimited)
- `swdestiny` (Star Wars: Destiny)
- `fab` (Flesh & Blood)
- `vanguard` (Cardfight!! Vanguard)
- `unionarena` (Union Arena)
- `weissschwarz` (Weiss Schwarz)
- `grandarchive` (Grand Archive)
- `battlescenes` (Battle Scenes)
- `hp` (Harry Potter)
- `lotr` (Lord of the Rings)
- `sorcery` (Sorcery: Contested Realm)
- `warlord` (Warlord)
- `cyberpunk` (Cyberpunk TCG)

---

## 3. Arquitetura de Dados (Data Modeling)

### 3.1 Modelo de Produto (`backend/src/models.ts` & `backend/src/data.ts`)
```ts
// Em backend/src/data.ts
export const GAME_IDS = [
  'pokemon', 'onepiece', 'yugioh', 'magic', 'lorcana', 'digimon', 'dbsfusion', 'gundam',
  'riftbound', 'dbsmasters', 'swunlimited', 'swdestiny', 'fab', 'vanguard',
  'unionarena', 'weissschwarz', 'grandarchive', 'battlescenes', 'hp', 'lotr', 'sorcery', 'warlord', 'cyberpunk'
] as const;

export type GameId = (typeof GAME_IDS)[number];

// Cores e atributos adaptativos por TCG
export const GAME_CARD_ATTRIBUTES: Record<string, { label: string; values: { id: string; label: string; color?: string }[] }> = {
  pokemon: {
    label: 'Tipo de Energia',
    values: [
      { id: 'grass', label: 'Planta', color: '#78C850' },
      { id: 'fire', label: 'Fogo', color: '#F08030' },
      { id: 'water', label: 'Água', color: '#6890F0' },
      { id: 'lightning', label: 'Elétrico', color: '#F8D030' },
      { id: 'psychic', label: 'Psíquico', color: '#F85888' },
      { id: 'fighting', label: 'Luta', color: '#C03028' },
      { id: 'darkness', label: 'Escuridão', color: '#705848' },
      { id: 'metal', label: 'Metal', color: '#B8B8D0' },
      { id: 'colorless', label: 'Incolor', color: '#A8A878' },
    ]
  },
  onepiece: {
    label: 'Cor da Carta',
    values: [
      { id: 'red', label: 'Vermelho', color: '#E53E3E' },
      { id: 'green', label: 'Verde', color: '#38A169' },
      { id: 'blue', label: 'Azul', color: '#3182CE' },
      { id: 'purple', label: 'Roxo', color: '#805AD5' },
      { id: 'black', label: 'Preto', color: '#1A202C' },
      { id: 'yellow', label: 'Amarelo', color: '#D69E2E' },
    ]
  },
  yugioh: {
    label: 'Atributo',
    values: [
      { id: 'dark', label: 'Trevas', color: '#553C9A' },
      { id: 'light', label: 'Luz', color: '#D69E2E' },
      { id: 'earth', label: 'Terra', color: '#B7791F' },
      { id: 'water', label: 'Água', color: '#3182CE' },
      { id: 'fire', label: 'Fogo', color: '#DD6B20' },
      { id: 'wind', label: 'Vento', color: '#38A169' },
      { id: 'divine', label: 'Divino', color: '#E2E8F0' },
      { id: 'spell', label: 'Magia', color: '#319795' },
      { id: 'trap', label: 'Armadilha', color: '#D53F8C' },
    ]
  },
  magic: {
    label: 'Cor de Mana',
    values: [
      { id: 'white', label: 'Branco (W)', color: '#F7FAFC' },
      { id: 'blue', label: 'Azul (U)', color: '#3182CE' },
      { id: 'black', label: 'Preto (B)', color: '#1A202C' },
      { id: 'red', label: 'Vermelho (R)', color: '#E53E3E' },
      { id: 'green', label: 'Verde (G)', color: '#38A169' },
      { id: 'colorless', label: 'Incolor (C)', color: '#A0AEC0' },
    ]
  },
  lorcana: {
    label: 'Tinta (Ink)',
    values: [
      { id: 'amber', label: 'Âmbar', color: '#DD6B20' },
      { id: 'amethyst', label: 'Ametista', color: '#805AD5' },
      { id: 'emerald', label: 'Esmeralda', color: '#38A169' },
      { id: 'ruby', label: 'Rubi', color: '#E53E3E' },
      { id: 'sapphire', label: 'Safira', color: '#3182CE' },
      { id: 'steel', label: 'Aço', color: '#718096' },
    ]
  },
  digimon: {
    label: 'Cor',
    values: [
      { id: 'red', label: 'Vermelho', color: '#E53E3E' },
      { id: 'blue', label: 'Azul', color: '#3182CE' },
      { id: 'yellow', label: 'Amarelo', color: '#D69E2E' },
      { id: 'green', label: 'Verde', color: '#38A169' },
      { id: 'black', label: 'Preto', color: '#1A202C' },
      { id: 'purple', label: 'Roxo', color: '#805AD5' },
      { id: 'white', label: 'Branco', color: '#F7FAFC' },
    ]
  }
};
```

### 3.2 Atualizações no Schema do Mongoose (`Product`)
```ts
game: {
  type: String,
  enum: GAME_IDS,
  default: 'pokemon',
  required: true,
  index: true,
},
// Flexibilizado para aceitar as cores/atributos dos outros jogos mantendo os existentes
type: {
  type: String,
  required: true,
  default: 'colorless',
},
```

---

## 4. Arquitetura de Busca e Provedores (Backend)

### 4.1 Interface `TcgCardProvider` (`backend/src/tcg/types.ts`)
```ts
export type MarketPrice = {
  min: number;
  avg: number;
  currency: 'BRL';
};

export type CardSearchResult = {
  id: string;
  name: string;
  set: string;
  number: string;
  rarity: string;
  artist: string;
  imageUrl: string;
  imageLarge: string;
  game: string;
  attribute?: string; // Cor ou elemento
  marketPrice?: MarketPrice; // Preço de mercado em BRL (MYP Cards)
  sourceUrl?: string;
  setRef?: string;
};

export interface TcgCardProvider {
  gameId: string;
  searchCards(query: string): Promise<CardSearchResult[]>;
  resolveCardById(id: string): Promise<CardSearchResult | null>;
}
```

### 4.2 Provedores Dedicados (`backend/src/tcg/providers/`)
1. **`PokemonProvider`**: Mantém o fluxo atual (PokemonTCG.io + TCGdex + local JP + MYP).
2. **`OnePieceProvider`**:
   - Executa em paralelo:
     - `OPTCG API` (`https://optcgapi.com/api/cards?name=...`)
     - `MYP Cards` (`/onepiece/carta/{nome}`)
   - Faz o merge pelo código do card (`card_code` / `number`) ou nome.
   - Associa a imagem mais nítida e anexa `marketPrice` do MYP em BRL.
3. **`YugiohProvider`**:
   - Executa em paralelo:
     - `YGOPRODeck API` (`https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=...`)
     - `MYP Cards` (`/yugioh/carta/{nome}`)
   - Merge por código Konami / nome.
4. **`MagicProvider`**:
   - `Scryfall API` (`https://api.scryfall.com/cards/search?q=...`) + `MYP Cards` (`/magic/carta/{nome}`).
5. **`LorcanaProvider`**:
   - `Lorcana API` (`https://api.lorcana-api.com/cards/fetch?search=...`) + `MYP Cards` (`/lorcana/carta/{nome}`).
6. **`DigimonProvider`**:
   - `DigimonCard.io` (`https://digimoncard.io/api-public/search.php?n=...`) + `MYP Cards` (`/digimon/carta/{nome}`).
7. **`GenericMypProvider`**:
   - Roteia qualquer um dos outros 18 jogos via `/{game}/carta/{nome}` e `/{game}/precos`.

### 4.3 Cache e Fila de Requisições
- **Cache LRU**: Memória RAM com TTL de 15 minutos indexado por `game:query`.
- **Throttler MYP**: Fila com teto de 50 requisições/minuto já implementada no projeto.
- **Timeout**: `AbortSignal.timeout(4000)` em todas as chamadas HTTP externas.

---

## 5. Arquitetura de Interface (Frontend)

### 5.1 Seletor de TCG no `CardPicker` (`frontend/src/components/CardPicker.tsx`)
1. **Barra de Abas**:
   - Pílulas com ícones para os 8 Top TCGs: `[⚡ Pokémon] [🏴‍☠️ One Piece] [👁️ Yu-Gi-Oh!] [🔮 Magic] [✨ Lorcana] [🦖 Digimon] [🐉 Dragon Ball] [🤖 Gundam]`.
   - Dropdown "Mais TCGs ▾" contendo os outros 18 jogos do catálogo.
2. **Badge de Preço Médio Sugerido**:
   - Quando a carta selecionada possui `marketPrice`, exibe um card com destaque visual:
     - *💡 Cotação Nacional (MYP): Médio R$ 45,00 · Mínimo R$ 38,00*
     - Botão: `[ ✨ Aplicar Preço Médio ]` (atualiza o campo de preço do anúncio).

### 5.2 Formulário do Vendedor (`SellerDashboard.tsx` & `Admin.tsx`)
- Campo `game` selecionado automaticamente a partir da carta escolhida no `CardPicker`.
- Campo de Elemento/Cor adapta suas opções de acordo com `game` usando `GAME_CARD_ATTRIBUTES`.

### 5.3 Navegação e Catálogo Público (`/produtos` e `Home.tsx`)
- Barra de pílulas de TCG no topo da listagem de produtos.
- Parâmetro de busca URL: `/produtos?game=onepiece`.
- Cada card de produto na vitrine exibe sua tag de TCG correspondente.

---

## 6. Estratégia de Testes

1. **Testes de Unidade (`backend/tests/tcgProviders.test.ts`)**:
   - Despacho correto de cada provedor por `gameId`.
   - Normalização e deduplicação de resultados de APIs duplas (OPTCG + MYP, YGOPRODeck + MYP).
   - Extração de `marketPrice` em BRL.
   - Validação de criação de produto com diferentes jogos e cores.
   - Garantia de que produtos Pokémon sem o campo explícito continuam válidos.
2. **Build Verification**:
   - `npm run build` tanto no backend quanto no frontend passando com zero erros de tipo TypeScript.

