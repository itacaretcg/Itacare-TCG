import type { ReactNode } from 'react';
import { HomeIcon, ShopIcon, TagIcon, TruckIcon } from '../components/Icons';

/** Itens do menu principal — compartilhados pela Scene (home) e pelo header compacto (demais páginas). */
export const MENU: { to: string; label: string; icon: ReactNode; end?: boolean }[] = [
  { to: '/', label: 'Início', icon: <HomeIcon />, end: true },
  { to: '/produtos', label: 'Produtos', icon: <TagIcon /> },
  { to: '/vender', label: 'Vender', icon: <ShopIcon /> },
  { to: '/entrega', label: 'Entrega', icon: <TruckIcon /> },
];
