import { Link } from 'react-router-dom';
import { useWishlist } from '../lib/wishlist';
import ProductCard from '../components/ProductCard';
import { HeartIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function Wishlist() {
  const { items, loading: wishLoading } = useWishlist();

  return (
    <section className="section">
      <PageTitle icon={<HeartIcon filled />} title="Meus favoritos" subtitle="Os itens que você quer de olho." backTo="/perfil" />
      {wishLoading ? (
        <p className="empty">Carregando...</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><HeartIcon /></span>
          <p>Você ainda não favoritou nenhum produto.</p>
          <Link to="/produtos" className="btn btn-blue">Ver produtos</Link>
        </div>
      ) : (
        <div className="grid-4">
          {items.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </section>
  );
}
