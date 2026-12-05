import type { ReactNode } from 'react';
import { CardsIcon, HomeIcon, ShopIcon, TagIcon, TruckIcon, UsersIcon } from '../components/Icons';

/** Itens do menu principal — compartilhados pela Scene (home) e pelo header compacto (demais páginas). */
export const MENU: { to: string; label: string; icon: ReactNode; end?: boolean; badge?: string }[] = [
  { to: '/', label: 'Início', icon: <HomeIcon />, end: true },
  { to: '/produtos', label: 'Produtos', icon: <TagIcon /> },
  { to: '/lojas', label: 'Lojas', icon: <UsersIcon /> },
  { to: '/leiloes', label: 'Leilões', icon: <span>🔨</span> },
  { to: '/colecoes', label: 'Coleções', icon: <CardsIcon /> },
  { to: '/vender', label: 'Vender', icon: <ShopIcon /> },
  { to: '/entrega', label: 'Entrega', icon: <TruckIcon /> },
];
