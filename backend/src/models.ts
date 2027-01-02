import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import {
  CARD_TYPES,
  CARD_VARIANTS,
  CATEGORIES,
  CONDITIONS,
  COUPON_TYPES,
  GAME_IDS,
  LANGUAGES,
  MYP_SYNC_STATES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PIX_KEY_TYPES,
  PRODUCT_STATUSES,
  RARITIES,
} from './data.js';

// Expõe `id` (string) em vez de `_id`/`__v` no JSON devolvido pela API.
const toJSON = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    delete ret._id;
    return ret;
  },
};

const sellerToJSON = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    delete ret._id;
    delete ret.mpAccessTokenEnc;
    delete ret.mpRefreshTokenEnc;
    return ret;
  },
};

const sellerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, default: '', trim: true, maxlength: 2 },
    bio: { type: String, default: '', trim: true, maxlength: 400 },
    // Dono da loja (conta que gerencia os anúncios). Ausente nos vendedores de exemplo (seed).
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    // Loja oficial (produtos vendidos pelo próprio site): só pode existir uma por vez — ver
    // PATCH /api/admin/sellers/:id, que desliga qualquer outra ao ligar essa.
    isOfficial: { type: Boolean, default: false, index: true },
    // Chave Pix usada pra gerar o BR Code (QR "copia e cola") no checkout. Vazia = o pagamento
    // ainda precisa ser combinado direto com o vendedor.
    pixKey: { type: String, default: '', trim: true },
    pixKeyType: { type: String, enum: PIX_KEY_TYPES, default: 'random' },
    // WhatsApp de atendimento da loja — liberado ao comprador somente após pagamento (ou aviso de Pix).
    whatsapp: { type: String, default: '', trim: true },
    logoUrl: { type: String, default: '' },
    // Vendedor comum (não-oficial): venda de produto lacrado/deck passa pela conta Mercado Pago
    // da plataforma (não mais Pix direto) e fica "a liberar" até o pedido ser marcado como
    // entregue — aí vira saldo disponível, descontada a comissão. Ver commission.ts.
    balancePending: { type: Number, default: 0, min: 0 },
    balanceAvailable: { type: Number, default: 0, min: 0 },
    // Soma vitalícia de unidades de produto lacrado/deck já entregues — é o que define o degrau
    // de comissão atual do vendedor (commissionTierForUnits em commission.ts).
    feeUnitsSold: { type: Number, default: 0, min: 0 },
    // Taxa personalizada definida pelo admin (0 a 1, ex.: 0.05 = 5%, 0 = isento). null = usa
    // automaticamente a tabela progressiva por volume (commissionTierForUnits).
    customCommissionRate: { type: Number, default: null, min: 0, max: 1 },
    // Média/contagem mantidas em cache (recalculadas a cada nova avaliação, ver Review abaixo) —
    // evita reagregar todas as avaliações toda vez que a loja é exibida.
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    shippingRatingAvg: { type: Number, default: 0, min: 0, max: 5 },
    packagingRatingAvg: { type: Number, default: 0, min: 0, max: 5 },
    accuracyRatingAvg: { type: Number, default: 0, min: 0, max: 5 },
    detailedRatingCount: { type: Number, default: 0, min: 0 },
    // Vínculo 1-para-1 com a vitrine pública no MYP Cards (undefined quando desvinculado para
    // funcionar com índice unique + sparse).
    mypUsername: { type: String, default: undefined, lowercase: true, trim: true },
    mypLastSyncedAt: { type: Date },
    // Integração OAuth própria do lojista com o Mercado Pago (dinheiro cai direto na conta MP dele).
    mpConnected: { type: Boolean, default: false },
    mpUserId: { type: String, default: '' },
    mpAccessTokenEnc: { type: String, default: '', select: false },
    mpRefreshTokenEnc: { type: String, default: '', select: false },
    mpTokenExpiresAt: { type: Date },
    mpConnectedAt: { type: Date },
  },
  { timestamps: true, toJSON: sellerToJSON },
);
sellerSchema.index({ mypUsername: 1 }, { unique: true, sparse: true });

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    game: { type: String, enum: GAME_IDS, default: 'pokemon', required: true, index: true },
    category: { type: String, enum: CATEGORIES, required: true },
    type: { type: String, required: true, default: 'colorless' },
    condition: { type: String, enum: CONDITIONS, default: 'NM' },
    rarity: { type: String, enum: RARITIES, default: 'common' },
    setName: { type: String, default: '', trim: true },
    cardNumber: { type: String, default: '', trim: true },
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true },
    stock: { type: Number, default: 1, min: 0 },
    status: { type: String, enum: PRODUCT_STATUSES, default: 'pendente' },
    soldCount: { type: Number, default: 0, min: 0 },
    imageUrl: { type: String, default: '' },
    imageZoomUrl: { type: String, default: '' },
    // Fotos extras do anúncio (verso, detalhes, lacre...). `imageUrl` continua sendo a capa —
    // carrinho, pedido, SEO e vitrine só usam ela; a galeria aparece só na página do produto.
    gallery: { type: [String], default: [] },
    // Identidade da carta/produto oficial escolhida no buscador (CardPicker/CatalogPicker) —
    // "card:<id da pokemontcg.io/tcgdex>" ou "sealed:<id do SealedProduct>". Vazio quando o
    // anúncio foi preenchido à mão (sem busca), e nesse caso ele nunca agrupa com mais ninguém.
    // É o que permite juntar "a mesma carta, vendida por vários lojistas" (ver GET /api/products
    // e /api/products/offers/:catalogRef).
    catalogRef: { type: String, default: '', trim: true },
    // Idioma de impressão ('' = não informado) e variante de arte/acabamento (só relevante pra
    // carta avulsa — produto lacrado/deck ignora no formulário, mas o campo existe em todos).
    // Nome do campo é "cardLanguage", não "language": o Mongo reserva "language" pra controlar
    // o idioma do índice de texto (`name`/`description` logo abaixo) — um documento com campo
    // "language" vira uma tentativa de "language override" e o insert falha com
    // "language override unsupported" (confirmado rodando contra o Mongo real nesta task).
    cardLanguage: { type: String, enum: ['', ...LANGUAGES], default: '' },
    variant: { type: String, enum: CARD_VARIANTS, default: 'normal' },
    missingCards: { type: String, default: '', trim: true },
    // Lista estruturada de cartas para anúncios da categoria "deck" (estilo MYP Cards melhorado:
    // agrupamento real Pokémon/Treinador/Energia, carta pinada como capa e tags de acabamento).
    deckFormat: { type: String, default: '', trim: true },
    deckSourceUrl: { type: String, default: '', trim: true },
    deckItems: {
      type: [
        {
          name: { type: String, required: true, trim: true },
          qty: { type: Number, required: true, min: 1, max: 60 },
          section: { type: String, enum: ['pokemon', 'trainer', 'energy', 'other'], default: 'pokemon' },
          setCode: { type: String, default: '', trim: true },
          cardNumber: { type: String, default: '', trim: true },
          imageUrl: { type: String, default: '', trim: true },
          catalogRef: { type: String, default: '', trim: true },
          finish: { type: String, default: '', trim: true },
          isCover: { type: Boolean, default: false },
          refPrice: { type: Number, default: 0, min: 0 },
        },
      ],
      default: [],
    },
    // Chave única do anúncio no MYP (data-key) — evita duplicata na publicação manual e liga o
    // anúncio publicado ao registro arquivado para re-sync futuro.
    mypStockKey: { type: String, default: undefined, trim: true },
  },
  { timestamps: true, toJSON },
);
// Trava de integridade: carta avulsa que JÁ tinha foto nunca fica sem foto por uma edição. Foi
// exatamente o que o bug do Zod 4 (.partial() aplicando defaults, nov/2026) fez em silêncio com 10
// cartas — com essa trava, o save falha com erro visível em vez de apagar dado. Trocar a foto
// continua livre; só gravar vazio por cima de uma que existia é barrado.
type PhotoGuardDoc = { isNew: boolean; category: string; imageUrl?: string; isModified(path: string): boolean; invalidate(path: string, msg: string): void };
productSchema.pre('validate', function () {
  const doc = this as unknown as PhotoGuardDoc;
  if (!doc.isNew && doc.category === 'single' && doc.isModified('imageUrl') && !doc.imageUrl?.trim()) {
    doc.invalidate('imageUrl', 'Carta avulsa não pode ficar sem foto — troque por outra em vez de apagar.');
  }
});
productSchema.index({ seller: 1, status: 1 });
productSchema.index({ seller: 1, createdAt: -1 });
productSchema.index({ status: 1, createdAt: -1 });
productSchema.index({ status: 1, category: 1, createdAt: -1 });
productSchema.index({ status: 1, game: 1, createdAt: -1 });
productSchema.index({ status: 1, game: 1, price: 1 });
productSchema.index({ status: 1, game: 1, category: 1, createdAt: -1 });
productSchema.index({ status: 1, price: 1 });
productSchema.index({ status: 1, catalogRef: 1 });
productSchema.index({ seller: 1, mypStockKey: 1 }, { unique: true, sparse: true });
productSchema.index({ name: 'text', description: 'text' });

