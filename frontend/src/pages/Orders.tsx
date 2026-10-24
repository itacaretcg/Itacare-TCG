import { useEffect, useState } from 'react';
import { api, type Order } from '../lib/api';
import { PackageIcon } from '../components/Icons';
import OrderList from '../components/OrderList';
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
      <PageTitle icon={<PackageIcon />} title="Meus pedidos" subtitle="Acompanhe cada compra, do pedido à entrega." backTo="/perfil" />
      {error && <p className="error">{error}</p>}
      {busy ? <p className="empty">Carregando...</p> : <OrderList orders={orders} />}
    </section>
  );
}
