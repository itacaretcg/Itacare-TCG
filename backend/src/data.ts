export const CATEGORIES = ['booster', 'single', 'box', 'acessorio'] as const;
export const CARD_TYPES = [
  'grass',
  'fire',
  'water',
  'lightning',
  'psychic',
  'fighting',
  'darkness',
  'metal',
  'colorless',
] as const;
export const PRODUCT_STATUSES = ['ativo', 'pendente', 'inativo'] as const;
// Escala padrão de condição usada em marketplaces de TCG (Near Mint a Danificada).
export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;
export const RARITIES = ['common', 'uncommon', 'rare', 'holo', 'ultra', 'secret'] as const;
export const ORDER_STATUSES = ['pendente', 'confirmado', 'a_caminho', 'entregue', 'cancelado'] as const;

export type Category = (typeof CATEGORIES)[number];
export type CardType = (typeof CARD_TYPES)[number];
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Rarity = (typeof RARITIES)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// Dados iniciais (seed) inseridos quando as coleções estão vazias.
export const seedSellers = [
  { name: 'Vendedor de Itacaré', email: 'itacare@exemplo.com', city: 'Itacaré' },
  { name: 'Costa Cards', email: 'costa@exemplo.com', city: 'Ilhéus' },
  { name: 'Praia & Pokébolas', email: 'praia@exemplo.com', city: 'Itacaré' },
  { name: 'Cacau TCG', email: 'cacau@exemplo.com', city: 'Uruçuca' },
];

type SeedProduct = {
  name: string;
  price: number;
  category: Category;
  type: CardType;
  seller: number; // índice em seedSellers
  description: string;
  status?: ProductStatus;
  condition?: Condition;
  rarity?: Rarity;
  setName?: string;
};

export const seedProducts: SeedProduct[] = [
  { name: 'TCG Booster Pack', price: 90, category: 'booster', type: 'psychic', seller: 0, description: 'Pacote com 10 cartas da coleção mais recente.', rarity: 'rare', setName: 'Maré Alta' },
  { name: 'Single Card Holo', price: 50, category: 'single', type: 'psychic', seller: 1, description: 'Carta holográfica em ótimo estado (NM).', condition: 'NM', rarity: 'holo', setName: 'Maré Alta' },
  { name: 'Single Card Vmax', price: 10, category: 'single', type: 'darkness', seller: 2, description: 'Carta rara Vmax, sem marcas de uso.', condition: 'NM', rarity: 'ultra', setName: 'Eclipse Noturno' },
  { name: 'TCG Box Coleção Especial', price: 35, category: 'box', type: 'psychic', seller: 0, description: 'Box de coleção com cartas promo e boosters.', rarity: 'rare', setName: 'Maré Alta' },
  { name: 'Single Card Água', price: 9, category: 'single', type: 'water', seller: 1, description: 'Carta de tipo Água, condição NM.', condition: 'NM', rarity: 'common', setName: 'Correntes' },
  { name: 'TCG Box Elite Trainer', price: 39, category: 'box', type: 'psychic', seller: 2, description: 'Elite Trainer Box com sleeves e dados.', rarity: 'rare', setName: 'Maré Alta' },
  { name: 'Booster Pack Fogo', price: 15, category: 'booster', type: 'fire', seller: 0, description: 'Pacote temático de cartas de Fogo.', rarity: 'uncommon', setName: 'Fogo de Itacaré' },
  { name: 'Single Card Grama', price: 12, category: 'single', type: 'grass', seller: 3, description: 'Carta de tipo Grama, condição NM.', condition: 'NM', rarity: 'common', setName: 'Correntes' },
  { name: 'Single Card Elétrica', price: 18, category: 'single', type: 'lightning', seller: 3, description: 'Carta elétrica clássica reimpressa.', condition: 'LP', rarity: 'uncommon', setName: 'Correntes' },
  { name: 'Deck Box Praia', price: 25, category: 'acessorio', type: 'colorless', seller: 2, description: 'Porta-deck com estampa de praia.' },
  { name: 'Sleeves Azul Oceano (65un)', price: 29, category: 'acessorio', type: 'water', seller: 1, description: 'Protetores de carta tamanho padrão.' },
  { name: 'Single Card Lutador', price: 14, category: 'single', type: 'fighting', seller: 3, description: 'Carta de tipo Lutador, condição LP.', status: 'pendente', condition: 'LP', rarity: 'uncommon', setName: 'Eclipse Noturno' },
];

export const deliveryOptions = [
  {
    id: 'itacare',
    region: 'Itacaré',
    time: '30 min',
    fee: 10,
    freeAbove: 150,
    description: 'Entrega local por moto ou retirada com o vendedor.',
  },
  {
    id: 'costa',
    region: 'Região & costa da Bahia',
    time: '25 min a 2h (conforme cidade)',
    fee: 16,
    freeAbove: 250,
    description: 'Ilhéus, Uruçuca, Serra Grande e demais cidades da costa.',
  },
];

export const monthlySales = [
  { month: 'jan', value: 320 },
  { month: 'fev', value: 410 },
  { month: 'mar', value: 380 },
  { month: 'abr', value: 520 },
  { month: 'mai', value: 610 },
  { month: 'jun', value: 690 },
];
