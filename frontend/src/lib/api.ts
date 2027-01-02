export const TOP_GAMES = [
  { id: 'pokemon', label: 'Pokémon TCG', icon: '⚡' },
  { id: 'onepiece', label: 'One Piece', icon: '🏴‍☠️' },
  { id: 'yugioh', label: 'Yu-Gi-Oh!', icon: '👁️' },
  { id: 'magic', label: 'Magic: The Gathering', icon: '🔮' },
  { id: 'lorcana', label: 'Disney Lorcana', icon: '✨' },
  { id: 'digimon', label: 'Digimon', icon: '🦖' },
  { id: 'dbsfusion', label: 'Dragon Ball Super', icon: '🐉' },
  { id: 'gundam', label: 'Gundam', icon: '🤖' },
] as const;

export const EXTENDED_GAMES = [
  { id: 'riftbound', label: 'Riftbound' },
  { id: 'dbsmasters', label: 'DBS: Masters' },
  { id: 'swunlimited', label: 'Star Wars: Unlimited' },
  { id: 'swdestiny', label: 'Star Wars: Destiny' },
  { id: 'fab', label: 'Flesh & Blood' },
  { id: 'vanguard', label: 'Cardfight!! Vanguard' },
  { id: 'unionarena', label: 'Union Arena' },
  { id: 'weissschwarz', label: 'Weiss Schwarz' },
  { id: 'grandarchive', label: 'Grand Archive' },
  { id: 'battlescenes', label: 'Battle Scenes' },
  { id: 'hp', label: 'Harry Potter' },
  { id: 'lotr', label: 'Lord of the Rings' },
  { id: 'sorcery', label: 'Sorcery: Contested Realm' },
  { id: 'warlord', label: 'Warlord' },
  { id: 'cyberpunk', label: 'Cyberpunk TCG' },
] as const;

export const GAME_IDS = [
  'pokemon',
  'onepiece',
  'yugioh',
  'magic',
  'lorcana',
  'digimon',
  'dbsfusion',
  'gundam',
  'riftbound',
  'dbsmasters',
  'swunlimited',
  'swdestiny',
  'fab',
  'vanguard',
  'unionarena',
  'weissschwarz',
  'grandarchive',
  'battlescenes',
  'hp',
  'lotr',
  'sorcery',
  'warlord',
  'cyberpunk',
  'universal',
] as const;

export type GameId = (typeof GAME_IDS)[number];

export type GameCardAttributeOption = {
  id: string;
  label: string;
  color?: string;
};

export const GAME_CARD_ATTRIBUTES: Record<string, { label: string; values: GameCardAttributeOption[] }> = {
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
    ],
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
    ],
  },
  yugioh: {
    label: 'Atributo / Tipo',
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
    ],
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
    ],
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
    ],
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
    ],
  },
};

export type Category = 'booster' | 'single' | 'box' | 'acessorio' | 'deck' | 'set';
export type CardType = string;
export type DeckSection = 'pokemon' | 'trainer' | 'energy' | 'other';

export interface DeckItem {
  name: string;
  qty: number;
  section: DeckSection;
  setCode?: string;
  cardNumber?: string;
  imageUrl?: string;
  catalogRef?: string;
  finish?: string;
  isCover?: boolean;
  refPrice?: number;
}

export interface ParsedDeckResult {
  name: string;
  description: string;
  format: string;
  coverImageUrl: string;
  suggestedPrice: number;
  totalCards: number;
  sourceUrl: string;
  items: DeckItem[];
  warnings: string[];
}

export type ProductStatus = 'ativo' | 'pendente' | 'inativo';
export type Condition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'holo' | 'ultra' | 'secret';
export type Language = 'pt' | 'en' | 'jp';
export type CardVariant =
  'normal' | 'reverse_holo' | 'foil' | 'poke_ball' | 'master_ball' | 'dusk_ball' | 'friend_ball' | 'energy_symbol';
export type OrderStatus = 'pendente' | 'confirmado' | 'a_caminho' | 'entregue' | 'cancelado';

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  game?: string;
  category: Category;
  type: string;
  condition: Condition;
  rarity: Rarity;
  cardLanguage: string;
  variant: string;
  setName: string;
  cardNumber: string;
  imageUrl: string;
  imageZoomUrl: string;
  /** Fotos extras do anúncio; a capa continua sendo `imageUrl`. */
  gallery?: string[];
  seller: string;
  sellerId: string;
  sellerIsOfficial: boolean;
  sellerRatingAvg?: number;
  sellerRatingCount?: number;
  stock: number;
  soldCount: number;
  status: ProductStatus;
  createdAt: string;
  missingCards?: string;
  deckFormat?: string;
  deckSourceUrl?: string;
  deckItems?: DeckItem[];
  // Preenchidos sempre que veio do buscador (CardPicker/CatalogPicker) — "mesma carta/produto,
  // vários vendedores". catalogRef vazio (preenchido à mão) = offersCount sempre 1.
  catalogRef: string;
  offersCount: number;
  fromPrice: number;
}

export interface ProductPage {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  facets: { category: Record<string, number>; condition: Record<string, number> };
}

export type AccountType = 'fisica' | 'juridica';

export interface Address {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  state: string;
  zip: string;
}

export interface User {
  id: string;
  name: string;
  nickname: string;
  email: string;
  role: 'user' | 'admin';
  city: string;
  phone: string;
  birthDate: string | null;
  bio: string;
  avatarUrl: string;
  accountType: AccountType;
  cpf: string;
  cnpj: string;
  companyName: string;
  address: Address;
  isAuctioneer?: boolean;
  isSeller?: boolean;
  sellerProductCount?: number;
  createdAt: string;
}

export type PokemonEditionSummary = {
  id: string;
  name: string;
  namePt: string | null;
  nameEn: string | null;
  code: string;
  totalCards: number | null;
  releaseDate?: string | null;
  editionId?: number;
  setRef: string;
  logoUrl?: string | null;
  symbolUrl?: string | null;
  game?: string;
};

export type SubGameOption = {
  id: string;
  name: string;
  badge?: string;
  bannerUrl?: string;
  bannerPosition?: string;
};

export type TcgShowcaseItem = {
  id: string;
  name: string;
  badge?: string;
  icon: string;
  bannerUrl: string;
  description: string;
  accentColor: string;
  bannerPosition?: string;
  subGames?: SubGameOption[];
};

