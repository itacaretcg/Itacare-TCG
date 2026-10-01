import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { CARD_TYPES, CATEGORIES, CONDITIONS, ORDER_STATUSES, PRODUCT_STATUSES, RARITIES } from './data.js';

// Expõe `id` (string) em vez de `_id`/`__v` no JSON devolvido pela API.
const toJSON = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    delete ret._id;
    return ret;
  },
};

const sellerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    city: { type: String, required: true, trim: true },
    bio: { type: String, default: '', trim: true, maxlength: 400 },
    // Dono da loja (conta que gerencia os anúncios). Ausente nos vendedores de exemplo (seed).
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  },
  { timestamps: true, toJSON },
);

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    category: { type: String, enum: CATEGORIES, required: true },
    type: { type: String, enum: CARD_TYPES, required: true },
    condition: { type: String, enum: CONDITIONS, default: 'NM' },
    rarity: { type: String, enum: RARITIES, default: 'common' },
    setName: { type: String, default: '', trim: true },
    seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true },
    stock: { type: Number, default: 1, min: 0 },
    status: { type: String, enum: PRODUCT_STATUSES, default: 'pendente' },
    soldCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, toJSON },
);
productSchema.index({ status: 1, createdAt: -1 });
productSchema.index({ status: 1, category: 1 });
productSchema.index({ status: 1, price: 1 });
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
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: { type: [orderItemSchema], required: true, validate: (v: unknown[]) => v.length > 0 },
    deliveryId: { type: String, required: true },
    deliveryRegion: { type: String, required: true },
    deliveryFee: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ORDER_STATUSES, default: 'pendente' },
    notes: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true, toJSON },
);
orderSchema.index({ buyer: 1, createdAt: -1 });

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

export const Seller = model('Seller', sellerSchema);
export const Product = model('Product', productSchema);
export const User = model('User', userSchema);
export const Order = model('Order', orderSchema);
export const Notification = model('Notification', notificationSchema);

export type UserDoc = InstanceType<typeof User>;
export type ProductDoc = InstanceType<typeof Product>;
export type SellerDoc = HydratedDocument<InferSchemaType<typeof sellerSchema>>;
export type OrderItem = InferSchemaType<typeof orderItemSchema>;
