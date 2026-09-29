import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Product } from './api';
import { useAuth } from './auth';

interface WishlistValue {
  ids: Set<string>;
  items: Product[];
  loading: boolean;
  toggle: (product: Product) => void;
  has: (id: string) => boolean;
}

const WishlistContext = createContext<WishlistValue | null>(null);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    setLoading(true);
    api
      .wishlist()
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [user?.id]);

  const value = useMemo<WishlistValue>(() => {
    const ids = new Set(items.map((p) => p.id));
    return {
      ids,
      items,
      loading,
      has: (id) => ids.has(id),
      toggle: (product) => {
        if (!user) return;
        const already = ids.has(product.id);
        // Otimista: atualiza a tela antes da resposta do servidor.
        setItems((prev) => (already ? prev.filter((p) => p.id !== product.id) : [product, ...prev]));
        const call = already ? api.removeWishlist(product.id) : api.addWishlist(product.id);
        call.catch(() => {
          // Desfaz se a chamada falhar.
          setItems((prev) => (already ? [product, ...prev] : prev.filter((p) => p.id !== product.id)));
        });
      },
    };
  }, [items, loading, user]);

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist fora do WishlistProvider');
  return ctx;
}