export const TCG_SHOWCASE: TcgShowcaseItem[] = [
  {
    id: 'pokemon',
    name: 'Pokémon TCG',
    badge: 'Mais popular',
    icon: '⚡',
    bannerUrl: '/games/pokemon.webp',
    description: 'Cartas avulsas, boosters e coleções completas da franquia mais amada.',
    accentColor: '#F59E0B',
    bannerPosition: 'center 60%',
  },
  {
    id: 'onepiece',
    name: 'One Piece Card Game',
    badge: 'Em alta',
    icon: '🏴‍☠️',
    bannerUrl: '/games/onepiece.jpeg',
    description: 'Embarque na Grand Line com os líderes e piratas do universo de Eiichiro Oda.',
    accentColor: '#EF4444',
    bannerPosition: 'center 18%',
  },
  {
    id: 'yugioh',
    name: 'Yu-Gi-Oh!',
    badge: 'Duelos Lendários',
    icon: '👁️',
    bannerUrl: '/games/yugioh.jpg',
    description: 'Invoque monstros, ative mágicas e armadilhas no auge da emoção dos duelos.',
    accentColor: '#A855F7',
    bannerPosition: 'center 12%',
  },
  {
    id: 'magic',
    name: 'Magic: The Gathering',
    badge: 'Clássico',
    icon: '🔮',
    bannerUrl: '/games/magic.jpg',
    description: 'O pioneiro dos card games com multiversos, planeswalkers e estratégias profundas.',
    accentColor: '#3B82F6',
  },
  {
    id: 'lorcana',
    name: 'Disney Lorcana',
    badge: 'Colecionável',
    icon: '✨',
    bannerUrl: '/games/lorcana.webp',
    description: 'Convoque os glimmers dos seus personagens favoritos da Disney.',
    accentColor: '#8B5CF6',
  },
  {
    id: 'digimon',
    name: 'Digimon Card Game',
    badge: 'Evolução',
    icon: '🦖',
    bannerUrl: '/games/digimon.jpg',
    description: 'Evolua seus Digimons da fase bebê até Mega com o medidor de memória.',
    accentColor: '#06B6D4',
  },
  {
    id: 'dbsfusion',
    name: 'Dragon Ball Super',
    badge: 'Anime TCG',
    icon: '🐉',
    bannerUrl: '/games/dbsfusion.jpg',
    description: 'Batalhas épicas e despertamentos com Goku, Vegeta e os guerreiros Z.',
    accentColor: '#F97316',
    bannerPosition: 'center 30%',
    subGames: [
      { id: 'dbsfusion', name: 'Fusion World', badge: 'Fusion World', bannerUrl: '/games/dbsfusion.jpg', bannerPosition: 'center 30%' },
      { id: 'dbsmasters', name: 'Masters', badge: 'Masters', bannerUrl: '/games/dbsmasters.jpg', bannerPosition: 'center 35%' },
    ],
  },
  {
    id: 'gundam',
    name: 'Gundam Card Game',
    badge: 'Mobile Suit',
    icon: '🤖',
    bannerUrl: '/games/gundam.jpg',
    description: 'Pilote os mobile suits mais poderosos na mais nova arena estratégica.',
    accentColor: '#10B981',
  },
  {
    id: 'riftbound',
    name: 'Riftbound',
    badge: 'Novidade',
    icon: '⚡',
    bannerUrl: '/games/riftbound.jpg',
    description: 'Desbrave fendas dimensionais com arte vibrante e mecânicas modernas.',
    accentColor: '#14B8A6',
    bannerPosition: 'center 15%',
  },
  {
    id: 'swunlimited',
    name: 'Star Wars',
    badge: 'Galáxia',
    icon: '🌌',
    bannerUrl: '/games/swunlimited.png',
    description: 'Comande frotas e líderes icônicos em arenas espaciais e terrestres.',
    accentColor: '#6366F1',
    bannerPosition: 'center 20%',
    subGames: [
      { id: 'swunlimited', name: 'Unlimited', badge: 'Unlimited', bannerUrl: '/games/swunlimited.png', bannerPosition: 'center 20%' },
      { id: 'swdestiny', name: 'Destiny', badge: 'Destiny', bannerUrl: '/games/swdestiny.png', bannerPosition: 'center 20%' },
    ],
  },
  {
    id: 'fab',
    name: 'Flesh and Blood',
    badge: 'Competitivo',
    icon: '⚔️',
    bannerUrl: '/games/fab.png',
    description: 'Combates 1v1 intensos empunhando heróis, armas e equipamentos refinados.',
    accentColor: '#EC4899',
    bannerPosition: 'center 10%',
  },
  {
    id: 'vanguard',
    name: 'Cardfight!! Vanguard',
    badge: 'Stand Up',
    icon: '🛡️',
    bannerUrl: '/games/vanguard.jpg',
    description: 'Lidere seus cavaleiros e dragões no planeta Cray rumo à vitória.',
    accentColor: '#2563EB',
  },
  {
    id: 'unionarena',
    name: 'Union Arena',
    badge: 'Anime Crossover',
    icon: '🌟',
    bannerUrl: '/games/unionarena.jpg',
    description: 'O crossover definitivo reunindo Bleach, Hunter x Hunter, JJK e muito mais.',
    accentColor: '#D97706',
  },
  {
    id: 'weissschwarz',
    name: 'Weiss Schwarz',
    badge: 'Anime & Games',
    icon: '🎭',
    bannerUrl: '/games/weissschwarz.jpg',
    description: 'Duelos teatrais com as franquias de animes e jogos japoneses mais aclamadas.',
    accentColor: '#0284C7',
  },
  {
    id: 'grandarchive',
    name: 'Grand Archive TCG',
    badge: 'Anime TCG',
    icon: '📜',
    bannerUrl: '/games/grandarchive.jpg',
    description: 'Mecânicas ocidentais refinadas com estética oriental e classes de heróis.',
    accentColor: '#059669',
  },
  {
    id: 'battlescenes',
    name: 'Battle Scenes',
    badge: 'Marvel Copag',
    icon: '💥',
    bannerUrl: '/games/battlescenes.jpg',
    description: 'O clássico TCG brasileiro com os maiores heróis e vilões do Universo Marvel.',
    accentColor: '#DC2626',
  },
  {
    id: 'hp',
    name: 'Harry Potter TCG',
    badge: 'Magia',
    icon: '🧙‍♂️',
    bannerUrl: '/games/hp.jpg',
    description: 'Lance feitiços, invoque criaturas e estude em Hogwarts no clássico TCG.',
    accentColor: '#7C3AED',
  },
  {
    id: 'lotr',
    name: 'Lord of the Rings',
    badge: 'Terra Média',
    icon: '💍',
    bannerUrl: '/games/lotr.jpg',
    description: 'A jornada do Um Anel através da Terra Média com a Sociedade do Anel.',
    accentColor: '#B45309',
  },
  {
    id: 'sorcery',
    name: 'Sorcery: Contested Realm',
    badge: 'Old School',
    icon: '🧙',
    bannerUrl: '/games/sorcery.jpg',
    description: 'TCG de fantasia tradicional com artes 100% manuais em tinta e grid tático.',
    accentColor: '#4338CA',
  },
  {
    id: 'warlord',
    name: 'Warlord: Saga of the Storm',
    badge: 'Estratégia d20',
    icon: '🗡️',
    bannerUrl: '/games/warlord.jpg',
    description: 'Comande seu exército nas fileiras de batalha usando o sistema clássico d20.',
    accentColor: '#9333EA',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk TCG',
    badge: 'Sci-Fi',
    icon: '💻',
    bannerUrl: '/games/cyberpunk.jpg',
    description: 'Corporações contra hackers nas sombras de metrópoles futuristas.',
    accentColor: '#06B6D4',
  },
];

export type EditionPriceEstimate = {
  editionId: number;
  editionCode: string;
  name: string;
  currency: string;
  week: string;
  totalCards: number;
  setValue: number;
  changeWeekPct?: number;
};

export class ApiError extends Error {
  // `body`: o JSON de erro inteiro, pra rotas que devolvem mais que a mensagem (ex.: pendingOrderId do cupom).
  constructor(message: string, public status: number, public body: Record<string, unknown> = {}) {
    super(message);
  }
}

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export const PIX_KEY_TYPE_LABEL: Record<PixKeyType, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  email: 'E-mail',
  phone: 'Telefone',
  random: 'Chave aleatória',
};

