export type Category = 'booster' | 'single' | 'box' | 'acessorio';
export type CardType =
  | 'grass'
  | 'fire'
  | 'water'
  | 'lightning'
  | 'psychic'
  | 'fighting'
  | 'darkness'
  | 'metal'
  | 'colorless';
export type ProductStatus = 'ativo' | 'pendente' | 'inativo';
export type Condition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'holo' | 'ultra' | 'secret';
export type OrderStatus = 'pendente' | 'confirmado' | 'a_caminho' | 'entregue' | 'cancelado';

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  category: Category;
  type: CardType;
  condition: Condition;
  rarity: Rarity;
  setName: string;
  seller: string;
  sellerId: string;
  stock: number;
  soldCount: number;
  status: ProductStatus;
  createdAt: string;
}

export interface ProductPage {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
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
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface AdminSeller {
  id: string;
  name: string;
  email: string;
  city: string;
  createdAt: string;
  products: number;
}

export interface Seller {
  id: string;
  name: string;
  email: string;
  city: string;
  bio: string;
  createdAt: string;
}

export interface SellerStorefront extends Seller {
  products: Product[];
}

export interface DeliveryOption {
  id: string;
  region: string;
  time: string;
  fee: number;
  freeAbove: number;
  description: string;
}

export interface AdminStats {
  monthlySales: number;
  newUsers: number;
  deliveries: number;
  pendingProducts: number;
  salesSeries: { month: string; value: number }[];
  usersSeries: number[];
  deliveriesSeries: number[];
}

export interface OrderItem {
  product: string;
  name: string;
  price: number;
  qty: number;
  seller: string;
  sellerName: string;
}

export interface Order {
  id: string;
  buyer: string | { id: string; name: string; email: string };
  items: OrderItem[];
  deliveryId: string;
  deliveryRegion: string;
  deliveryFee: number;
  subtotal: number;
  total: number;
  status: OrderStatus;
  notes: string;
  createdAt: string;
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
async function request<T>(path: string, init?: RequestInit, attempt = 0): Promise<T> {
  const isGet = !init?.method || init.method === 'GET';
  const retryOrFail = async (): Promise<T> => {
    // ~12s de fôlego no total (500ms, 1s, 1.5s ... até 3s por tentativa) — cobre o tempo comum
    // de a API conectar no MongoDB Atlas ao subir.
    if (isGet && attempt < 6) {
      await sleep(Math.min(3000, 500 * (attempt + 1)));
      return request<T>(path, init, attempt + 1);
    }
    throw new ApiError('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.', 0);
  };

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    });
  } catch {
    return retryOrFail();
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  if (!res.ok && !isJson) return retryOrFail();
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.message ?? 'Erro ao comunicar com o servidor', res.status);
  }
  return res.json() as Promise<T>;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') usp.set(k, String(v));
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
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    // Upload multipart: não passa pelo request() genérico, que sempre monta JSON.
    const res = await fetch('/api/uploads/avatar', { method: 'POST', body: form });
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
  stats: () => request<{ products: number; sellers: number; orders: number }>('/stats'),
  products: (params: Record<string, string | number | undefined> = {}) => request<ProductPage>(`/products?${qs(params)}`),
  featured: () => request<Product[]>('/products/featured'),
  latest: () => request<Product[]>('/products/latest'),
  product: (id: string) => request<Product>(`/products/${id}`),
  delivery: () => request<DeliveryOption[]>('/delivery'),

  // Vendedores / loja
  registerSeller: (data: { city: string; bio?: string }) =>
    request<Seller>('/sellers', { method: 'POST', body: JSON.stringify(data) }),
  mySeller: () => request<Seller>('/sellers/me'),
  updateMySeller: (data: { city?: string; bio?: string }) =>
    request<Seller>('/sellers/me', { method: 'PATCH', body: JSON.stringify(data) }),
  sellerStorefront: (id: string) => request<SellerStorefront>(`/sellers/${id}`),
  myProducts: () => request<Product[]>('/products/mine/list'),
  createProduct: (data: {
    name: string;
    description: string;
    price: number;
    category: Category;
    type: CardType;
    condition: Condition;
    rarity: Rarity;
    setName: string;
    stock: number;
  }) => request<Product>('/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: string, data: Partial<{ name: string; description: string; price: number; stock: number; condition: Condition; rarity: Rarity; setName: string }>) =>
    request<Product>(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProduct: (id: string) => request<{ ok: true }>(`/products/${id}`, { method: 'DELETE' }),

  // Favoritos
  wishlist: () => request<Product[]>('/wishlist'),
  addWishlist: (productId: string) => request<{ ok: true }>(`/wishlist/${productId}`, { method: 'POST' }),
  removeWishlist: (productId: string) => request<{ ok: true }>(`/wishlist/${productId}`, { method: 'DELETE' }),

  // Pedidos
  checkout: (data: { items: { productId: string; qty: number }[]; deliveryId: string; notes?: string }) =>
    request<Order>('/orders', { method: 'POST', body: JSON.stringify(data) }),
  myOrders: () => request<Order[]>('/orders'),
  order: (id: string) => request<Order>(`/orders/${id}`),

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
  adminOrders: () => request<Order[]>('/admin/orders'),
  setStatus: (id: string, status: ProductStatus) =>
    request<Product>(`/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  setOrderStatus: (id: string, status: OrderStatus) =>
    request<Order>(`/admin/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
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

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Rara',
  holo: 'Holo Rara',
  ultra: 'Ultra Rara',
  secret: 'Secreta',
};

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pendente: 'Pendente',
  confirmado: 'Confirmado',
  a_caminho: 'A caminho',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};
