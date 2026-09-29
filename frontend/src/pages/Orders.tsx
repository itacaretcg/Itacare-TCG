import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, brl, ORDER_STATUS_LABEL, type Order } from '../lib/api';
import { PackageIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.myOrders().then(setOrders).catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
  }, []);

  return (
    <section className="section">
      <PageTitle icon={<PackageIcon />} title="Meus pedidos" subtitle="Acompanhe cada compra, do pedido à entrega." />
      {error && <p className="error">{error}</p>}
      {busy ? (
        <p className="empty">Carregando...</p>
      ) : orders.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><PackageIcon /></span>
          <p>Você ainda não fez nenhum pedido.</p>
          <Link to="/produtos" className="btn btn-blue">Ver produtos</Link>
        </div>
      ) : (
        <div className="order-list">
          {orders.map((o) => (
            <Link key={o.id} to={`/pedido/${o.id}`} className="card order-row">
              <div>
                <strong>Pedido #{o.id.slice(-6).toUpperCase()}</strong>
                <p className="muted">{new Date(o.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })} · {o.items.length} {o.items.length === 1 ? 'item' : 'itens'}</p>
              </div>
              <span className={`pill order-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span>
              <strong className="price">{brl(o.total)}</strong>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
