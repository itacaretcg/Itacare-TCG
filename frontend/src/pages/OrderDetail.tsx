import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, brl, ORDER_STATUS_LABEL, type Order } from '../lib/api';
import { CheckIcon, ClockIcon, TruckIcon } from '../components/Icons';

const STEPS: { id: Order['status']; label: string }[] = [
  { id: 'pendente', label: 'Pedido recebido' },
  { id: 'confirmado', label: 'Confirmado pelo vendedor' },
  { id: 'a_caminho', label: 'A caminho' },
  { id: 'entregue', label: 'Entregue' },
];

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function OrderDetail() {
  const { id = '' } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.order(id).then(setOrder).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!order) return <p className="empty">Carregando...</p>;

  const stepIndex = order.status === 'cancelado' ? -1 : STEPS.findIndex((s) => s.id === order.status);

  return (
    <section className="section">
      <Link to="/pedidos" className="link">← Meus pedidos</Link>
      <div className="card order-detail">
        <header className="order-detail-head">
          <div>
            <p className="kicker">Pedido</p>
            <h1>#{order.id.slice(-6).toUpperCase()}</h1>
            <p className="muted">{new Date(order.createdAt).toLocaleString('pt-BR')}</p>
          </div>
          <span className={`pill order-${order.status}`}>{ORDER_STATUS_LABEL[order.status]}</span>
        </header>

        {order.status === 'cancelado' ? (
          <p className="error">Este pedido foi cancelado.</p>
        ) : (
          <ol className="tracker">
            {STEPS.map((s, i) => (
              <li key={s.id} className={i <= stepIndex ? 'done' : ''}>
                <span className="tracker-dot">{i < stepIndex ? <CheckIcon /> : i === stepIndex ? <TruckIcon /> : <ClockIcon />}</span>
                <span>{s.label}</span>
              </li>
            ))}
          </ol>
        )}

        <h3>Itens</h3>
        <div className="rows">
          {order.items.map((i) => (
            <div key={i.product} className="row-card order-item-row">
              <div className="row-info">
                <strong>{i.name}</strong>
                <span className="muted">Vendido por {i.sellerName} · {i.qty} × {brl(i.price)}</span>
              </div>
              <span className="price">{brl(i.price * i.qty)}</span>
            </div>
          ))}
        </div>

        {order.notes && (
          <p className="muted"><strong>Observações:</strong> {order.notes}</p>
        )}

        <dl className="totals">
          <div><dt>Subtotal</dt><dd>{brl(order.subtotal)}</dd></div>
          <div><dt>Entrega ({order.deliveryRegion})</dt><dd>{order.deliveryFee === 0 ? 'Grátis' : brl(order.deliveryFee)}</dd></div>
          <div className="grand"><dt>Total</dt><dd>{brl(order.total)}</dd></div>
        </dl>
        <p className="muted small">Pagamento combinado direto com o(s) vendedor(es) — Pix ou na entrega.</p>
      </div>
    </section>
  );
}
