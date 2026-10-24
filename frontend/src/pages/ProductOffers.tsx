import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, type Product } from '../lib/api';
import { ProductRow } from '../components/ProductCard';
import PageTitle from '../components/PageTitle';
import { UsersIcon } from '../components/Icons';

/** "Mesma carta/produto, vários vendedores" — comparação de ofertas pelo catalogRef (igual
 * "Ver ofertas" do MyPcards), ordenada do menor pro maior preço (o backend já devolve assim). */
export default function ProductOffers() {
  const { catalogRef = '' } = useParams();
  const [offers, setOffers] = useState<Product[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setOffers(null);
    setError('');
    api.productOffers(catalogRef).then(setOffers).catch((e: Error) => setError(e.message));
  }, [catalogRef]);

  if (error) return <p className="error">{error}</p>;
  if (!offers) return <p className="empty">Carregando...</p>;

  const name = offers[0]?.name ?? 'Produto';

  return (
    <section className="section">
      <PageTitle
        icon={<UsersIcon />}
        title={name}
        subtitle={offers.length > 0 ? `${offers.length} vendedor${offers.length === 1 ? '' : 'es'} · do menor pro maior preço` : 'Nenhum vendedor ativo no momento'}
        backTo="/produtos"
      />
      {offers.length === 0 ? (
        <p className="empty">Não há mais ofertas ativas pra esse produto.</p>
      ) : (
        <div className="rows">
          {offers.map((p) => <ProductRow key={p.id} product={p} />)}
        </div>
      )}
    </section>
  );
}
