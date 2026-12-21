export const CATEGORIES = ['booster', 'single', 'box', 'acessorio', 'deck', 'set'] as const;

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

export function inferGameFromProduct(
  catalogRef?: string,
  setName?: string,
  name?: string
): GameId | undefined {
  const ref = (catalogRef || '').toLowerCase().trim();
  const set = (setName || '').toLowerCase().trim();
  const n = (name || '').toLowerCase().trim();

  // 1. Prefixos diretos de catalogRef
  if (ref) {
    if (ref.includes('myp:')) {
      const mypPart = ref.slice(ref.indexOf('myp:') + 4);
      const slug = mypPart.split('__')[0]?.trim();
      if (slug && (GAME_IDS as readonly string[]).includes(slug)) return slug as GameId;
      if (slug === 'op') return 'onepiece';
      if (slug === 'mtg') return 'magic';
      if (slug === 'ygo') return 'yugioh';
      if (slug === 'swu') return 'swunlimited';
      if (slug === 'dbs') return 'dbsfusion';
    }
    if (ref.includes('tcg:')) {
      const tcgPart = ref.slice(ref.indexOf('tcg:') + 4);
      const slug = tcgPart.split(':')[0]?.trim();
      if (slug && (GAME_IDS as readonly string[]).includes(slug)) return slug as GameId;
    }
    if (ref.includes('lorcana:') || ref.includes('lorcana')) return 'lorcana';
    if (ref.includes('ygopd:')) return 'yugioh';
    if (ref.includes('scry:')) return 'magic';
    if (ref.includes('digi:') || ref.includes('digimon')) return 'digimon';
    if (ref.includes('ptcg:') || ref.includes('tcgdex:') || ref.includes('local:') || ref.startsWith('set:')) return 'pokemon';
  }

  // 2. Heurística por setName e name
  // One Piece
  if (
    set.includes("the world's strongest warriors") ||
    set.includes('the time of battle') ||
    set.includes('one piece') ||
    set.includes('romance dawn') ||
    set.includes('paramount war') ||
    set.includes('pillars of strength') ||
    set.includes('kingdoms of intrigue') ||
    set.includes('wings of the captain') ||
    set.includes('500 years in the future') ||
    set.includes('two legends') ||
    set.includes('emperors in the new world') ||
    set.includes('memorial collection') ||
    set.includes('extra booster') ||
    /\bop-?\d{1,2}\b/i.test(set) ||
    /\bop\d{1,2}-\d{1,4}\b/i.test(n) ||
    /\bop-?\d{1,2}\b/i.test(n) ||
    n.includes('monkey.d.luffy') ||
    n.includes('roronoa zoro') ||
    n.includes('edward.newgate') ||
    n.includes('rocks.d.xebec') ||
    n.includes('gloriosa') ||
    n.includes('shiki') ||
    n.includes('shanks') ||
    n.includes('kaido') ||
    n.includes('yasopp') ||
    n.includes('kingdew') ||
    n.includes('trafalgar law') ||
    n.includes('portgas.d.ace')
  ) {
    return 'onepiece';
  }

  // Disney Lorcana
  if (
    set === '13' ||
    set.includes('set 13') ||
    set.includes('attack of the vine') ||
    set.includes('winterspell') ||
    set.includes('first chapter') ||
    set.includes('floodborn') ||
    set.includes('inklands') ||
    set.includes('ursula') ||
    set.includes('shimmering skies') ||
    set.includes('azurite sea') ||
    set.includes('archipelagos') ||
    n.includes('lorcana') ||
    n.includes('grandmother willow') ||
    n.includes('pocahontas') ||
    n.includes('dash parr') ||
    n.includes('violet parr') ||
    n.includes('quackerjack') ||
    n.includes('the horned king') ||
    n.includes('sun yee') ||
    n.includes('mushu') ||
    n.includes('scar - created by') ||
    n.includes('jasmine - vine') ||
    n.includes('donald duck - fred') ||
    n.includes('roz - always') ||
    n.includes('kevin - flightless') ||
    n.includes('merida - wisp')
  ) {
    return 'lorcana';
  }

  // Digimon
  if (
    set.includes('ex-12') ||
    set.includes('ex12') ||
    set.includes('digital world shambala') ||
    set.includes('timeless bonds') ||
    set.includes('cyber eden') ||
    set.includes('digimon') ||
    /\bex\d{1,2}-\d{1,3}\b/i.test(n) ||
    /\bbt\d{1,2}-\d{1,3}\b/i.test(n) ||
    n.includes('diarbbitmon') ||
    n.includes('nezhamon') ||
    n.includes('kaguyamon') ||
    n.includes('chaosdramon') ||
    n.includes('proximamon') ||
    n.includes('takutoumon') ||
    n.includes('seitengokuumon') ||
    n.includes('ravemon') ||
    n.includes('amaterasumon') ||
    n.includes('amphimon')
  ) {
    return 'digimon';
  }

  // Gundam
  if (
    set.includes('steel requiem') ||
    set.includes('phantom aria') ||
    set.includes('gundam') ||
    n.includes('gundam') ||
    n.includes('gfred') ||
    n.includes('gquuuuuux') ||
    n.includes('altron')
  ) {
    return 'gundam';
  }

  // Dragon Ball Super
  if (
    set.includes('ultra limit') ||
    set.includes('awakened pulse') ||
    set.includes('blazing aura') ||
    set.includes('raging roar') ||
    n.includes('son goku') ||
    n.includes('vegeta') ||
    /\bfb0\d-\d{1,3}\b/i.test(n)
  ) {
    return 'dbsfusion';
  }

  // Magic: The Gathering
  if (
    set.includes('magic: the gathering') ||
    set.includes('bloomburrow') ||
    set.includes('duskmourn') ||
    set.includes('foundations') ||
    set.includes('modern horizons') ||
    set.includes('outlaws of thunder junction') ||
    set.includes('murders at karlov manor')
  ) {
    return 'magic';
  }

  // Yu-Gi-Oh!
  if (set.includes('yu-gi-oh') || set.includes('yugioh')) return 'yugioh';

  // Pokémon
  if (
    set.includes('30th celebration') ||
    set.includes('ascended heroes') ||
    set.includes('chaos rising') ||
    set.includes('pitch black') ||
    set.includes('phantasmal flames') ||
    set.includes('perfect order') ||
    set.includes('prismatic evolutions') ||
    set.includes('evoluções prismáticas') ||
    set.includes('shrouded fable') ||
    set.includes('fábulas nebulosas') ||
    set.includes('twilight masquerade') ||
    set.includes('paldean fates') ||
    set.includes('destined rivals') ||
    set.includes('fagulhas impetuosas') ||
    set.includes('crown zenith') ||
    set.includes('silver tempest') ||
    set.includes('darkness ablaze') ||
    set.includes('fusion strike') ||
    set.includes('escuridão incandescente') ||
    set.includes('golpe fusão') ||
    set.includes('heróis excelsos') ||
    set.includes('gem pack') ||
    set.includes('first partner') ||
    set.includes('terastal gathering') ||
    set.includes('white flare') ||
    set.includes('mega evolution') ||
    set.includes('megaevolução') ||
    set.includes('mega evolução') ||
    set.includes('abyss eye') ||
    set.includes('mega dream') ||
    /^(me|sv)\d+/i.test(set) ||
    n.includes('pikachu') ||
    n.includes('charizard') ||
    n.includes('mewtwo')
  ) {
    return 'pokemon';
  }

  return undefined;
}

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
export const MYP_SYNC_STATES = ['arquivado', 'publicado', 'alterado', 'removido_myp'] as const;
// Escala padrão de condição usada em marketplaces de TCG (Near Mint a Danificada).
export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;
// Ordem importa: o primeiro trecho que bater vence (ex.: 'rare holo' vira holo, não rare).
export const CARD_RARITY_MAP: [string, string][] = [
  ['secret', 'secret'],
  ['hyper', 'secret'],
  ['special illustration', 'secret'],
  ['ultra', 'ultra'],
  ['rainbow', 'ultra'],
  ['illustration', 'ultra'],
  ['vmax', 'ultra'],
  ['vstar', 'ultra'],
  ['holo', 'holo'],
  ['rare', 'rare'],
  ['uncommon', 'uncommon'],
];