const addressSchema = new Schema(
  {
    street: { type: String, default: '', trim: true },
    number: { type: String, default: '', trim: true },
    complement: { type: String, default: '', trim: true },
    neighborhood: { type: String, default: '', trim: true },
    state: { type: String, default: '', trim: true, maxlength: 2 },
    zip: { type: String, default: '', trim: true },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    nickname: { type: String, default: '', trim: true, maxlength: 40 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // Desligado pelo admin ao excluir uma conta que tem loja/pedido (ver DELETE
    // /api/admin/users/:id) — mantém o histórico, só bloqueia login novo (ver /auth/login).
    active: { type: Boolean, default: true },
    city: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    birthDate: { type: Date },
    bio: { type: String, default: '', trim: true, maxlength: 300 },
    avatarUrl: { type: String, default: '' },
    accountType: { type: String, enum: ['fisica', 'juridica'], default: 'fisica' },
    // Pessoa física: só dígitos do CPF. Pessoa jurídica: CNPJ + razão social.
    // Necessário para identificar o pagador/recebedor nos pagamentos com cartão (Mercado Pago).
    cpf: { type: String, default: '' },
    cnpj: { type: String, default: '' },
    companyName: { type: String, default: '', trim: true },
    address: { type: addressSchema, default: () => ({}) },
    wishlist: { type: [{ type: Schema.Types.ObjectId, ref: 'Product' }], default: [] },
    // Incrementado a cada troca de senha: invalida de uma vez todas as sessões antigas (outros dispositivos).
    tokenVersion: { type: Number, default: 0 },
    // Recuperação de senha: só o hash do token fica salvo, nunca o token em si.
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
    // Inadimplência em leilões: se atingir 2 strikes (não pagou em 24h), bloqueia novos lances.
    auctionStrikes: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (_doc: unknown, ret: Record<string, unknown>) => {
        delete ret._id;
        delete ret.passwordHash;
        delete ret.resetTokenHash;
        delete ret.resetTokenExpires;
        delete ret.tokenVersion;
        return ret;
      },
    },
  },
);

