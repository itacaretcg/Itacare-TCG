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
  sourceUrl?: string;
  setRef?: string;
  game?: string;
  marketPrice?: MarketPrice;
};

export interface TcgCardProvider {
  readonly gameId: string;
  searchCards(q: string): Promise<CardSearchResult[]>;
  resolveCardById?(id: string): Promise<CardSearchResult | null>;
}

