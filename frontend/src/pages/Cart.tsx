import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, brl, type DeliveryOption } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import ProductArt from '../components/Art';
import { CartIcon, MapIcon, MinusIcon, PlusIcon, TrashIcon, TruckIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

export default function Cart() {
  const { items, total, count, setQty, remove, clear } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [options, setOptions] = useState<DeliveryOption[]>([]);
  const [deliveryId, setDeliveryId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .delivery()
      .then((list) => {
        setOptions(list);
        setDeliveryId((cur) => cur || list[0]?.id || '');
      })
      .catch(() => undefined);
  }, []);

  if (items.length === 0) {
    return (
      <section className="section center cart-empty">
        <h1>Seu carrinho está vazio</h1>
        <p className="muted">Que tal dar uma olhada nas cartas, boosters e boxes de Itacaré?</p>
        <Link to="/produtos" className="btn btn-blue">Ver produtos</Link>
      </section>
    );
  }

  const delivery = options.find((o) => o.id === deliveryId);
  const fee = delivery ? (total >= delivery.freeAbove ? 0 : delivery.fee) : 0;
  const missing = delivery && fee > 0 ? delivery.freeAbove - total : 0;
  const progress = delivery ? Math.min(100, (total / delivery.freeAbove) * 100) : 0;

  const checkout = async () => {
    if (!user) return navigate('/entrar?next=/carrinho', { state: { backgroundLocation: location } });
    setError('');
    setBusy(true);
    try {
      const order = await api.checkout({
        items: items.map((i) => ({ productId: i.product.id, qty: i.qty })),
        deliveryId,
        notes,
      });
      clear();
      navigate(`/pedido/${order.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir o pedido.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <PageTitle icon={<CartIcon />} title="Seu carrinho" subtitle={`${count} ${count === 1 ? 'item' : 'itens'} prontos para virar pedido.`} />

      <div className="cart-layout">
        <div className="rows">
          {items.map(({ product, qty }) => (
            <article key={product.id} className="card row-card cart-row">
              <Link to={`/produtos/${product.id}`} className="thumb" aria-label={product.name}>
                <ProductArt category={product.category} type={product.type} />
              </Link>
              <div className="row-info">
                <Link to={`/produtos/${product.id}`}><strong>{product.name}</strong></Link>
                <span className="muted">Vendido por {product.seller}</span>
                <span className="muted">{brl(product.price)} cada</span>
              </div>
              <div className="stepper" role="group" aria-label={`Quantidade de ${product.name}`}>
                <button type="button" onClick={() => setQty(product.id, qty - 1)} disabled={qty <= 1} aria-label="Diminuir"><MinusIcon /></button>
                <span aria-live="polite">{qty}</span>
                <button type="button" onClick={() => setQty(product.id, qty + 1)} disabled={qty >= product.stock} aria-label="Aumentar"><PlusIcon /></button>
              </div>
              <span className="price line-total">{brl(product.price * qty)}</span>
              <button type="button" className="icon-btn" onClick={() => remove(product.id)} aria-label={`Remover ${product.name}`}><TrashIcon /></button>
            </article>
          ))}
          <button type="button" className="link plain clear" onClick={clear}>Esvaziar carrinho</button>
        </div>

        <aside className="card summary">
          <h3>Resumo do pedido</h3>

          <fieldset className="delivery-pick">
            <legend>Entrega</legend>
            {options.map((o, i) => (
              <label key={o.id} className={o.id === deliveryId ? 'on' : ''}>
                <input type="radio" name="delivery" checked={o.id === deliveryId} onChange={() => setDeliveryId(o.id)} />
                <span className="pick-icon">{i === 0 ? <TruckIcon /> : <MapIcon />}</span>
                <span>
                  <strong>{o.region}</strong>
                  <small>{o.time} · frete {brl(o.fee)}</small>
                </span>
              </label>
            ))}
          </fieldset>

          {delivery && (
            <div className="free-ship">
              <div className="bar"><span style={{ width: `${progress}%` }} /></div>
              <small>
                {missing > 0
                  ? <>Faltam <strong>{brl(missing)}</strong> para o frete grátis</>
                  : <>Você ganhou <strong>frete grátis</strong> 🎉</>}
              </small>
            </div>
          )}

          <label className="notes-field">
            Observações para o vendedor (opcional)
            <textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: retirar na praça, combinar horário..." />
          </label>

          <dl className="totals">
            <div><dt>Subtotal</dt><dd>{brl(total)}</dd></div>
            <div><dt>Frete</dt><dd>{delivery ? (fee === 0 ? 'Grátis' : brl(fee)) : '—'}</dd></div>
            <div className="grand"><dt>Total</dt><dd>{brl(total + fee)}</dd></div>
          </dl>

          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-gold btn-block" onClick={checkout} disabled={busy || !deliveryId}>
            {busy ? 'Enviando pedido...' : user ? 'Finalizar compra' : 'Entrar para finalizar'}
          </button>
          <p className="muted small center-link">Pagamento combinado direto com o vendedor (Pix ou na entrega).</p>
          <Link to="/produtos" className="link small center-link">Continuar comprando</Link>
        </aside>
      </div>
    </section>
  );
}