// Item congelado no momento da compra: preço e nomes não mudam se o produto for editado depois.
const orderItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    qty: { type: Number, required: true, min: 1 },
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true },
    sellerName: { type: String, required: true },
    // Snapshot da categoria no momento da compra — decide se o item entra na conta de comissão
    // (ver commission.ts); pedidos antigos sem esse campo são tratados como 'single' (sem taxa).
    category: { type: String, enum: CATEGORIES, default: 'single' },
    isAuction: { type: Boolean, default: false },
    auctionFeeRate: { type: Number, default: 0.05 },
    cardNumber: { type: String, default: '', trim: true },
    setName: { type: String, default: '', trim: true },
    imageUrl: { type: String, default: '' },
    imageZoomUrl: { type: String, default: '' },
    game: { type: String, default: 'pokemon' },
    rarity: { type: String, default: '' },
    condition: { type: String, default: '' },
  },
  { _id: false },
);

// Um grupo por vendedor presente no pedido: pagamento, QR/preference e status pertencem ao
// vendedor (pra onde o dinheiro vai), não a cada linha de produto.
const orderPaymentGroupSchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true },
    sellerName: { type: String, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryShare: { type: Number, required: true, min: 0 },
    // Desconto de cupom sobre os produtos desse grupo (só loja oficial, ver coupons.ts).
    // amount = subtotal + deliveryShare - discount.
    discount: { type: Number, default: 0, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'pendente' },
    mpPreferenceId: { type: String, default: '' },
    mpInitPoint: { type: String, default: '' },
    mpPaymentId: { type: String, default: '' },
    // Pix via Mercado Pago (Checkout Transparente — API de Payments direto, não o Checkout Pro
    // acima): ver createPixPayment em mercadopago.ts. `mpPixQrCode` é o código "copia e cola"
    // (texto puro, padrão EMV) — o QR visual é sempre gerado na hora a partir dele (ver
    // presentOrder em index.ts), igual já era feito pro `pixPayload` do Pix direto; não guarda a
    // imagem em base64 no banco. Expira em `mpPixExpiresAt` — depois disso precisa gerar outro.
    mpPixPaymentId: { type: String, default: '' },
    mpPixQrCode: { type: String, default: '' },
    mpPixExpiresAt: { type: Date },
    // Snapshot da chave do vendedor no momento do pedido (se ele trocar a chave depois, o QR
    // já gerado continua valendo pro pagamento em aberto).
    pixKey: { type: String, default: '' },
    pixPayload: { type: String, default: '' },
    paidAt: { type: Date },
    // Comprador avisando "já paguei" num Pix direto — não confirma o pagamento sozinho (só o
    // vendedor pode, ver PATCH .../payment-groups/paid), só avisa e dá ao comprador um estado de
    // "aguardando" em vez de ficar travado sem nada pra fazer na tela do pedido.
    buyerMarkedPaidAt: { type: Date },
    // Quando um pedido Pix direto é cancelado, o lojista pode confirmar que o cancelamento é definitivo
    // (sem Pix recebido), ocultando de vez o botão "Confirmar Pix e reativar pedido".
    cancelConfirmedAt: { type: Date },
    // Marca se a comissão/saldo desse grupo já foi processada (ver commission.ts) — evita creditar
    // duas vezes quando a confirmação do Mercado Pago e o "marcar como entregue" chegam em ordens
    // diferentes (qualquer um dos dois pode acontecer primeiro).
    released: { type: Boolean, default: false },
    // Etiqueta dos Correios comprada via Melhor Envio (ver melhorEnvio.ts e POST
    // /api/admin/orders/:id/payment-groups/:sellerId/ship) — só existe pra grupos com entrega
    // quotedByCep. melhorEnvioId é o id do pedido lá no Melhor Envio (usado se precisar cancelar).
    // `shippedAt` é só o momento em que a etiqueta foi COMPRADA (gasta o saldo do Melhor Envio) —
    // o vendedor pode demorar dias pra realmente levar o pacote na agência. `postedAt` é o
    // vendedor confirmando que postou de verdade (ver PATCH .../payment-groups/posted em
    // index.ts) — é esse campo, não `shippedAt`, que faz o pedido avançar pra "a_caminho"
    // (ver maybeShipOrder em commission.ts).
    trackingCode: { type: String, default: '' },
    labelUrl: { type: String, default: '' },
    melhorEnvioId: { type: String, default: '' },
    shippedAt: { type: Date },
    postedAt: { type: Date },
    deliveredAt: { type: Date },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    // "online" = compra de um cliente cadastrado; "manual" = venda presencial lançada pelo admin.
    channel: { type: String, enum: ['online', 'manual'], default: 'online' },
    buyer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      required: function (this: { channel?: string }) {
        return this.channel !== 'manual';
      },
    },
    customerName: { type: String, default: '', trim: true, maxlength: 80 },
    customerContact: { type: String, default: '', trim: true, maxlength: 120 },
    items: { type: [orderItemSchema], required: true, validate: (v: unknown[]) => v.length > 0 },
    deliveryId: { type: String, required: true },
    deliveryRegion: { type: String, required: true },
    deliveryFee: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ORDER_STATUSES, default: 'pendente' },
    notes: { type: String, default: '', maxlength: 300 },
    paymentGroups: { type: [orderPaymentGroupSchema], default: [] },
    // Snapshot do cupom (por código, não ref) — excluir o cupom depois não mexe no histórico.
    couponCode: { type: String, default: '', trim: true, uppercase: true },
    couponDiscount: { type: Number, default: 0, min: 0 },
    // true = estoque já baixado na vitrine (pedidos antigos, vendas manuais, leilões e pedidos
    // já pagos). false = pedido online aguardando confirmação de pagamento sem travar a vitrine.
    stockDeducted: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON },
);
orderSchema.index({ buyer: 1, createdAt: -1 });
orderSchema.index({ couponCode: 1, buyer: 1 }, { partialFilterExpression: { couponCode: { $gt: '' } } });
orderSchema.index({ 'paymentGroups.seller': 1, createdAt: -1 });

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    icon: { type: String, default: '🔔' },
    title: { type: String, required: true, trim: true },
    body: { type: String, default: '', trim: true },
    // Caminho interno pra onde o clique leva (ex.: "/pedido/123"). Vazio = sem link.
    link: { type: String, default: '' },
    read: { type: Boolean, default: false },
    status: { type: String, enum: ['ativa', 'arquivada', 'excluida'], default: 'ativa' },
  },
  { timestamps: true, toJSON },
);
notificationSchema.index({ user: 1, status: 1, createdAt: -1 });

