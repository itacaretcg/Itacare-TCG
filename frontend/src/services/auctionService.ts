/**
 * Client de API para o Subsistema de Leilões
 * Itacaré TCG
 */

const API_BASE = ((import.meta as unknown as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? '').replace(/\/+$/, '') || '/api';

export interface PublicAuction {
  id: string;
  title: string;
  description?: string;
  cardId?: string;
  game: string;
  setName?: string;
  rarity?: string;
  condition: 'NM' | 'SP' | 'MP' | 'HP' | 'DMG';
  photos: string[];
  startingPrice: number;
  currentPrice: number;
  totalBids: number;
  minNextBid: number;
  currentWinnerMasked: string | null;
  startTime: string;
  endTime: string;
  status: 'draft' | 'scheduled' | 'active' | 'ended' | 'cancelled';
  paymentStatus: 'none' | 'pending' | 'paid' | 'defaulted';
  paymentWindowHours?: number;
  antiSnipingSeconds: number;
  lastExtendedAt?: string;
  createdAt: string;
}

export interface PublicBid {
  id: string;
  placedAmount: number;
  userMasked: string;
  createdAt: string;
  status: 'active' | 'outbid' | 'won' | 'second_chance';
}

export interface PublicAuctionSpoiler {
  id: string;
  _id?: string;
  title: string;
  imageUrl: string;
  setName: string;
  game: string;
  description?: string;
  estimatedDate?: string;
  active: boolean;
  createdAt: string;
}

export interface AuctionListResponse {
  auctions: PublicAuction[];
  total: number;
  page: number;
  pages: number;
}

export interface AuctionDetailResponse {
  auction: PublicAuction;
  bids: PublicBid[];
}

export interface BidResponse {
  success: boolean;
  currentPrice: number;
  isWinning: boolean;
  extended: boolean;
  message: string;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...init,
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Erro ao comunicar com o servidor');
  }
  return body as T;
}

export async function fetchAuctions(params?: {
  status?: string;
  game?: string;
  page?: number;
  limit?: number;
}): Promise<AuctionListResponse> {
  const usp = new URLSearchParams();
  if (params?.status && params.status !== 'all') usp.set('status', params.status);
  if (params?.game && params.game !== 'all') usp.set('game', params.game);
  if (params?.page) usp.set('page', String(params.page));
  if (params?.limit) usp.set('limit', String(params.limit));

  const query = usp.toString() ? `?${usp.toString()}` : '';
  return apiRequest<AuctionListResponse>(`/auctions${query}`);
}

export async function fetchAuctionDetail(id: string): Promise<AuctionDetailResponse> {
  return apiRequest<AuctionDetailResponse>(`/auctions/${id}`);
}

export async function placeBid(id: string, maxBid: number): Promise<BidResponse> {
  return apiRequest<BidResponse>(`/auctions/${id}/bid`, {
    method: 'POST',
    body: JSON.stringify({ maxBid }),
  });
}

