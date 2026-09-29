import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from './api';

interface CartItem {
  product: Product;
  qty: number;
}

interface CartValue {
  items: CartItem[];
  count: number;
  total: number;
  add: (product: Product) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartValue | null>(null);
const KEY = 'itacare-cart-v2';

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* armazenamento indisponível */
    }
  }, [items]);

  const value = useMemo<CartValue>(
    () => ({
      items,
      count: items.reduce((n, i) => n + i.qty, 0),
      total: items.reduce((n, i) => n + i.qty * i.product.price, 0),
      add: (product) =>
        setItems((prev) => {
          const found = prev.find((i) => i.product.id === product.id);
          const max = Math.max(1, product.stock);
          return found
            ? prev.map((i) => (i.product.id === product.id ? { ...i, qty: Math.min(max, i.qty + 1) } : i))
            : [...prev, { product, qty: 1 }];
        }),
      setQty: (id, qty) =>
        setItems((prev) =>
          prev.map((i) => (i.product.id === id ? { ...i, qty: Math.max(1, Math.min(Math.max(1, i.product.stock), qty)) } : i)),
        ),
      remove: (id) => setItems((prev) => prev.filter((i) => i.product.id !== id)),
      clear: () => setItems([]),
    }),
    [items],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart fora do CartProvider');
  return ctx;
}