// Um registro por item vendido sujeito a comissão (produto lacrado/deck de vendedor comum),
// gravado quando o pedido é marcado como entregue — dá ao admin um extrato auditável de quanto
// cada vendedor deve/pagou, e é a fonte de verdade por trás do saldo do vendedor.
const commissionLedgerEntrySchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String, required: true },
    category: { type: String, enum: [...CATEGORIES, 'leilao'], required: true },
    qty: { type: Number, required: true, min: 1 },
    grossAmount: { type: Number, required: true, min: 0 },
    ratePercent: { type: Number, required: true, min: 0 },
    commissionAmount: { type: Number, required: true, min: 0 },
  },
  { timestamps: true, toJSON },
);
commissionLedgerEntrySchema.index({ order: 1, seller: 1 });
export const CommissionLedgerEntry = model('CommissionLedgerEntry', commissionLedgerEntrySchema);

// Pedido de saque: o vendedor solicita, o admin recebe notificação e manda o Pix manualmente
// (mesmo modelo "saque manual" da LigaSegura) — ver POST/PATCH /api/sellers/me/withdrawals
// e /api/admin/withdrawals em index.ts.
const withdrawalRequestSchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    pixKey: { type: String, required: true },
    pixKeyType: { type: String, enum: PIX_KEY_TYPES, required: true },
    status: { type: String, enum: ['pendente', 'pago', 'recusado'], default: 'pendente', index: true },
    resolvedAt: { type: Date },
    note: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true, toJSON },
);
export const WithdrawalRequest = model('WithdrawalRequest', withdrawalRequestSchema);