export const RARITIES = ['common', 'uncommon', 'rare', 'holo', 'ultra', 'secret'] as const;
// Idioma de impressão da carta — '' = não informado (produtos criados antes desse campo existir).
export const LANGUAGES = ['pt', 'en', 'jp'] as const;
// Variante de arte/acabamento — independe de raridade (uma "rara" pode ser normal ou foil).
export const CARD_VARIANTS = [
  'normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol',
] as const;
export const ORDER_STATUSES = ['pendente', 'confirmado', 'a_caminho', 'entregue', 'cancelado'] as const;
// Chave Pix do vendedor: usada tanto para validação quanto para normalizar o formato exigido
// pelo BR Code (ex.: telefone em E.164 com +55; CPF/CNPJ só dígitos).
export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'phone', 'random'] as const;
// "mercadopago": item da loja oficial, cobrado pelo Checkout Pro (dinheiro cai na conta da plataforma).
// "pix_direto": item de vendedor comum, BR Code gerado com a chave Pix do próprio vendedor.
export const PAYMENT_METHODS = ['mercadopago', 'pix_direto'] as const;
export const PAYMENT_STATUSES = ['pendente', 'pago', 'falhou'] as const;
export const COUPON_TYPES = ['percentual', 'fixo', 'frete_gratis'] as const;