export interface AdminSeller {
  id: string;
  name: string;
  email: string;
  city: string;
  createdAt: string;
  products: number;
  totalProducts?: number;
  isOfficial: boolean;
  commissionRatePercent: number;
  customCommissionRate?: number | null;
  isCustomCommission?: boolean;
  logoUrl: string;
  hasCustomLogo?: boolean;
}

export interface PublicSeller {
  id: string;
  name: string;
  city?: string;
  state?: string;
  bio?: string;
  isOfficial?: boolean;
  logoUrl?: string;
  ratingAvg?: number;
  ratingCount?: number;
  createdAt?: string;
  productCount?: number;
  totalSold?: number;
  games?: string[];
}

export interface Seller {
  id: string;
  name: string;
  email: string;
  city: string;
  state: string;
  bio: string;
  createdAt: string;
  isOfficial: boolean;
  pixKey: string;
  pixKeyType: PixKeyType;
  whatsapp?: string;
  logoUrl: string;
  balancePending: number;
  balanceAvailable: number;
  feeUnitsSold: number;
  ratingAvg: number;
  ratingCount: number;
  shippingRatingAvg: number;
  packagingRatingAvg: number;
  accuracyRatingAvg: number;
  detailedRatingCount: number;
  mypUsername?: string | null;
  mypLastSyncedAt?: string | null;
  mpConnected?: boolean;
}

export type MypSyncState = 'arquivado' | 'publicado' | 'alterado' | 'removido_myp';

export interface MypArchivedItem {
  id: string;
  seller: string;
  mypUsername: string;
  mypStockKey: string;
  mypProductId: string;
  mypCardCode: string;
  mypUrl: string;
  game: GameId;
  name: string;
  originalName: string;
  setName: string;
  editionCode: string;
  cardNumber: string;
  condition: Condition;
  cardLanguage: '' | Language;
  variant: CardVariant;
  imageUrl: string;
  imageZoomUrl: string;
  catalogRef: string;
  mypPrice: number;
  mypStock: number;
  customPrice: number;
  customStock: number;
  syncState: MypSyncState;
  publishedProductId: string | null;
  publishedPrice: number | null;
  publishedStock: number | null;
  soldOutInStore?: boolean;
  inactiveInStore?: boolean;
  soldPendingMypQty?: number;
  lastSeenAt: string;
}

export interface MypArchiveSummary {
  total: number;
  totalOnMyp?: number;
  inStore?: number;
  baixarMyp?: number;
  arquivado: number;
  publicado: number;
  alterado: number;
  removido_myp: number;
  totalValue: number;
  games: { game: GameId; count: number }[];
}