// Avaliação de um comprador sobre um vendedor, feita depois que o pedido é marcado como
// entregue — 1 a 5 estrelas + comentário, igual Mercado Livre/Shopee. Um registro por
// (pedido, vendedor): o comprador avalia cada vendedor presente no pedido uma única vez.
// Seller.ratingAvg/ratingCount ficam em cache a partir disso — ver recomputeSellerRating em
// reviews.ts, chamado sempre que uma avaliação nova é criada.
const reviewSchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buyerName: { type: String, required: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    shippingStars: { type: Number, required: true, min: 1, max: 5 },
    packagingStars: { type: Number, required: true, min: 1, max: 5 },
    accuracyStars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { timestamps: true, toJSON },
);
reviewSchema.index({ order: 1, seller: 1 }, { unique: true });
reviewSchema.index({ seller: 1, createdAt: -1 });
export const Review = model('Review', reviewSchema);

// Catálogo de produtos lacrados (boosters, boxes, acessórios) espelhado da TCGplayer via
// tcgcsv.com — ver scripts/sync-sealed-products.ts. Permite ao vendedor buscar pelo nome e
// preencher o anúncio com foto e coleção reais, igual a busca de carta avulsa já faz.
const sealedProductSchema = new Schema(
  {
    tcgplayerId: { type: Number, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    setName: { type: String, default: '', trim: true },
    imageUrl: { type: String, default: '' },
    imageZoomUrl: { type: String, default: '' },
    sourceUrl: { type: String, default: '' },
  },
  { timestamps: true, toJSON },
);
sealedProductSchema.index({ name: 1 });
export const SealedProduct = model('SealedProduct', sealedProductSchema);

export const Seller = model('Seller', sellerSchema);
export const Product = model('Product', productSchema);
export const User = model('User', userSchema);
export const Order = model('Order', orderSchema);
export const Notification = model('Notification', notificationSchema);

const deliveryOptionSchema = new Schema(
  {
    id: { type: String, required: true },
    region: { type: String, required: true },
    time: { type: String, required: true },
    // Valor de referência/reserva: mostrado como frete fixo quando quotedByCep é false, e usado
    // como fallback quando quotedByCep é true mas a cotação real (Melhor Envio) não rolou.
    fee: { type: Number, required: true, min: 0 },
    freeAbove: { type: Number, min: 0 },
    description: { type: String, default: '' },
    // true = frete real só se sabe cotando pelo CEP do comprador (ver POST /api/delivery/quote e
    // melhorEnvio.ts) — o `fee` acima nunca é cobrado nesse caso, só serve de fallback.
    quotedByCep: { type: Boolean, default: false },
  },
  { _id: false },
);

// Logo de parceiro exibida na home (seção "Parceiros") — lista administrável, sem lógica de
// negócio própria (diferente de deliveryOptionSchema, que o checkout consulta por id).
const partnerSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    imageUrl: { type: String, required: true, trim: true },
    url: { type: String, default: '', trim: true },
  },
  { _id: false },
);