export type Category = (typeof CATEGORIES)[number];
export type CardType = (typeof CARD_TYPES)[number];
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export type MypSyncState = (typeof MYP_SYNC_STATES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Rarity = (typeof RARITIES)[number];
export type Language = (typeof LANGUAGES)[number];
export type CardVariant = (typeof CARD_VARIANTS)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type CouponType = (typeof COUPON_TYPES)[number];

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
    id: 'retirada',
    region: 'Retirada na loja (Itacaré)',
    time: 'A combinar / Imediato',
    fee: 0,
    freeAbove: 0,
    description: 'Retire diretamente no balcão da loja em Itacaré sem custos de frete.',
    quotedByCep: false,
  },
  {
    id: 'itacare',
    region: 'Itacaré (Moto-entrega)',
    time: '30 min',
    fee: 10,
    freeAbove: 150,
    description: 'Entrega local por moto em Itacaré.',
    quotedByCep: false,
  },
  {
    id: 'costa',
    region: 'Região & costa da Bahia (Correios)',
    time: '7 a 15 dias úteis (estimado pelos Correios)',
    fee: 25,
    freeAbove: 1000,
    description: 'Ilhéus, Uruçuca, Serra Grande, demais cidades da costa e resto do Brasil — envio pelos Correios.',
    quotedByCep: true,
  },
];



export function buildProductStructuredData(
  prod: {
    _id?: unknown;
    id?: string;
    name: string;
    description?: string;
    price: number;
    stock: number;
    category: string;
    game?: string;
    cardNumber?: string;
    setName?: string;
    condition?: string;
    imageUrl?: string;
    seller?: any;
  },
  baseUrl = 'https://itacaretcg.com.br'
) {
  const prodId = String(prod.id || prod._id || '');
  const sellerObj = typeof prod.seller === 'object' && prod.seller !== null ? prod.seller : null;
  const sellerName = sellerObj?.name || (typeof prod.seller === 'string' ? prod.seller : 'Itacaré TCG');
  const sellerRatingAvg = sellerObj?.ratingAvg && sellerObj.ratingAvg > 0 ? sellerObj.ratingAvg : null;
  const sellerRatingCount = sellerObj?.ratingCount && sellerObj.ratingCount > 0 ? sellerObj.ratingCount : 0;

  const brandByGame: Record<string, string> = {
    pokemon: 'Pokémon',
    onepiece: 'One Piece Card Game',
    lorcana: 'Disney Lorcana',
    yugioh: 'Yu-Gi-Oh!',
    magic: 'Magic: The Gathering',
    digimon: 'Digimon Card Game',
    gundam: 'Gundam Card Game',
    dbsfusion: 'Dragon Ball Super Card Game',
    dbsmasters: 'Dragon Ball Super Card Game',
    swunlimited: 'Star Wars: Unlimited',
    swdestiny: 'Star Wars: Destiny',
    fab: 'Flesh and Blood',
    vanguard: 'Cardfight!! Vanguard',
    unionarena: 'Union Arena',
    weissschwarz: 'Weiß Schwarz',
  };
  const brandName = brandByGame[prod.game || ''] || (prod.category === 'acessorio' ? 'Itacaré TCG' : 'Pokémon');
  const sku = prodId;
  const mpn = prod.cardNumber
    ? `${prod.setName ? prod.setName + ' ' : ''}${prod.cardNumber}`.trim()
    : prodId;

  const pageUrl = `${baseUrl}/produtos/${prodId}`;
  const pageImg = prod.imageUrl || `${baseUrl}/artes/og-banner.jpg`;
  const pageDesc = prod.description || `Compre ${prod.name}${prod.setName ? ` (${prod.setName})` : ''} por R$ ${prod.price.toFixed(2).replace('.', ',')} no Itacaré TCG. Vendedor: ${sellerName}. Envio seguro para todo o Brasil.`;
  const isNewCondition = prod.condition === 'NM' || prod.category !== 'single';
  const priceValidUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: prod.name,
    image: [pageImg],
    description: pageDesc,
    category: prod.category,
    sku,
    mpn,
    brand: {
      '@type': 'Brand',
      name: brandName,
    },
    ...(sellerRatingAvg && sellerRatingCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: sellerRatingAvg.toFixed(1),
            reviewCount: sellerRatingCount,
            bestRating: '5',
            worstRating: '1',
          },
        }
      : {}),
    offers: {
      '@type': 'Offer',
      url: pageUrl,
      priceCurrency: 'BRL',
      price: prod.price.toFixed(2),
      priceValidUntil,
      itemCondition: isNewCondition ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
      availability: prod.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: {
        '@type': 'Organization',
        name: sellerName,
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: '10.00',
          currency: 'BRL',
        },
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'BR',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 1,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 7,
            unitCode: 'DAY',
          },
        },
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'BR',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/FreeReturn',
      },
    },
  };
}

