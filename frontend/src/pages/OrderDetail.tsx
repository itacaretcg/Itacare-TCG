import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, brl, ORDER_STATUS_LABEL, type Order, type PaymentGroup } from '../lib/api';
import { CardPayIcon, CheckIcon, ClockIcon, TruckIcon } from '../components/Icons';

const STEPS: { id: Order['status']; label: string }[] = [
  { id: 'pendente', label: 'Pedido recebido' },
  { id: 'confirmado', label: 'Confirmado pelo vendedor' },
  { id: 'a_caminho', label: 'A caminho' },
  { id: 'entregue', label: 'Entregue' },
];

const PAYMENT_STATUS_LABEL = { pendente: 'Aguardando pagamento', pago: 'Pago', falhou: 'Falhou' } as const;

/** Um bloco por vendedor: cada um tem um destino de pagamento diferente (MP da loja oficial,
 * ou Pix direto do próprio vendedor), então não dá pra pagar o pedido inteiro de uma vez só. */
function PaymentGroupCard({ group, onPay }: { group: PaymentGroup; onPay: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      await onPay();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 503 ? 'Pagamento online indisponível no momento.' : 'Não foi possível iniciar o pagamento.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!group.pixPayload) return;
    await navigator.clipboard.writeText(group.pixPayload).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="card payment-group">
      <div className="payment-group-head">
        <strong>{group.sellerName}</strong>
        <span className={`pill order-${group.status === 'pago' ? 'entregue' : group.status === 'falhou' ? 'cancelado' : 'pendente'}`}>
          {PAYMENT_STATUS_LABEL[group.status]}
        </span>
      </div>
      <p className="muted small">{group.method === 'mercadopago' ? 'Pagamento via Mercado Pago' : 'Pix direto com o vendedor'} · {brl(group.amount)}</p>

      {group.status === 'pago' ? null : group.method === 'mercadopago' ? (
        <>
          <button type="button" className="btn btn-blue" onClick={pay} disabled={busy}>
            <CardPayIcon /> {busy ? 'Abrindo...' : 'Pagar com Mercado Pago'}
          </button>
          {error && <p className="error small">{error}</p>}
        </>
      ) : group.pixPayload ? (
        <div className="pix-block">
          {group.pixQrDataUrl && <img src={group.pixQrDataUrl} alt="QR Code Pix" width={180} height={180} />}
          <textarea readOnly rows={3} className="pix-payload" value={group.pixPayload} onFocus={(e) => e.target.select()} />
          <button type="button" className="link plain" onClick={copy}>{copied ? 'Copiado!' : 'Copiar código Pix'}</button>
        </div>
      ) : (
        <p className="muted small">Vendedor ainda não configurou uma chave Pix — combine o pagamento diretamente com ele.</p>
      )}
    </div>
  );
}

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function OrderDetail() {
  const { id = '' } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.order(id).then(setOrder).catch((e: Error) => setError(e.message));
  }, [id]);

  // Depois do redirect de sucesso do Mercado Pago a gente já recarrega o pedido (useEffect acima),
  // mas o webhook pode demorar alguns segundos a mais pra confirmar — insiste um pouco sozinho.
  // A dependência é só esse booleano (não o `order` inteiro): assim o intervalo não reinicia a
  // cada poll, e some de verdade quando o grupo deixa de estar pendente.
  const hasPendingMp = order?.paymentGroups.some((g) => g.method === 'mercadopago' && g.status === 'pendente') ?? false;
  useEffect(() => {
    if (!hasPendingMp) return;
    const deadline = Date.now() + 30_000;
    const timer = setInterval(() => {
      if (Date.now() > deadline) return clearInterval(timer);
      api.order(id).then(setOrder).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [id, hasPendingMp]);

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

        {order.status !== 'cancelado' && order.paymentGroups.length > 0 && (
          <div className="payment-groups">
            <h3>Pagamento</h3>
            {order.paymentGroups.map((group) => (
              <PaymentGroupCard
                key={group.seller}
                group={group}
                onPay={async () => {
                  const { initPoint } = await api.createMpPreference(order.id);
                  window.location.href = initPoint;
                }}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