// Documento único (key = platform) com as configurações editáveis pelo admin.
const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'platform' },
    deliveryOptions: { type: [deliveryOptionSchema], default: [] },
    partners: { type: [partnerSchema], default: [] },
    contactEmail: { type: String, default: '', trim: true },
    contactWhatsapp: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    instagramUrl: { type: String, default: '', trim: true },
    whatsappCommunityUrl: { type: String, default: '', trim: true },
    // Melhor Envio (agregador que cota Correios sem precisar de contrato próprio) — ver
    // melhorEnvio.ts. Sem token, o frete da região "costa" continua com o valor fixo cadastrado
    // acima; com token, a cotação real (por CEP do comprador) substitui o valor fixo no checkout.
    melhorEnvioToken: { type: String, default: '', trim: true },
    melhorEnvioSandbox: { type: Boolean, default: true },
    originZip: { type: String, default: '', trim: true },
    // Endereço completo e identidade de quem envia — só a cotação usa o CEP sozinho; comprar o
    // frete e gerar a etiqueta de verdade (ver melhorEnvio.ts) exige tudo isso.
    originName: { type: String, default: '', trim: true },
    originDocument: { type: String, default: '', trim: true },
    originPhone: { type: String, default: '', trim: true },
    originEmail: { type: String, default: '', trim: true },
    originStreet: { type: String, default: '', trim: true },
    originNumber: { type: String, default: '', trim: true },
    originComplement: { type: String, default: '', trim: true },
    originNeighborhood: { type: String, default: '', trim: true },
    originCity: { type: String, default: '', trim: true },
    originState: { type: String, default: '', trim: true },
    pickupAddress: {
      type: String,
      default: 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000',
      trim: true,
    },
    pickupInstructions: {
      type: String,
      default: 'Retirada no balcão da loja. Apresente o comprovante ou número do pedido ao chegar.',
      trim: true,
    },
    minOrderSubtotal: {
      type: Number,
      default: 10,
      min: 0,
    },
  },
  { timestamps: true },
);
export const Settings = model('Settings', settingsSchema);

