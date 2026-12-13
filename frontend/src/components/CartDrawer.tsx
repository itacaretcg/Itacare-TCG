import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { brl } from '../lib/api';
import { useCart } from '../lib/cart';
import { useCartDrawer } from '../lib/cartDrawer';
import { useSite } from '../lib/site';
import CartRow from './CartRow';
import { CartIcon } from './Icons';
import Modal from './Modal';

/** Sidebar do carrinho, aberta pelo ícone do header — some sozinha ao navegar (mesmo padrão do
 * UserMenu), então "Ir para pagamento" leva pra /carrinho sem deixar a sidebar aberta por cima. */
export default function CartDrawer() {
  const { open, closeDrawer } = useCartDrawer();
  const { items, total, count, setQty, remove } = useCart();
  const siteSettings = useSite();
  const minOrder = typeof siteSettings.minOrderSubtotal === 'number' ? Math.max(0, siteSettings.minOrderSubtotal) : 10;
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    closeDrawer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  if (!open) return null;

  const goToCheckout = () => {
    closeDrawer();
    navigate('/carrinho');
  };

  const uniqueSellersCount = new Set(
    items.map(({ product }) => product.sellerId || product.seller || 'loja'),
  ).size;

  return (
    <Modal onClose={closeDrawer} labelledBy="cart-drawer-title" panelClassName="cart-drawer" overlayClassName="cart-drawer-overlay">
      <h3 id="cart-drawer-title">Seu carrinho{count > 0 ? ` (${count})` : ''}</h3>

      {items.length === 0 ? (
        <div className="cart-drawer-empty">
          <img src="/artes/lugia-coco.jpg" alt="Lugia tomando água de coco" className="cart-empty-art" />
          <h4>Seu carrinho está vazio</h4>
          <p className="muted">Que tal uma água de coco enquanto escolhe suas cartas?</p>
          <Link to="/produtos" className="btn btn-blue" onClick={closeDrawer}>Ver produtos</Link>
        </div>
      ) : (
        <>
          {uniqueSellersCount >= 2 && (
            <div className="cart-multi-seller-alert is-compact" role="note">
              <strong>Compra em {uniqueSellersCount} lojas diferentes</strong>
              <p>O pagamento será feito separadamente em cada loja específica e você combinará a entrega direto com cada vendedor.</p>
            </div>
          )}
          <div className="cart-drawer-rows">
            {items.map(({ product, qty }) => (
              <CartRow key={product.id} product={product} qty={qty} onQtyChange={(q) => setQty(product.id, q)} onRemove={() => remove(product.id)} />
            ))}
          </div>
          <div className="cart-drawer-footer">
            <div className="cart-drawer-subtotal"><span>Subtotal</span><strong>{brl(total)}</strong></div>
            {minOrder > 0 && Math.round(total * 100) < Math.round(minOrder * 100) && (
              <p className="error small" style={{ textAlign: 'center', margin: '0 0 8px' }}>
                Pedido mínimo de {brl(minOrder)} em produtos (faltam {brl(Math.max(0, Math.round((minOrder - total) * 100) / 100))}).
              </p>
            )}
            <button type="button" className="btn btn-gold btn-block" onClick={goToCheckout}>Ir para pagamento</button>
          </div>
        </>
      )}
    </Modal>
  );
}
