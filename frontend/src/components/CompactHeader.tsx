import { Link } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { CartIcon, HomeIcon } from './Icons';
import UserMenu from './UserMenu';

/**
 * Header enxuto para todas as páginas exceto a Home: mesma foto de praia da Scene, mas numa
 * faixa bem mais baixa — sem busca nem menu (a Home já concentra isso). Logo, botão de início,
 * usuário e carrinho, só isso.
 */
export default function CompactHeader() {
  const { count } = useCart();

  return (
    <header className="mini-scene">
      <div className="mini-scene-photo" aria-hidden />
      <div className="mini-scene-shade" aria-hidden />
      <div className="mini-scene-inner container">
        <Link to="/" className="mini-logo" aria-label="Itacaré TCG - início">
          <img src="/logo.png" alt="Itacaré TCG" />
        </Link>
        <div className="actions">
          <Link to="/" className="round-btn" aria-label="Voltar para o início">
            <HomeIcon />
          </Link>
          <UserMenu />
          <Link to="/carrinho" className="round-btn cart" aria-label={`Carrinho, ${count} ${count === 1 ? 'item' : 'itens'}`}>
            <CartIcon />
            {count > 0 && <span className="cart-count">{count}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}