// Contagem anônima de páginas vistas por dia (sem dados pessoais).
const pageViewSchema = new Schema({
  day: { type: String, required: true },
  path: { type: String, required: true },
  views: { type: Number, default: 0 },
  // Marca registros gerados pelo botão "dados de exemplo" pra dar pra limpar depois.
  demo: { type: Boolean, default: false },
});
pageViewSchema.index({ day: 1, path: 1 }, { unique: true });

// Um registro por visitante (id aleatório do navegador) por dia — para contar visitantes únicos.
const visitorSchema = new Schema(
  {
    day: { type: String, required: true },
    vid: { type: String, required: true },
    demo: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
visitorSchema.index({ day: 1, vid: 1 }, { unique: true });
visitorSchema.index({ createdAt: 1 }, { expireAfterSeconds: 120 * 24 * 3600 });

export const PageView = model('PageView', pageViewSchema);
export const Visitor = model('Visitor', visitorSchema);

// --- Leilões (Auctions) ---

const auctionSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    cardId: { type: String, default: '', trim: true },
    game: { type: String, enum: GAME_IDS, default: 'pokemon', required: true },
    setName: { type: String, default: '', trim: true },
    rarity: { type: String, default: '', trim: true },
    condition: { type: String, enum: CONDITIONS, default: 'NM' },
    photos: { type: [String], default: [] },

    startingPrice: { type: Number, required: true, min: 0 },
    currentPrice: { type: Number, required: true, min: 0 },
    currentWinner: { type: Schema.Types.ObjectId, ref: 'User' },
    currentWinningBid: { type: Schema.Types.ObjectId, ref: 'Bid' },
    totalBids: { type: Number, default: 0, min: 0 },

    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date, required: true, index: true },
    antiSnipingSeconds: { type: Number, default: 120 },
    lastExtendedAt: { type: Date },

    status: {
      type: String,
      enum: ['draft', 'scheduled', 'active', 'ended', 'cancelled'],
      default: 'scheduled',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['none', 'pending', 'paid', 'defaulted'],
      default: 'none',
      index: true,
    },

    finalWinner: { type: Schema.Types.ObjectId, ref: 'User' },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    paymentDeadline: { type: Date },
    paymentWindowHours: { type: Number, default: 48, min: 1 },

    secondPlace: {
      user: { type: Schema.Types.ObjectId, ref: 'User' },
      bid: { type: Schema.Types.ObjectId, ref: 'Bid' },
      amount: { type: Number },
      offeredAt: { type: Date },
      deadline: { type: Date },
    },

    seller: { type: Schema.Types.ObjectId, ref: 'Seller' },
    sellerName: { type: String, default: '', trim: true },
    commissionRatePercent: { type: Number, default: 5 },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, toJSON }
);

auctionSchema.index({ status: 1, endTime: 1 });
auctionSchema.index({ status: 1, startTime: 1 });

const bidSchema = new Schema(
  {
    auctionId: { type: Schema.Types.ObjectId, ref: 'Auction', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    maxBid: { type: Number, required: true, min: 0 },
    placedAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['active', 'outbid', 'won', 'second_chance', 'defaulted'],
      default: 'active',
    },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
  },
  { timestamps: true, toJSON }
);

bidSchema.index({ auctionId: 1, createdAt: -1 });
bidSchema.index({ auctionId: 1, maxBid: -1 });