export async function createAdminAuction(data: {
  title: string;
  description?: string;
  cardId?: string;
  game: string;
  setName?: string;
  rarity?: string;
  condition: string;
  photos: string[];
  startingPrice: number;
  startTime: string;
  endTime: string;
  antiSnipingSeconds?: number;
  paymentWindowHours?: number;
  startImmediately?: boolean;
}): Promise<{ auction: PublicAuction }> {
  return apiRequest<{ auction: PublicAuction }>('/admin/auctions', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAdminAuction(id: string, data: {
  title?: string;
  description?: string;
  game?: string;
  setName?: string;
  rarity?: string;
  condition?: string;
  photos?: string[];
  startingPrice?: number;
  endTime?: string;
  paymentWindowHours?: number;
}): Promise<{ message: string; auction: PublicAuction }> {
  return apiRequest<{ message: string; auction: PublicAuction }>(`/admin/auctions/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function activateAdminAuction(id: string): Promise<{ message: string; auction: PublicAuction }> {
  return apiRequest<{ message: string; auction: PublicAuction }>(`/admin/auctions/${id}/activate`, {
    method: 'POST',
  });
}

export async function cancelAdminAuction(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/admin/auctions/${id}/cancel`, {
    method: 'POST',
  });
}

export async function deleteAdminAuction(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/admin/auctions/${id}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminAuctions(params?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<AuctionListResponse> {
  const usp = new URLSearchParams();
  if (params?.status && params.status !== 'all') usp.set('status', params.status);
  if (params?.page) usp.set('page', String(params.page));
  if (params?.limit) usp.set('limit', String(params.limit));

  const query = usp.toString() ? `?${usp.toString()}` : '';
  return apiRequest<AuctionListResponse>(`/admin/auctions${query}`);
}

export async function fetchAdminAuctionAudit(id: string): Promise<{ auction: any; bids: any[] }> {
  return apiRequest<{ auction: any; bids: any[] }>(`/admin/auctions/${id}/audit`);
}

export async function fetchAuctionSpoilers(): Promise<{ spoilers: PublicAuctionSpoiler[] }> {
  return apiRequest<{ spoilers: PublicAuctionSpoiler[] }>('/auctions/spoilers');
}

export async function fetchAdminAuctionSpoilers(): Promise<{ spoilers: PublicAuctionSpoiler[] }> {
  return apiRequest<{ spoilers: PublicAuctionSpoiler[] }>('/admin/auctions/spoilers');
}

export async function createAdminAuctionSpoiler(data: {
  title: string;
  imageUrl: string;
  setName: string;
  game: string;
  description?: string;
  estimatedDate?: string;
}): Promise<{ message: string; spoiler: PublicAuctionSpoiler }> {
  return apiRequest<{ message: string; spoiler: PublicAuctionSpoiler }>('/admin/auctions/spoilers', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAdminAuctionSpoiler(id: string, data: {
  title?: string;
  imageUrl?: string;
  setName?: string;
  game?: string;
  description?: string;
  estimatedDate?: string;
}): Promise<{ message: string; spoiler: PublicAuctionSpoiler }> {
  return apiRequest<{ message: string; spoiler: PublicAuctionSpoiler }>(`/admin/auctions/spoilers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteAdminAuctionSpoiler(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/admin/auctions/spoilers/${id}`, {
    method: 'DELETE',
  });
}

export async function notifyPendingAuctionWinners(): Promise<{
  message: string;
  processedAuctions: number;
  winnersNotified: number;
  runnerUpsNotified: number;
  qrGeneratedCount: number;
}> {
  return apiRequest('/admin/auctions/notify-pending-winners', {
    method: 'POST',
  });
}

// ==========================================
// MÉTODOS DO PAINEL DO LOJISTA (/seller/auctions)
// ISOLAMENTO TOTAL: LOJISTA SÓ CONSOME SEUS PRÓPRIOS DADOS
// ==========================================

export async function fetchSellerAuctions(params?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<AuctionListResponse> {
  const usp = new URLSearchParams();
  if (params?.status && params.status !== 'all') usp.set('status', params.status);
  if (params?.page) usp.set('page', String(params.page));
  if (params?.limit) usp.set('limit', String(params.limit));

  const query = usp.toString() ? `?${usp.toString()}` : '';
  return apiRequest<AuctionListResponse>(`/seller/auctions${query}`);
}

export async function createSellerAuction(data: {
  title: string;
  description?: string;
  cardId?: string;
  game: string;
  setName?: string;
  rarity?: string;
  condition: string;
  photos: string[];
  startingPrice: number;
  startTime: string;
  endTime: string;
  antiSnipingSeconds?: number;
  paymentWindowHours?: number;
  startImmediately?: boolean;
}): Promise<{ auction: PublicAuction }> {
  return apiRequest<{ auction: PublicAuction }>('/seller/auctions', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateSellerAuction(id: string, data: {
  title?: string;
  description?: string;
  game?: string;
  setName?: string;
  rarity?: string;
  condition?: string;
  photos?: string[];
  startingPrice?: number;
  endTime?: string;
  paymentWindowHours?: number;
}): Promise<{ message: string; auction: PublicAuction }> {
  return apiRequest<{ message: string; auction: PublicAuction }>(`/seller/auctions/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function activateSellerAuction(id: string): Promise<{ message: string; auction: PublicAuction }> {
  return apiRequest<{ message: string; auction: PublicAuction }>(`/seller/auctions/${id}/activate`, {
    method: 'POST',
  });
}

export async function cancelSellerAuction(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/seller/auctions/${id}/cancel`, {
    method: 'POST',
  });
}

export async function deleteSellerAuction(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/seller/auctions/${id}`, {
    method: 'DELETE',
  });
}

export async function fetchSellerAuctionSpoilers(): Promise<{ spoilers: PublicAuctionSpoiler[] }> {
  return apiRequest<{ spoilers: PublicAuctionSpoiler[] }>('/seller/auctions/spoilers');
}

export async function createSellerAuctionSpoiler(data: {
  title: string;
  imageUrl: string;
  setName: string;
  game: string;
  description?: string;
  estimatedDate?: string;
}): Promise<{ message: string; spoiler: PublicAuctionSpoiler }> {
  return apiRequest<{ message: string; spoiler: PublicAuctionSpoiler }>('/seller/auctions/spoilers', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateSellerAuctionSpoiler(id: string, data: {
  title?: string;
  imageUrl?: string;
  setName?: string;
  game?: string;
  description?: string;
  estimatedDate?: string;
}): Promise<{ message: string; spoiler: PublicAuctionSpoiler }> {
  return apiRequest<{ message: string; spoiler: PublicAuctionSpoiler }>(`/seller/auctions/spoilers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteSellerAuctionSpoiler(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/seller/auctions/spoilers/${id}`, {
    method: 'DELETE',
  });
}
