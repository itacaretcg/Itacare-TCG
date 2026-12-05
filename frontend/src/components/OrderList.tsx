import { Link } from 'react-router-dom';
import { brl, ORDER_STATUS_LABEL, type Order } from '../lib/api';
import { PackageIcon } from './Icons';

/** Lista de pedidos (cartão por pedido) — usada na página de Pedidos e na aba de Pedidos do perfil. */
export default function OrderList({ orders }: { orders: Order[] }) {
  if (orders.length === 0) {
    return (
      <div className="empty-state">
        <span className="empty-icon"><PackageIcon /></span>
        <p>Você ainda não fez nenhum pedido.</p>
        <Link to="/produtos" className="btn btn-blue">Ver produtos</Link>
      </div>
    );
  }
  return (
    <div className="order-list">
      {orders.map((o) => (
        <Link key={o.id} to={`/pedido/${o.id}`} className="card order-row">
          <div>
            <strong>Pedido #{o.id.slice(-6).toUpperCase()}</strong>
            <p className="muted">{new Date(o.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })} · {o.items.length} {o.items.length === 1 ? 'item' : 'itens'}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className={`pill order-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span>
            {(o.pendingReviewCount ?? 0) > 0 && (
              <span className="pill pendente" title="Você tem loja(s) pendente(s) de avaliação neste pedido">
                ★ Avaliar loja
              </span>
            )}
          </div>
          <strong className="price">{brl(o.total)}</strong>
        </Link>
      ))}
    </div>
  );
}