// --- Spoilers / Sneak Peeks de Leilão ---
const auctionSpoilerSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    imageUrl: { type: String, required: true, trim: true },
    setName: { type: String, required: true, trim: true },
    game: { type: String, default: 'pokemon', required: true },
    description: { type: String, default: '', trim: true },
    estimatedDate: { type: String, default: '', trim: true },
    active: { type: Boolean, default: true, index: true },
    seller: { type: Schema.Types.ObjectId, ref: 'Seller' },
    sellerName: { type: String, default: '', trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, toJSON }
);

auctionSpoilerSchema.index({ active: 1, createdAt: -1 });

// Cupom criado pelo admin. Desconta só a parte do carrinho vendida pela loja oficial (ver
// coupons.ts) — o dinheiro dela já é da plataforma, então nenhum vendedor terceiro recebe menos.
// Usos são contados direto nos pedidos não cancelados, sem contador separado.
const couponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 30 },
    type: { type: String, enum: COUPON_TYPES, required: true },
    // % (1–100) pra "percentual", R$ pra "fixo", ignorado em "frete_gratis".
    value: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    minOrderValue: { type: Number, default: 0, min: 0 },
    usageLimit: { type: Number, default: null, min: 1 },
    usageLimitPerUser: { type: Number, default: null, min: 1 },
    note: { type: String, default: '', trim: true, maxlength: 200 },
  },
  { timestamps: true, toJSON },
);
export const Coupon = model('Coupon', couponSchema);
export type CouponDoc = InstanceType<typeof Coupon>;

// Estoque arquivado vindo do MYP Cards: fica guardado nas configs do lojista para conferência,
// edição de preço/estoque e publicação 100% manual na vitrine (Product).
const mypArchivedItemSchema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    mypUsername: { type: String, required: true, lowercase: true, trim: true },
    mypStockKey: { type: String, required: true, trim: true },
    mypProductId: { type: String, default: '', trim: true },
    mypCardCode: { type: String, default: '', trim: true },
    mypUrl: { type: String, default: '', trim: true },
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
    mypPrice: { type: Number, required: true, min: 0 },
    mypStock: { type: Number, required: true, min: 0 },
    customPrice: { type: Number, required: true, min: 0 },
    customStock: { type: Number, required: true, min: 0 },
    syncState: { type: String, enum: MYP_SYNC_STATES, default: 'arquivado', index: true },
    publishedProductId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    publishedPrice: { type: Number, default: null },
    publishedStock: { type: Number, default: null },
    lastSeenAt: { type: Date, required: true },
  },
  { timestamps: true, toJSON },
);
mypArchivedItemSchema.index({ seller: 1, mypStockKey: 1 }, { unique: true });
mypArchivedItemSchema.index({ seller: 1, syncState: 1, game: 1 });
export const MypArchivedItem = model('MypArchivedItem', mypArchivedItemSchema);
export type MypArchivedItemDoc = InstanceType<typeof MypArchivedItem>;

export const Auction = model('Auction', auctionSchema);
export const Bid = model('Bid', bidSchema);
export const AuctionSpoiler = model('AuctionSpoiler', auctionSpoilerSchema);

export type UserDoc = InstanceType<typeof User>;
export type ProductDoc = InstanceType<typeof Product>;
export type OrderDoc = InstanceType<typeof Order>;
export type AuctionDoc = InstanceType<typeof Auction>;
export type BidDoc = InstanceType<typeof Bid>;
export type AuctionSpoilerDoc = InstanceType<typeof AuctionSpoiler>;
export type IAuction = AuctionDoc;
export type IBid = BidDoc;
export type IAuctionSpoiler = AuctionSpoilerDoc;
export type SellerDoc = HydratedDocument<InferSchemaType<typeof sellerSchema>>;
export type OrderItem = InferSchemaType<typeof orderItemSchema>;
export type OrderPaymentGroup = InferSchemaType<typeof orderPaymentGroupSchema>;
