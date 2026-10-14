import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface CartDrawerValue {
  open: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const CartDrawerContext = createContext<CartDrawerValue | null>(null);

/** Estado de aberto/fechado da sidebar do carrinho — separado do estado dos itens (cart.tsx)
 * porque tanto a Scene (home) quanto o CompactHeader (demais páginas) precisam abrir a mesma
 * instância, montada uma única vez em App.tsx. */
export function CartDrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo<CartDrawerValue>(() => ({ open, openDrawer: () => setOpen(true), closeDrawer: () => setOpen(false) }), [open]);
  return <CartDrawerContext.Provider value={value}>{children}</CartDrawerContext.Provider>;
}

export function useCartDrawer() {
  const ctx = useContext(CartDrawerContext);
  if (!ctx) throw new Error('useCartDrawer precisa estar dentro de <CartDrawerProvider>');
  return ctx;
}