export function buildOffersStructuredData(
  catalogRef: string,
  offers: Array<{
    _id?: any;
    id?: string;
    name: string;
    description?: string;
    price: number;
    stock: number;
    category: string;
    game?: string;
    cardNumber?: string;
    setName?: string;
    condition?: string;
    imageUrl?: string;
    seller?: any;
  }>,
  baseUrl = 'https://itacaretcg.com.br',
) {
  const first = offers[0]!;
  const prices = offers.map((o) => o.price).filter((p) => Number.isFinite(p) && p > 0);
  const lowPrice = prices.length ? Math.min(...prices) : first.price;
  const highPrice = prices.length ? Math.max(...prices) : first.price;

  // Agrega avaliações reais de vendedores únicos (sem duplicar quem tem 2+ ofertas na mesma carta)
  const seenSellers = new Set<string>();
  let weightedRatingSum = 0;
  let totalReviewCount = 0;
  for (const offer of offers) {
    const s = typeof offer.seller === 'object' && offer.seller ? offer.seller : null;
    if (!s) continue;
    const avg = Number(s.ratingAvg) || 0;
    const count = Number(s.ratingCount) || 0;
    if (avg <= 0 || count <= 0) continue;
    const sellerKey = String(s._id || s.id || s.name || '');
    if (sellerKey && seenSellers.has(sellerKey)) continue;
    if (sellerKey) seenSellers.add(sellerKey);
    weightedRatingSum += avg * count;
    totalReviewCount += count;
  }
  const combinedRatingAvg = totalReviewCount > 0 ? weightedRatingSum / totalReviewCount : 0;

  const brandByGame: Record<string, string> = {
    pokemon: 'Pokémon',
    onepiece: 'One Piece Card Game',
    lorcana: 'Disney Lorcana',
    yugioh: 'Yu-Gi-Oh!',
    magic: 'Magic: The Gathering',
    digimon: 'Digimon Card Game',
    gundam: 'Gundam Card Game',
    dbsfusion: 'Dragon Ball Super Card Game',
    dbsmasters: 'Dragon Ball Super Card Game',
    swunlimited: 'Star Wars: Unlimited',
    swdestiny: 'Star Wars: Destiny',
    fab: 'Flesh and Blood',
    vanguard: 'Cardfight!! Vanguard',
    unionarena: 'Union Arena',
    weissschwarz: 'Weiß Schwarz',
  };
  const brandName = brandByGame[first.game || ''] || (first.category === 'acessorio' ? 'Itacaré TCG' : 'Pokémon');
  const mpn = first.cardNumber
    ? `${first.setName ? first.setName + ' ' : ''}${first.cardNumber}`.trim()
    : catalogRef;
  const pageUrl = `${baseUrl}/produtos/ofertas/${encodeURIComponent(catalogRef)}`;
  const pageImg = first.imageUrl || `${baseUrl}/artes/og-banner.jpg`;
  const minPriceBr = lowPrice.toFixed(2).replace('.', ',');
  const setPart = first.setName ? ` (${first.setName}${first.cardNumber ? ` ${first.cardNumber}` : ''})` : '';
  const pageDesc = `Compare ${offers.length} oferta${offers.length > 1 ? 's' : ''} de ${first.name}${setPart} a partir de R$ ${minPriceBr} no Itacaré TCG. Envio seguro para todo o Brasil.`;

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: first.name,
    image: [pageImg],
    description: pageDesc,
    category: first.category,
    sku: catalogRef,
    mpn,
    brand: {
      '@type': 'Brand',
      name: brandName,
    },
    ...(combinedRatingAvg > 0 && totalReviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: combinedRatingAvg.toFixed(1),
            reviewCount: totalReviewCount,
            bestRating: '5',
            worstRating: '1',
          },
        }
      : {}),
    offers: {
      '@type': 'AggregateOffer',
      url: pageUrl,
      priceCurrency: 'BRL',
      lowPrice: lowPrice.toFixed(2),
      highPrice: highPrice.toFixed(2),
      offerCount: offers.length,
      availability: 'https://schema.org/InStock',
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: '10.00',
          currency: 'BRL',
        },
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'BR',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 1,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 7,
            unitCode: 'DAY',
          },
        },
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'BR',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/FreeReturn',
      },
    },
  };
}