export interface MypArchiveResponse {
  mypUsername: string | null;
  lastSyncedAt: string | null;
  summary: MypArchiveSummary;
  items: MypArchivedItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface MypSyncSummary {
  mypUsername: string;
  totalFound: number;
  jaNaLoja?: number;
  novas: number;
  alteradas: number;
  iguais: number;
  removidas: number;
  newStockUnits?: number;
  skippedNonSingles: number;
  skippedNoImage: number;
  games: { game: GameId; count: number }[];
}

export type MypSyncEvent =
  | { type: 'start'; mypUsername: string; games: GameId[] }
  | { type: 'progress'; game: GameId; page: number; foundCount: number }
  | { type: 'game_done'; game: GameId; count: number }
  | { type: 'done'; summary: MypSyncSummary }
  | { type: 'error'; message: string };

export interface MypPublishResult {
  publishedCount: number;
  updatedCount: number;
  skippedCount: number;
  remainingCount: number;
  errors: { itemId: string; name: string; message: string }[];
}

export interface Review {
  id: string;
  seller: string;
  order: string;
  buyer: string;
  buyerName: string;
  stars: number;
  shippingStars: number;
  packagingStars: number;
  accuracyStars: number;
  comment: string;
  createdAt: string;
}

export interface ReviewPage {
  items: Review[];
  total: number;
  pages: number;
}

export interface SellerCommission {
  ratePercent: number;
  isCustom?: boolean;
  unitsSold: number;
  nextTierAt: number | null;
  nextRatePercent: number | null;
  balancePending: number;
  balanceAvailable: number;
}

export type WithdrawalStatus = 'pendente' | 'pago' | 'recusado';

export interface CommissionLedgerEntry {
  id: string;
  seller: string;
  sellerId: string;
  order: string;
  product: string | null;
  productName: string;
  category: Category;
  qty: number;
  grossAmount: number;
  ratePercent: number;
  commissionAmount: number;
  createdAt: string;
}

export interface WithdrawalRequest {
  id: string;
  seller: string;
  sellerId?: string;
  amount: number;
  pixKey: string;
  pixKeyType: PixKeyType;
  status: WithdrawalStatus;
  note: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface SellerStorefront extends Seller {
  products: Product[];
  totalSold: number;
}

export interface DeliveryOption {
  id: string;
  region: string;
  time: string;
  fee: number;
  freeAbove?: number | null;
  description: string;
  quotedByCep: boolean;
}

export interface DeliveryQuote {
  fee: number;
  days: number | null;
  estimated: boolean;
}

export type CouponType = 'percentual' | 'fixo' | 'frete_gratis';

export interface CouponInput {
  code: string;
  type: CouponType;
  value: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  minOrderValue: number;
  usageLimit: number | null;
  usageLimitPerUser: number | null;
  note: string;
}

export interface Coupon extends CouponInput {
  id: string;
  uses: number;
  totalDiscount: number;
  createdAt: string;
}

export interface CouponPreview {
  code: string;
  type: CouponType;
  itemsDiscount: number;
  shippingDiscount: number;
  discount: number;
  partial: boolean;
}

export interface Partner {
  id: string;
  name: string;
  imageUrl: string;
  url: string;
}

export interface AdminSettings {
  deliveryOptions: DeliveryOption[];
  partners: Partner[];
  contactEmail: string;
  contactWhatsapp: string;
  city: string;
  instagramUrl: string;
  whatsappCommunityUrl: string;
  melhorEnvioToken: string;
  melhorEnvioSandbox: boolean;
  originZip: string;
  originName: string;
  originDocument: string;
  originPhone: string;
  originEmail: string;
  originStreet: string;
  originNumber: string;
  originComplement: string;
  originNeighborhood: string;
  originCity: string;
  originState: string;
  pickupAddress?: string;
  pickupInstructions?: string;
  minOrderSubtotal?: number;
}

export interface AdminSettingsInput {
  deliveryOptions: (Omit<DeliveryOption, 'freeAbove'> & { freeAbove?: number | null })[];
  partners: Partner[];
  contactEmail: string;
  contactWhatsapp: string;
  city: string;
  instagramUrl: string;
  whatsappCommunityUrl: string;
  melhorEnvioToken: string;
  melhorEnvioSandbox: boolean;
  originZip: string;
  originName: string;
  originDocument: string;
  originPhone: string;
  originEmail: string;
  originStreet: string;
  originNumber: string;
  originComplement: string;
  originNeighborhood: string;
  originCity: string;
  originState: string;
  pickupAddress?: string;
  pickupInstructions?: string;
  minOrderSubtotal?: number;
}

export interface AdminStats {
  totals: { revenue: number; orders: number; users: number; pendingProducts: number };
  months: string[];
  salesSeries: number[];
  ordersSeries: number[];
  usersSeries: number[];
}

export interface AnalyticsDayPoint {
  day: string;
  views: number;
  visitors: number;
}

export interface AnalyticsGameBreakdown {
  game: string;
  revenue: number;
  count: number;
}

export interface AnalyticsSummary {
  range: { days: number; start: string; end: string };
  totals: { views: number; uniqueVisitors: number };
  series: AnalyticsDayPoint[];
  topPages: { path: string; views: number }[];
  platform: {
    totalUsers: number;
    newUsers: number;
    activeUsers: number;
    revenue: {
      total: number;
      orders: number;
      avgTicket: number;
      byGame: AnalyticsGameBreakdown[];
    };
  };
}

export interface AdminUser {
  id: string;
  name: string;
  nickname: string;
  email: string;
  role: 'user' | 'admin';
  city: string;
  createdAt: string;
  avatarUrl: string;
  orders: number;
}

export interface OrderItem {
  product: string;
  name: string;
  price: number;
  qty: number;
  seller: string;
  sellerName: string;
  category?: Category;
  cardNumber?: string;
  setName?: string;
  imageUrl?: string;
  imageZoomUrl?: string;
  rarity?: string;
  condition?: string;
  game?: string;
}

export type PaymentMethod = 'mercadopago' | 'pix_direto';
export type PaymentStatus = 'pendente' | 'pago' | 'falhou';

export interface PaymentGroup {
  seller: string;
  sellerName: string;
  sellerLogoUrl?: string;
  sellerWhatsapp?: string;
  method: PaymentMethod;
  subtotal: number;
  deliveryShare: number;
  discount?: number;
  amount: number;
  status: PaymentStatus;
  mpInitPoint?: string;
  pixPayload?: string;
  pixQrDataUrl?: string;
  mpPixQrCode?: string;
  mpPixQrDataUrl?: string;
  mpPixExpiresAt?: string;
  paidAt?: string;
  buyerMarkedPaidAt?: string;
  trackingCode?: string;
  labelUrl?: string;
  melhorEnvioId?: string;
  shippedAt?: string;
  postedAt?: string;
  deliveredAt?: string;
}

export interface AdminUserInput {
  name: string;
  nickname: string;
  city: string;
  phone: string;
  role: 'user' | 'admin';
}

export interface AdminUserDetail {
  user: AdminUser & { phone: string };
  orders: Order[];
  seller: { id: string; name: string; isOfficial: boolean } | null;
}

export interface ManualSaleInput {
  customerName: string;
  customerContact: string;
  status: OrderStatus;
  notes: string;
  items: { productId: string; qty: number; price?: number }[];
}

export interface AdminProductInput {
  game?: string;
  name: string;
  description: string;
  price: number;
  category: Category;
  type: CardType;
  condition: Condition;
  rarity: Rarity;
  setName: string;
  cardNumber: string;
  imageUrl: string;
  imageZoomUrl: string;
  gallery?: string[];
  catalogRef: string;
  stock: number;
  seller?: string;
  status: ProductStatus;
  missingCards?: string;
  deckFormat?: string;
  deckSourceUrl?: string;
  deckItems?: DeckItem[];
}

export interface SellerProductInput {
  game?: string;
  name: string;
  description: string;
  price: number;
  category: Category;
  type: CardType;
  condition: Condition;
  rarity: Rarity;
  // Opcionais de verdade: o backend já tem default pra quem não manda (ver zod em index.ts) —
  // exigir aqui quebraria todo formulário que ainda não foi atualizado pra escolher os dois.
  cardLanguage?: string;
  variant?: string;
  setName: string;
  cardNumber: string;
  imageUrl: string;
  imageZoomUrl: string;
  gallery?: string[];
  catalogRef: string;
  stock: number;
  missingCards?: string;
  deckFormat?: string;
  deckSourceUrl?: string;
  deckItems?: DeckItem[];
}

export interface BulkCreateResult {
  created: Product[];
  errors: { index: number; message: string }[];
}

// Ficha de "mesma carta, vários vendedores" (GET /api/products/offers/:catalogRef) — number e
// rarity só existem quando refType é 'card' (produto lacrado não tem número/raridade).
export interface ReferenceData {
  name: string;
  imageUrl: string;
  imageZoomUrl: string;
  setName: string;
  number?: string;
  rarity?: string;
  artist?: string;
  sourceUrl?: string;
  sourceLabel?: string;
  setRef?: string;
  refType: 'card' | 'sealed';
  game?: string;
}

export interface CardHit {
  id: string;
  name: string;
  set: string;
  number: string;
  rarity: Rarity;
  artist: string;
  imageUrl: string;
  imageLarge: string;
  setRef?: string;
  game?: string;
  sourceUrl?: string;
  marketPrice?: { min: number; avg: number; currency: 'BRL' };
}

export interface CardSearchPage {
  items: CardHit[];
  total: number;
  hasMore: boolean;
}

export interface CardSetPage {
  setName: string | null;
  items: CardHit[];
  total: number;
  hasMore: boolean;
}

export interface CatalogHit {
  id: string;
  name: string;
  setName: string;
  imageUrl: string;
  imageZoomUrl: string;
  sourceUrl: string;
}

export interface CatalogSearchPage {
  items: CatalogHit[];
  total: number;
  hasMore: boolean;
}

export interface Order {
  id: string;
  channel: 'online' | 'manual';
  buyer?: string | { id: string; name: string; email: string } | null;
  customerName: string;
  customerContact: string;
  items: OrderItem[];
  deliveryId: string;
  deliveryRegion: string;
  deliveryFee: number;
  subtotal: number;
  total: number;
  status: OrderStatus;
  notes: string;
  createdAt: string;
  paymentGroups: PaymentGroup[];
  pendingReviewCount?: number;
  couponCode?: string;
  couponDiscount?: number;
}

export interface SellerOrder {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: OrderStatus;
  notes: string;
  deliveryRegion: string;
  buyer: {
    name: string;
    phone: string;
    email: string;
    address: {
      street: string;
      number: string;
      complement: string;
      neighborhood: string;
      city: string;
      state: string;
      zip: string;
    } | null;
  } | null;
  items: {
    product?: string;
    name: string;
    qty: number;
    price: number;
    cardNumber?: string;
    setName?: string;
    imageUrl?: string;
    imageZoomUrl?: string;
    category?: Category;
    rarity?: string;
    condition?: string;
    game?: string;
  }[];
  group: {
    method: PaymentMethod;
    status: PaymentStatus;
    amount: number;
    paidAt: string | null;
    buyerMarkedPaidAt: string | null;
    trackingCode: string | null;
    labelUrl: string | null;
    melhorEnvioId: string | null;
    postedAt: string | null;
    deliveredAt: string | null;
    cancelConfirmedAt?: string | null;
  };
}

export interface SellerOrdersResponse {
  orders: SellerOrder[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  stats: {
    validCount: number;
    totalSalesValue: number;
    paidSalesValue: number;
    pendingSalesValue: number;
    pendingActionCount: number;
    totalOrders?: number;
    byStatus?: Record<OrderStatus, number>;
  };
}

export interface Meta {
  categories: Category[];
  types: CardType[];
  conditions: Condition[];
  rarities: Rarity[];
}

export type NotificationStatus = 'ativa' | 'arquivada' | 'excluida';

export interface AppNotification {
  id: string;
  icon: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  status: NotificationStatus;
  createdAt: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * No `npm run start:dev`, o front costuma subir alguns segundos antes da API terminar de
 * conectar no banco — as primeiras chamadas cairiam com "falha de conexão" mesmo sem nenhum
 * erro de verdade. Duas coisas acontecem quando a API está fora do ar: ou `fetch()` rejeita
 * (recusa de conexão direta), ou — no `start:dev`, por causa do proxy do Vite — ele devolve uma
 * resposta 500 em texto puro (nunca JSON) porque o proxy não conseguiu alcançar a API. Como toda
 * resposta de verdade da nossa API é sempre JSON (sucesso ou erro), uma resposta não-JSON também
 * conta como "sem conexão" e é tratada igual. Só GET é repetido sozinho: é seguro tentar de novo
 * mesmo sem saber se a 1ª tentativa chegou a sair da máquina — ações que mudam dado (POST/PATCH/
 * DELETE) nunca são repetidas sem o usuário mandar de novo, pra não duplicar um pedido.
 */
const API_BASE = ((import.meta as unknown as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? '').replace(/\/+$/, '') || '/api';

/**
 * Logo de parceiro enviada pelo admin às vezes vem num canvas enorme com a marca
 * de verdade só numa fatia pequena no meio (ex.: PNG 8334x8334 com a logo ocupando
 * 20% da altura) — aparece minúscula dentro do card. Recorta a margem em branco/
 * transparente on-the-fly via Cloudinary (c_limit evita estourar o teto de 25MP do
 * transform em arquivos muito grandes antes do trim). Sem efeito em URLs que não
 * são do Cloudinary.
 */
export function trimLogoUrl(url: string): string {
  const marker = '/image/upload/';
  if (!url.includes('res.cloudinary.com') || !url.includes(marker)) return url;
  return url.replace(marker, `${marker}w_2000,c_limit/e_trim/`);
}

/**
 * Foto de carta/produto enviada pelo vendedor sai do upload sem nenhuma transformação (ao
 * contrário de avatar/logo, que já são comprimidos no servidor) — a mesma imagem de alguns MB do
 * celular do lojista carrega inteira em cada card da grade do catálogo. Gera uma versão leve
 * on-the-fly via Cloudinary; o zoom continua usando a URL original (`imageZoomUrl`) quando ela
 * existe. 800px (não 400 — a imagem principal da página de produto reaproveita essa mesma
 * miniatura em tamanho maior) com `c_limit` pra nunca esticar uma foto menor que isso. Sem efeito
 * em URLs que não são do Cloudinary (carta do catálogo oficial, cujas imagens já vêm de outro CDN).
 */
export function thumbUrl(url: string): string {
  const marker = '/image/upload/';
  if (!url.includes('res.cloudinary.com') || !url.includes(marker)) return url;
  return url.replace(marker, `${marker}w_800,c_limit,q_auto,f_auto/`);
}

const PUBLIC_GET_CACHE_LONG = [
  '/site',
  '/delivery',
  '/partners',
  '/stats',
  '/meta',
  '/sellers',
  '/cards/games',
];
const PUBLIC_GET_CACHE_SHORT = [
  '/products/featured',
  '/products/latest',
  '/products?',
  '/sets',
  '/auctions',
];
const getResponseCache = new Map<string, { expiresAt: number; data: unknown }>();
const inFlightGets = new Map<string, Promise<unknown>>();

function getCacheTtlMs(path: string): number {
  if (path.startsWith('/sellers/me') || path.startsWith('/orders') || path.startsWith('/admin') || path.startsWith('/auth')) {
    return 0;
  }
  if (PUBLIC_GET_CACHE_LONG.some((p) => path === p || path.startsWith(`${p}?`))) return 180_000;
  if (PUBLIC_GET_CACHE_SHORT.some((p) => path === p || path.startsWith(p))) return 30_000;
  return 0;
}

async function fetchWithRetry<T>(path: string, init?: RequestInit, attempt = 0): Promise<T> {
  const isGet = !init?.method || init.method === 'GET';
  const retryOrFail = async (): Promise<T> => {
    // ~12s de fôlego no total (500ms, 1s, 1.5s ... até 3s por tentativa) — cobre o tempo comum
    // de a API conectar no MongoDB Atlas ao subir.
    if (isGet && attempt < 6) {
      await sleep(Math.min(3000, 500 * (attempt + 1)));
      return fetchWithRetry<T>(path, init, attempt + 1);
    }
    throw new ApiError('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.', 0);
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      ...init,
    });
  } catch {
    return retryOrFail();
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  if (!res.ok && !isJson) return retryOrFail();
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.message ?? 'Erro ao comunicar com o servidor', res.status, body);
  }
  return res.json() as Promise<T>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isGet = !init?.method || init.method === 'GET';
  if (!isGet) {
    // Qualquer mutação invalida o cache público de leitura pra refletir alterações na hora
    getResponseCache.clear();
    return fetchWithRetry<T>(path, init);
  }

