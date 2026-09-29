import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, type SellerStorefront as Storefront } from '../lib/api';
import ProductCard from '../components/ProductCard';
import { ShopIcon } from '../components/Icons';

export default function SellerStorefront() {
  const { id = '' } = useParams();
  const [store, setStore] = useState<Storefront | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.sellerStorefront(id).then(setStore).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!store) return <p className="empty">Carregando...</p>;

  return (
    <section className="section">
      <header className="store-head card">
        <span className="store-icon"><ShopIcon /></span>
        <div>
          <h1>{store.name}</h1>
          <p className="muted">{store.city} · vendedor no Itacaré TCG desde {new Date(store.createdAt).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</p>
          {store.bio && <p>{store.bio}</p>}
        </div>
      </header>

      <h2>{store.products.length} {store.products.length === 1 ? 'produto ativo' : 'produtos ativos'}</h2>
      {store.products.length === 0 ? (
        <p className="empty">Este vendedor ainda não tem produtos ativos.</p>
      ) : (
        <div className="grid-4">
          {store.products.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </section>
  );
}
