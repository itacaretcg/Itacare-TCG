import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, brl, type CouponPreview, type DeliveryQuote } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { useDelivery, useSite } from '../lib/site';
import CartRow from '../components/CartRow';
import { CartIcon, CloseIcon, MapIcon, ShopIcon, TagIcon, TrashIcon, TruckIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

export default function Cart() {
  const { items, total, count, setQty, remove, clear } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const options = useDelivery();
  const siteSettings = useSite();
  const [deliveryId, setDeliveryId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [zip, setZip] = useState('');
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<CouponPreview | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  // Cupom barrado porque já está num pedido do comprador ainda esperando pagamento: link direto pra pagar.
  const [couponPendingOrder, setCouponPendingOrder] = useState('');

  useEffect(() => {
    setDeliveryId((cur) => cur || options[0]?.id || '');
  }, [options]);

  // Trocou de região (ou o CEP mudou): a cotação anterior não vale mais, tem que calcular de novo.
  useEffect(() => { setQuote(null); setQuoteError(''); }, [deliveryId]);

  const delivery = options.find((o) => o.id === deliveryId);
  const freeAbove = delivery?.freeAbove ?? null;
  const isFree = freeAbove != null && total >= freeAbove;
  // Região cotada por CEP (Correios): só sabe o frete depois de calcular — sem isso, "fee" fica
  // null (mostra "a calcular" e trava o botão de finalizar) em vez de inventar um valor fixo.
  const needsQuote = !!delivery?.quotedByCep && !isFree;
  const fee = !delivery ? 0 : isFree ? 0 : delivery.quotedByCep ? (quote?.fee ?? null) : delivery.fee;
  const missing = freeAbove != null && !isFree ? freeAbove - total : 0;
  const progress = freeAbove != null ? Math.min(100, (total / freeAbove) * 100) : 0;
  const cartItems = items.map((i) => ({ productId: i.product.id, qty: i.qty }));
  const cartKey = cartItems.map((i) => `${i.productId}:${i.qty}`).join(',');

  const runCoupon = async (code: string) => {
    setCouponBusy(true);
    setCouponError('');
    setCouponPendingOrder('');
    try {
      setCoupon(await api.validateCoupon(code, cartItems, fee ?? 0));
    } catch (err) {
      setCoupon(null);
      setCouponError(err instanceof ApiError ? err.message : 'Não foi possível validar o cupom.');
      if (err instanceof ApiError && typeof err.body.pendingOrderId === 'string') setCouponPendingOrder(err.body.pendingOrderId);
    } finally {
      setCouponBusy(false);
    }
  };

  // Carrinho ou frete mudou: o desconto depende dos dois, então recalcula o cupom já aplicado.
  useEffect(() => {
    if (coupon && cartKey) void runCoupon(coupon.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey, fee]);

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    if (!user) return navigate('/entrar?next=/carrinho', { state: { backgroundLocation: location } });
    void runCoupon(code);
  };

  const removeCoupon = () => {
    setCoupon(null);
    setCouponError('');
    setCouponInput('');
  };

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

  const discount = coupon?.discount ?? 0;

  const uniqueSellers = Array.from(
    new Map(
      items.map(({ product }) => [
        product.sellerId || product.seller || 'loja',
        product.seller || 'Loja',
      ]),
    ).values(),
  );
  const isMultiSeller = uniqueSellers.length >= 2;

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
        items: cartItems,
        deliveryId,
        notes,
        zip: zip.replace(/\D/g, '') || undefined,
        couponCode: coupon?.code,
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

      {isMultiSeller && (
        <div className="cart-multi-seller-alert" role="note" aria-label="Aviso de compra em múltiplas lojas">
          <div className="cart-multi-seller-badge">
            <ShopIcon />
            <span>{uniqueSellers.length} lojas diferentes no carrinho</span>
          </div>
          <p>
            Você está comprando itens de <strong>{uniqueSellers.length} lojas diferentes</strong> ({uniqueSellers.join(', ')}).
            Ao finalizar, será necessário <strong>realizar o pagamento separadamente em cada loja específica</strong> e{' '}
            <strong>entrar em contato com cada vendedor</strong> para combinar o envio ou retirada.
          </p>
        </div>
      )}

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

          <div className="coupon-box">
            {coupon ? (
              <div className="coupon-applied">
                <span className="coupon-applied-icon"><TagIcon /></span>
                <span className="coupon-applied-text">
                  <strong>{coupon.code}</strong>
                  <small>
                    {coupon.type === 'frete_gratis' ? 'Frete grátis' : `${brl(coupon.discount)} de desconto`}
                    {couponBusy && ' · atualizando...'}
                  </small>
                </span>
                <button type="button" className="coupon-remove" onClick={removeCoupon} aria-label="Remover cupom" title="Remover cupom">
                  <CloseIcon />
                </button>
              </div>
            ) : (
              <label className="cep-quote">
                Cupom de desconto
                <div className="cep-quote-row coupon-row">
                  <input
                    value={couponInput}
                    onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
                    placeholder="Ex.: VERAO10"
                    maxLength={30}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button type="button" className="btn btn-blue btn-sm" onClick={applyCoupon} disabled={couponBusy || !couponInput.trim()}>
                    {couponBusy ? 'Aplicando...' : 'Aplicar'}
                  </button>
                </div>
              </label>
            )}
            {couponError && (
              <p className="error small" role="alert">
                {couponError}
                {couponPendingOrder && (
                  <>
                    {' '}
                    <Link to={`/pedido/${couponPendingOrder}`} className="coupon-pending-link">Ir para o pedido e pagar</Link>
                  </>
                )}
              </p>
            )}
            {coupon?.partial && (
              <p className="muted small coupon-note">O desconto vale só para os itens vendidos pela loja oficial Itacaré TCG.</p>
            )}
          </div>

          <dl className="totals">
            <div><dt>Subtotal</dt><dd>{brl(total)}</dd></div>
            <div><dt>Frete</dt><dd>{!delivery ? '—' : fee === 0 ? 'Grátis' : fee != null ? brl(fee) : 'a calcular'}</dd></div>
            {discount > 0 && (
              <div className="totals-discount"><dt>Cupom {coupon?.code}</dt><dd>- {brl(discount)}</dd></div>
            )}
            <div className="grand"><dt>Total</dt><dd>{brl(Math.max(0, total + (fee ?? 0) - discount))}</dd></div>
          </dl>

          {(() => {
            const minOrder = typeof siteSettings.minOrderSubtotal === 'number' ? Math.max(0, siteSettings.minOrderSubtotal) : 10;
            const belowMin = minOrder > 0 && Math.round(total * 100) < Math.round(minOrder * 100);
            return (
              <>
                {belowMin && (
                  <p className="error small" role="status" style={{ textAlign: 'center', margin: '0 0 10px' }}>
                    Pedido mínimo de {brl(minOrder)} em produtos (faltam {brl(Math.max(0, Math.round((minOrder - total) * 100) / 100))}).
                  </p>
                )}
                {error && <p className="error" role="alert">{error}</p>}
                <button className="btn btn-gold btn-block" onClick={checkout} disabled={busy || !deliveryId || fee === null || belowMin}>
                  {busy
                    ? 'Enviando pedido...'
                    : !user
                      ? 'Entrar para finalizar'
                      : belowMin
                        ? `Pedido mínimo: ${brl(minOrder)}`
                        : fee === null
                          ? 'Calcule o frete pra continuar'
                          : 'Finalizar compra'}
                </button>
              </>
            );
          })()}
          <p className="muted small center-link">O pagamento acontece na próxima etapa, depois de confirmar o pedido.</p>
          <Link to="/produtos" className="link small center-link">Continuar comprando</Link>
        </aside>
      </div>
    </section>
  );
}