  const ttl = getCacheTtlMs(path);
  if (ttl > 0) {
    const hit = getResponseCache.get(path);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data as T;
    }
  }

  const existing = inFlightGets.get(path);
  if (existing) return existing as Promise<T>;

  const p = fetchWithRetry<T>(path, init)
    .then((data) => {
      if (ttl > 0) {
        if (getResponseCache.size >= 150) {
          const oldest = getResponseCache.keys().next().value;
          if (oldest) getResponseCache.delete(oldest);
        }
        getResponseCache.set(path, { expiresAt: Date.now() + ttl, data });
      }
      return data;
    })
    .finally(() => {
      inFlightGets.delete(path);
    });

  inFlightGets.set(path, p);
  return p;
}

const qs = (params: Record<string, string | number | (string | number)[] | undefined>) => {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue;
    if (Array.isArray(v)) {
      for (const item of v) usp.append(k, String(item));
    } else {
      usp.set(k, String(v));
    }
  }
  return usp.toString();
};

export const api = {
  // Conta
  me: () => request<{ user: User | null }>('/auth/me'),
  login: (data: { email: string; password: string }) =>
    request<{ user: User }>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: { name: string; email: string; password: string }) =>
    request<{ user: User }>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),
  updateProfile: (
    data: {
      name: string;
      nickname: string;
      city: string;
      phone: string;
      birthDate: string;
      bio: string;
      accountType: AccountType;
      cpf: string;
      cnpj: string;
      companyName: string;
      address: Address;
    },
  ) => request<{ user: User }>('/auth/me', { method: 'PATCH', body: JSON.stringify(data) }),
  deleteAccount: (password: string) =>
    request<{ ok: true }>('/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) }),
  cardSearch: (q: string, page = 1, pageSize = 40, game = 'pokemon') =>
    request<CardSearchPage>(`/cards/search?q=${encodeURIComponent(q)}&page=${page}&pageSize=${pageSize}&game=${encodeURIComponent(game)}`),
  cardsBySet: (setRef: string, page = 1, pageSize = 60) =>
    request<CardSetPage>(`/cards/set/${encodeURIComponent(setRef)}?page=${page}&pageSize=${pageSize}`),
  searchSets: (q = '', game = 'pokemon') =>
    request<{ items: PokemonEditionSummary[]; total: number }>(`/cards/sets?q=${encodeURIComponent(q)}&game=${encodeURIComponent(game)}`),
  getSetEstimate: (editionId: number) =>
    request<EditionPriceEstimate>(`/cards/sets/${editionId}/estimate`),
  catalogSearch: (q: string, page = 1, pageSize = 40) =>
    request<CatalogSearchPage>(`/catalog/search?q=${encodeURIComponent(q)}&page=${page}&pageSize=${pageSize}`),
  uploadImage: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${API_BASE}/uploads/image`, { method: 'POST', body: form, credentials: 'include' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.message ?? 'Não foi possível enviar a imagem', res.status);
    return body as { url: string };
  },
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    // Upload multipart: não passa pelo request() genérico, que sempre monta JSON.
    const res = await fetch(`${API_BASE}/uploads/avatar`, { method: 'POST', body: form, credentials: 'include' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.message ?? 'Não foi possível enviar a imagem', res.status);
    return body as { url: string };
  },
  updateAvatar: (avatarUrl: string) =>
    request<{ user: User }>('/auth/me/avatar', { method: 'PATCH', body: JSON.stringify({ avatarUrl }) }),
  changePassword: (data: { current: string; next: string }) =>
    request<{ ok: true }>('/auth/me/password', { method: 'POST', body: JSON.stringify(data) }),
  forgotPassword: (email: string) =>
    request<{ ok: true }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token: string, password: string) =>
    request<{ user: User }>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }),

  // Catálogo
  meta: () => request<Meta>('/meta'),
  stats: () => request<{ products: number; sellers: number; orders?: number; games?: number }>('/stats'),
  products: (params: Record<string, string | number | (string | number)[] | undefined> = {}) =>
    request<ProductPage>(`/products?${qs(params)}`),
  featured: () => request<Product[]>('/products/featured'),
  latest: () => request<Product[]>('/products/latest'),
  product: (id: string) => request<Product>(`/products/${id}`),
  productOffers: (
    catalogRef: string,
    filters?: { condition?: string; cardLanguage?: string; variant?: string; minStock?: number; minRating?: number },
  ) =>
    request<{ reference: ReferenceData | null; offers: Product[] }>(
      `/products/offers/${encodeURIComponent(catalogRef)}${filters ? `?${qs(filters)}` : ''}`,
    ),
  site: () => request<{ contactEmail: string; contactWhatsapp: string; city: string; instagramUrl: string; whatsappCommunityUrl: string; pickupAddress?: string; pickupInstructions?: string; minOrderSubtotal?: number }>('/site'),
  partners: () => request<Partner[]>('/partners'),
  delivery: () => request<DeliveryOption[]>('/delivery'),
  deliveryQuote: (deliveryId: string, zip: string, items: { category: string; qty: number }[]) =>
    request<DeliveryQuote>('/delivery/quote', { method: 'POST', body: JSON.stringify({ deliveryId, zip, items }) }),

  // Vendedores / loja
  sellers: (params?: { q?: string; game?: string; sort?: string }) => {
    const query = params ? qs(params as Record<string, string | undefined>) : '';
    return request<PublicSeller[]>(`/sellers${query ? `?${query}` : ''}`);
  },
  registerSeller: (data: { city: string; state?: string; bio?: string; pixKey?: string; pixKeyType?: PixKeyType; whatsapp?: string }) =>
    request<Seller>('/sellers', { method: 'POST', body: JSON.stringify(data) }),
  mySeller: () => request<Seller>('/sellers/me'),
  updateMySeller: (data: { name?: string; city?: string; state?: string; bio?: string; pixKey?: string; pixKeyType?: PixKeyType; whatsapp?: string }) =>
    request<Seller>('/sellers/me', { method: 'PATCH', body: JSON.stringify(data) }),
  sellerStorefront: (id: string) => request<SellerStorefront>(`/sellers/${id}`),
  sellerReviews: (id: string, page = 1) => request<ReviewPage>(`/sellers/${id}/reviews?page=${page}`),
  sellerEditions: (sellerId: string) => request<{ setName: string; count: number }[]>(`/sellers/${sellerId}/editions`),
  orderReviews: (orderId: string) => request<Review[]>(`/orders/${orderId}/reviews`),
  submitReview: (orderId: string, data: { seller: string; shippingStars: number; packagingStars: number; accuracyStars: number; comment?: string }) =>
    request<Review>(`/orders/${orderId}/reviews`, { method: 'POST', body: JSON.stringify(data) }),
  uploadSellerLogo: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${API_BASE}/uploads/seller-logo`, { method: 'POST', body: form, credentials: 'include' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.message ?? 'Não foi possível enviar a imagem', res.status);
    return body as { url: string };
  },
  updateSellerLogo: (logoUrl: string) =>
    request<Seller>('/sellers/me/logo', { method: 'PATCH', body: JSON.stringify({ logoUrl }) }),
  mySellerCommission: () => request<SellerCommission>('/sellers/me/commission'),
  myMonthlyQuota: () => request<{ isExempt: boolean; count: number; limit: number; remaining: number }>('/sellers/me/monthly-quota'),
  requestWithdrawal: (amount: number) =>
    request<WithdrawalRequest>('/sellers/me/withdrawals', { method: 'POST', body: JSON.stringify({ amount }) }),
  myWithdrawals: () => request<WithdrawalRequest[]>('/sellers/me/withdrawals'),
  mySales: (page = 1, limit = 10, status?: OrderStatus | 'all') => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (status && status !== 'all') qs.set('status', status);
    return request<SellerOrdersResponse>(`/sellers/me/orders?${qs.toString()}`);
  },
  confirmPixReceived: (orderId: string) =>
    request<{ ok: true }>(`/orders/${orderId}/payment-groups/paid`, { method: 'PATCH' }),
  confirmSellerCancel: (orderId: string) =>
    request<{ ok: true }>(`/orders/${orderId}/payment-groups/confirm-cancel`, { method: 'PATCH' }),
  updateSellerOrderStatus: (orderId: string, status: 'confirmado' | 'a_caminho' | 'entregue' | 'cancelado') =>
    request<{ ok: true; status: OrderStatus }>(`/orders/${orderId}/seller-status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  confirmPosted: (orderId: string, trackingCode?: string) =>
    request<{ ok: true }>(`/orders/${orderId}/payment-groups/posted`, {
      method: 'PATCH',
      body: JSON.stringify(trackingCode ? { trackingCode } : {}),
    }),
  confirmSellerDelivered: (orderId: string) =>
    request<{ ok: true }>(`/orders/${orderId}/payment-groups/delivered`, { method: 'PATCH' }),
  myLabelUrl: (orderId: string) =>
    request<{ labelUrl: string }>(`/orders/${orderId}/payment-groups/label-url`, { method: 'POST' }),
  markPaidByBuyer: (orderId: string, seller: string) =>
    request<{ ok: true; sellerWhatsapp?: string }>(`/orders/${orderId}/payment-groups/mark-paid-by-buyer`, { method: 'PATCH', body: JSON.stringify({ seller }) }),
  myProducts: () => request<Product[]>('/products/mine/list'),
  createProduct: (data: SellerProductInput) => request<Product>('/products', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreateProducts: (items: Omit<SellerProductInput, 'category'>[]) =>
    request<BulkCreateResult>('/products/bulk', { method: 'POST', body: JSON.stringify({ items }) }),
  updateProduct: (id: string, data: Partial<SellerProductInput>) =>
    request<Product>(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProduct: (id: string) =>
    request<{ ok: true; deleted?: boolean; archived?: boolean }>(`/products/${id}`, { method: 'DELETE' }),

  // Importação arquivada da loja MYP Cards
  mypImportSyncStream: async (
    input: string | undefined,
    onEvent: (ev: MypSyncEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> => {
    const res = await fetch(`${API_BASE}/seller/myp-import/sync`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input ? { input } : {}),
      signal,
    });
    if (!res.ok) {
      let msg = 'Erro ao sincronizar loja do MYP.';
      try {
        const data = await res.json();
        if (data?.message) msg = data.message;
      } catch {
        // mantém mensagem padrão
      }
      throw new ApiError(msg, res.status);
    }
    if (!res.body) throw new ApiError('Resposta de progresso indisponível.', 500);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let receivedTerminal = false;

    const flushFrame = (frame: string) => {
      const lines = frame.split(/\r?\n/);
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      try {
        const parsed = JSON.parse(dataLines.join('\n')) as MypSyncEvent;
        if (parsed.type === 'done' || parsed.type === 'error') receivedTerminal = true;
        onEvent(parsed);
      } catch {
        // ignora frame incompleto
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIdx: number;
      while ((sepIdx = buffer.search(/\r?\n\r?\n/)) !== -1) {
        const frame = buffer.slice(0, sepIdx);
        const sepMatch = buffer.slice(sepIdx).match(/^\r?\n\r?\n/);
        buffer = buffer.slice(sepIdx + (sepMatch ? sepMatch[0].length : 2));
        if (frame.trim()) flushFrame(frame);
      }
    }
    if (buffer.trim()) flushFrame(buffer);
    if (!signal?.aborted && !receivedTerminal) {
      throw new ApiError('A conexão foi interrompida antes de concluir a sincronização. Tente novamente.', 502);
    }
  },

  mypImportArchive: (params: {
    syncState?: MypSyncState | 'baixar_myp';
    game?: GameId;
    q?: string;
    page?: number;
    limit?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.syncState) qs.set('syncState', params.syncState);
    if (params.game) qs.set('game', params.game);
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<MypArchiveResponse>(`/seller/myp-import/archive${suffix}`);
  },

  mypImportUpdateItem: (id: string, data: { customPrice?: number; customStock?: number }) =>
    request<MypArchivedItem>(`/seller/myp-import/archive/item/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  mypImportBulkPrice: (data: {
    percent: number;
    itemIds?: string[];
    scope?: 'all_arquivado' | 'all_alterado' | 'all';
    game?: GameId;
  }) =>
    request<{ updatedCount: number }>('/seller/myp-import/archive/bulk-price', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  mypImportDeleteItems: (itemIds: string[]) =>
    request<{ deletedCount: number }>('/seller/myp-import/archive/items', {
      method: 'DELETE',
      body: JSON.stringify({ itemIds }),
    }),

  mypImportPublish: (data: {
    mode: 'selected' | 'all_arquivado' | 'all_alterado';
    itemIds?: string[];
    game?: GameId;
  }) =>
    request<MypPublishResult>('/seller/myp-import/publish', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  mypImportPauseRemoved: (data: { mode: 'selected' | 'all_removido'; itemIds?: string[] }) =>
    request<{ pausedCount: number; clearedArchiveCount: number }>('/seller/myp-import/pause-removed', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  mypImportUnlink: () =>
    request<{ ok: true }>('/seller/myp-import/unlink', { method: 'DELETE' }),

  // Deck Builder & Importação de Deck MYP
  parseDeckText: (text: string) =>
    request<ParsedDeckResult>('/decks/parse-text', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  importDeckFromMyp: (url: string) =>
    request<ParsedDeckResult>('/decks/import-myp', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  // Favoritos
  wishlist: () => request<Product[]>('/wishlist'),
  addWishlist: (productId: string) => request<{ ok: true }>(`/wishlist/${productId}`, { method: 'POST' }),
  removeWishlist: (productId: string) => request<{ ok: true }>(`/wishlist/${productId}`, { method: 'DELETE' }),

  // Pedidos
  checkout: (data: { items: { productId: string; qty: number }[]; deliveryId: string; notes?: string; zip?: string; couponCode?: string }) =>
    request<Order>('/orders', { method: 'POST', body: JSON.stringify(data) }),
  validateCoupon: (code: string, items: { productId: string; qty: number }[], deliveryFee: number) =>
    request<CouponPreview>('/coupons/validate', { method: 'POST', body: JSON.stringify({ code, items, deliveryFee }) }),
  myOrders: () => request<Order[]>('/orders'),
  order: (id: string) => request<Order>(`/orders/${id}`),
  confirmDelivery: (id: string) => request<Order>(`/orders/${id}/confirm-delivery`, { method: 'PATCH' }),
  createMpPreference: (orderId: string, sellerId: string) =>
    request<{ initPoint: string }>('/payments/mp/preference', { method: 'POST', body: JSON.stringify({ orderId, sellerId }) }),
  createMpPix: (orderId: string, sellerId: string) =>
    request<{ ok: true }>('/payments/mp/pix', { method: 'POST', body: JSON.stringify({ orderId, sellerId }) }),
  mpOAuthStatus: () =>
    request<{ oauthAvailable: boolean; connected: boolean; mpUserId: string; connectedAt: string | null; isOfficial: boolean }>('/payments/mp/oauth/status'),
  mpOAuthStart: () => request<{ url: string }>('/payments/mp/oauth/start'),
  mpOAuthDisconnect: () => request<{ ok: true }>('/payments/mp/oauth/disconnect', { method: 'DELETE' }),

  // Notificações
  notifications: (status: NotificationStatus = 'ativa') => request<AppNotification[]>(`/notifications?status=${status}`),
  unreadNotifications: () => request<{ count: number }>('/notifications/unread-count'),
  markAllNotificationsRead: () => request<{ ok: true }>('/notifications/read-all', { method: 'POST' }),
  updateNotification: (id: string, data: Partial<{ read: boolean; status: NotificationStatus }>) =>
    request<AppNotification>(`/notifications/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Admin
  adminStats: () => request<AdminStats>('/admin/stats'),
  adminSellers: () => request<AdminSeller[]>('/admin/sellers'),
  adminProducts: () => request<Product[]>('/admin/products'),
  adminProduct: (id: string) => request<Product>(`/admin/products/${id}`),
  adminOrders: () => request<Order[]>('/admin/orders'),
  adminUsers: () => request<AdminUser[]>('/admin/users'),
  adminSettings: () => request<AdminSettings>('/admin/settings'),
  adminSaveSettings: (data: AdminSettingsInput) =>
    request<AdminSettings>('/admin/settings', { method: 'PATCH', body: JSON.stringify(data) }),
  adminUserDetail: (id: string) => request<AdminUserDetail>(`/admin/users/${id}`),
  adminUpdateUser: (id: string, data: Partial<AdminUserInput>) =>
    request<unknown>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminDeleteUser: (id: string, opts?: { force?: boolean }) =>
    request<{ archived?: boolean; deleted?: boolean }>(`/admin/users/${id}${opts?.force ? '?force=true' : ''}`, { method: 'DELETE' }),
  adminCreateSale: (data: ManualSaleInput) =>
    request<Order>('/admin/orders', { method: 'POST', body: JSON.stringify(data) }),
  adminDeleteOrder: (id: string, opts?: { force?: boolean }) =>
    request<{ ok: boolean }>(`/admin/orders/${id}${opts?.force ? '?force=true' : ''}`, { method: 'DELETE' }),
  adminCreateProduct: (data: AdminProductInput) =>
    request<Product>('/admin/products', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdateProduct: (id: string, data: Partial<AdminProductInput>) =>
    request<Product>(`/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminImportSet: (data: {
    game: string;
    setRef: string;
    setName?: string;
    defaultPrice?: number;
    condition?: Condition;
    status?: ProductStatus;
    skipExisting?: boolean;
  }) =>
    request<{ totalCards: number; imported: number; skipped: number; setName: string }>(
      '/admin/products/import-set',
      { method: 'POST', body: JSON.stringify(data) },
    ),
  adminBulkAction: (data: {
    action: 'activate' | 'pause' | 'adjust_price' | 'delete';
    ids: string[];
    percent?: number;
  }) =>
    request<{ ok: true; modifiedCount: number; deletedCount?: number; archivedCount?: number }>(
      '/admin/products/bulk-action',
      { method: 'POST', body: JSON.stringify(data) },
    ),
  adminDeleteProduct: (id: string, opts?: { force?: boolean }) =>
    request<{ archived?: boolean; deleted?: boolean }>(`/admin/products/${id}${opts?.force ? '?force=true' : ''}`, { method: 'DELETE' }),
  setStatus: (id: string, status: ProductStatus) =>
    request<Product>(`/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  setOrderStatus: (id: string, status: OrderStatus) =>
    request<Order>(`/admin/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  adminGenerateLabel: (orderId: string, sellerId: string) =>
    request<Order>(`/admin/orders/${orderId}/payment-groups/${sellerId}/ship`, { method: 'POST' }),
  adminRefreshTracking: (orderId: string, sellerId: string) =>
    request<Order>(`/admin/orders/${orderId}/payment-groups/${sellerId}/refresh-tracking`, { method: 'POST' }),
  adminMarkPosted: (orderId: string, sellerId: string) =>
    request<Order>(`/admin/orders/${orderId}/payment-groups/${sellerId}/posted`, { method: 'POST' }),
  adminLabelUrl: (orderId: string, sellerId: string) =>
    request<{ labelUrl: string }>(`/admin/orders/${orderId}/payment-groups/${sellerId}/label-url`, { method: 'POST' }),
  setSellerOfficial: (id: string, isOfficial: boolean) =>
    request<AdminSeller>(`/admin/sellers/${id}`, { method: 'PATCH', body: JSON.stringify({ isOfficial }) }),
  setSellerCommission: (id: string, customCommissionRate: number | null) =>
    request<AdminSeller>(`/admin/sellers/${id}`, { method: 'PATCH', body: JSON.stringify({ customCommissionRate }) }),
  adminSetSellerLogo: (id: string, logoUrl: string) =>
    request<AdminSeller>(`/admin/sellers/${id}`, { method: 'PATCH', body: JSON.stringify({ logoUrl }) }),
  adminUploadSellerLogo: async (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${API_BASE}/admin/sellers/${id}/logo`, { method: 'POST', body: form, credentials: 'include' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.message ?? 'Não foi possível enviar a imagem', res.status);
    return body as AdminSeller;
  },
  bulkSetSellerCommission: (customCommissionRate: number | null) =>
    request<{ ok: true; updatedCount: number }>('/admin/sellers/commission-bulk', {
      method: 'PATCH',
      body: JSON.stringify({ customCommissionRate }),
    }),
  adminDeleteSeller: (id: string, opts?: { force?: boolean }) =>
    request<{ hasOrders?: boolean; deleted?: boolean }>(`/admin/sellers/${id}${opts?.force ? '?force=true' : ''}`, { method: 'DELETE' }),
  adminCommissionLedger: (sellerId?: string) =>
    request<CommissionLedgerEntry[]>(`/admin/commission/ledger${sellerId ? `?sellerId=${sellerId}` : ''}`),
  adminWithdrawals: () => request<WithdrawalRequest[]>('/admin/withdrawals'),
  resolveWithdrawal: (id: string, data: { status: 'pago' | 'recusado'; note?: string }) =>
    request<WithdrawalRequest>(`/admin/withdrawals/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminCoupons: () => request<Coupon[]>('/admin/coupons'),
  createCoupon: (data: CouponInput) => request<Coupon>('/admin/coupons', { method: 'POST', body: JSON.stringify(data) }),
  updateCoupon: (id: string, data: CouponInput) =>
    request<Coupon>(`/admin/coupons/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteCoupon: (id: string) => request<{ ok: true }>(`/admin/coupons/${id}`, { method: 'DELETE' }),
  analyticsHit: (path: string, vid?: string | null) =>
    fetch(`${API_BASE}/analytics/hit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vid ? { path, vid } : { path }),
      keepalive: true,
    }).catch(() => {}),
  adminAnalyticsSummary: (days = 30) => request<AnalyticsSummary>(`/admin/analytics/summary?days=${days}`),
  adminSeedDemoAnalytics: () => request<{ ok: true }>('/admin/analytics/demo', { method: 'POST' }),
  adminClearDemoAnalytics: () => request<{ ok: true }>('/admin/analytics/demo', { method: 'DELETE' }),
};

export const brl = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const CONDITION_LABEL: Record<Condition, string> = {
  NM: 'Near Mint',
  LP: 'Levemente jogada',
  MP: 'Moderadamente jogada',
  HP: 'Muito jogada',
  DMG: 'Danificada',
};

// Condição (NM/LP/MP/...) só faz sentido pra carta avulsa e deck — produto lacrado (booster/box/
// acessório) é sempre novo, não tem o que avaliar.
export const hasCondition = (category: Category) => category === 'single' || category === 'deck' || category === 'set';

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Rara',
  holo: 'Holo Rara',
  ultra: 'Ultra Rara',
  secret: 'Secreta',
};

// Mesma paleta usada no selo de raridade dos cards de produto (.rarity-tag) — reaproveitada
// no buscador de carta oficial pra sinalizar raridade visualmente, igual numa carta de verdade.
export const RARITY_CLASS: Record<Rarity, string> = {
  common: '', uncommon: '', rare: 'r-rare', holo: 'r-holo', ultra: 'r-ultra', secret: 'r-secret',
};

export const LANGUAGE_LABEL: Record<Language | '', string> = {
  '': 'Não informado', pt: 'Português', en: 'Inglês', jp: 'Japonês',
};
export const VARIANT_LABEL: Record<CardVariant, string> = {
  normal: 'Normal', reverse_holo: 'Reverse Holo', foil: 'Foil', poke_ball: 'Poké Ball',
  master_ball: 'Master Ball', dusk_ball: 'Dusk Ball', friend_ball: 'Friend Ball', energy_symbol: 'Energy Symbol',
};

/** Nome do produto decide a categoria de selado sozinho (o vendedor pode trocar depois) —
 * mesmo heurístico usado tanto no "Novo anúncio" (SellerDashboard.pickCatalog) quanto no
 * "Adicionar à minha loja" (AddToStoreModal), pra não duplicar o regex nos dois lugares. */
export function guessSealedCategory(name: string): Category {
  if (/box/i.test(name)) return 'box';
  if (/booster|pack/i.test(name)) return 'booster';
  return 'acessorio';
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pendente: 'Pendente',
  confirmado: 'Confirmado',
  a_caminho: 'A caminho',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};
