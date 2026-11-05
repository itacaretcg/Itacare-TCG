import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, brl, type DeliveryOption, type DeliveryQuote } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import CartRow from '../components/CartRow';
import { CartIcon, MapIcon, ShopIcon, TrashIcon, TruckIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

export default function Cart() {
  const { items, total, count, setQty, remove, clear } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [options, setOptions] = useState<DeliveryOption[]>([]);
  const [siteSettings, setSiteSettings] = useState<{ pickupAddress?: string; pickupInstructions?: string } | null>(null);
  const [deliveryId, setDeliveryId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [zip, setZip] = useState('');
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  useEffect(() => {
    api
      .delivery()
      .then((list) => {
        setOptions(list);
        setDeliveryId((cur) => cur || list[0]?.id || '');
      })
      .catch(() => undefined);
    api.site().then((s) => setSiteSettings(s)).catch(() => undefined);
  }, []);

  // Trocou de região (ou o CEP mudou): a cotação anterior não vale mais, tem que calcular de novo.
  useEffect(() => { setQuote(null); setQuoteError(''); }, [deliveryId]);

  if (items.length === 0) {
    return (
      <section className="section center cart-empty">
        <img src="/artes/lugia-coco.jpg" alt="Lugia tomando água de coco na praia" className="cart-empty-art full" />
        <h1>Seu carrinho está vazio</h1>
        <p className="muted">Que tal relaxar com uma água de coco enquanto escolhe cartas, boosters e boxes de Itacaré?</p>
        <Link to="/produtos" className="btn btn-blue">Ver produtos</Link>
      </section>
    );
  }

  const delivery = options.find((o) => o.id === deliveryId);
  const freeAbove = delivery?.freeAbove ?? null;
  const isFree = freeAbove != null && total >= freeAbove;
  // Região cotada por CEP (Correios): só sabe o frete depois de calcular — sem isso, "fee" fica
  // null (mostra "a calcular" e trava o botão de finalizar) em vez de inventar um valor fixo.
  const needsQuote = !!delivery?.quotedByCep && !isFree;
  const fee = !delivery ? 0 : isFree ? 0 : delivery.quotedByCep ? (quote?.fee ?? null) : delivery.fee;
  const missing = freeAbove != null && !isFree ? freeAbove - total : 0;
  const progress = freeAbove != null ? Math.min(100, (total / freeAbove) * 100) : 0;

  const runQuote = async () => {
    const digits = zip.replace(/\D/g, '');
    if (digits.length !== 8) return setQuoteError('Informe um CEP válido (8 dígitos).');
    setQuoting(true);
    setQuoteError('');
    try {
      setQuote(await api.deliveryQuote(deliveryId, digits, items.map((i) => ({ category: i.product.category, qty: i.qty }))));
    } catch (err) {
      setQuoteError(err instanceof ApiError ? err.message : 'Não foi possível calcular o frete.');
    } finally {
      setQuoting(false);
    }
  };

  const checkout = async () => {
    if (!user) return navigate('/entrar?next=/carrinho', { state: { backgroundLocation: location } });
    setError('');
    setBusy(true);
    try {
      const order = await api.checkout({
        items: items.map((i) => ({ productId: i.product.id, qty: i.qty })),
        deliveryId,
        notes,
        zip: zip.replace(/\D/g, '') || undefined,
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
            <CartRow key={product.id} product={product} qty={qty} onQtyChange={(q) => setQty(product.id, q)} onRemove={() => remove(product.id)} />
          ))}
          <button type="button" className="btn btn-ghost btn-danger btn-sm clear" onClick={clear}>
            <TrashIcon /> Esvaziar carrinho
          </button>
        </div>

        <aside className="card summary">
          <h3>Resumo do pedido</h3>

          <fieldset className="delivery-pick">
            <legend>Entrega</legend>
            {options.map((o, i) => (
              <label key={o.id} className={o.id === deliveryId ? 'on' : ''}>
                <input type="radio" name="delivery" checked={o.id === deliveryId} onChange={() => setDeliveryId(o.id)} />
                <span className="pick-icon">
                  {o.id === 'retirada' ? <ShopIcon /> : i === 0 ? <TruckIcon /> : <MapIcon />}
                </span>
                <span>
                  <strong>{o.region}</strong>
                  <small>{o.time} · {o.quotedByCep ? 'frete calculado pelo CEP' : o.fee === 0 ? 'Grátis' : `frete ${brl(o.fee)}`}</small>
                </span>
              </label>
            ))}
          </fieldset>

          {delivery?.id === 'retirada' && (
            <div className="pickup-info-box">
              <div className="pickup-header"><ShopIcon /> <strong>Retirada no Balcão da Loja</strong></div>
              <p className="pickup-address"><strong>Endereço:</strong> {siteSettings?.pickupAddress || 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000'}</p>
              {siteSettings?.pickupInstructions && (
                <p className="pickup-instructions muted small">{siteSettings.pickupInstructions}</p>
              )}
            </div>
          )}

          {delivery && delivery.id !== 'retirada' && freeAbove != null && (
            <div className="free-ship">
              <div className="bar"><span style={{ width: `${progress}%` }} /></div>
              <small>
                {missing > 0
                  ? <>Faltam <strong>{brl(missing)}</strong> para o frete grátis</>
                  : <>Você ganhou <strong>frete grátis</strong> 🎉</>}
              </small>
            </div>
          )}

          {needsQuote && (
            <div className="cep-quote">
              <label>
                CEP de entrega
                <div className="cep-quote-row">
                  <input
                    inputMode="numeric"
                    maxLength={9}
                    placeholder="00000-000"
                    autoComplete="postal-code"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                  />
                  <button type="button" className="btn btn-blue btn-sm" onClick={runQuote} disabled={quoting}>
                    {quoting ? 'Calculando...' : 'Calcular frete'}
                  </button>
                </div>
              </label>
              {quoteError && <p className="error small">{quoteError}</p>}
              {quote && (
                <p className="muted small cep-quote-result">
                  {quote.estimated ? 'Frete estimado' : 'Frete pelos Correios'}: <strong>{brl(quote.fee)}</strong>
                  {quote.days != null && ` · ${quote.days} dias úteis`}
                </p>
              )}
            </div>
          )}

          <label className="notes-field">
            Observações para o vendedor (opcional)
            <textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: retirar na praça, combinar horário..." />
          </label>

          <dl className="totals">
            <div><dt>Subtotal</dt><dd>{brl(total)}</dd></div>
            <div><dt>Frete</dt><dd>{!delivery ? '—' : fee === 0 ? 'Grátis' : fee != null ? brl(fee) : 'a calcular'}</dd></div>
            <div className="grand"><dt>Total</dt><dd>{brl(total + (fee ?? 0))}</dd></div>
          </dl>

          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-gold btn-block" onClick={checkout} disabled={busy || !deliveryId || fee === null}>
            {busy ? 'Enviando pedido...' : !user ? 'Entrar para finalizar' : fee === null ? 'Calcule o frete pra continuar' : 'Finalizar compra'}
          </button>
          <p className="muted small center-link">O pagamento acontece na próxima etapa, depois de confirmar o pedido.</p>
          <Link to="/produtos" className="link small center-link">Continuar comprando</Link>
        </aside>
      </div>
    </section>
  );
}
