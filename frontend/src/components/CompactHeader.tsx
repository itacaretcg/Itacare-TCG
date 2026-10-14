import { Link } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { useCartDrawer } from '../lib/cartDrawer';
import { CartIcon, HomeIcon } from './Icons';
import NotificationBell from './NotificationBell';
import UserMenu from './UserMenu';

// Mesma técnica da Scene (header da Home), com mais aves espalhadas pelo céu.
const BIRDS = [
  { top: 10, size: 28, dur: 28, delay: -4 },
  { top: 18, size: 20, dur: 35, delay: -14 },
  { top: 26, size: 16, dur: 41, delay: -24 },
  { top: 14, size: 22, dur: 32, delay: -32 },
  { top: 32, size: 18, dur: 38, delay: -9 },
];

/**
 * Header enxuto para todas as páginas exceto a Home: mesma foto de praia da Scene (com o zoom
 * lento e as gaivotas voando), mas numa faixa bem mais baixa — sem busca nem menu (a Home já
 * concentra isso). Logo, botão de início, usuário e carrinho, só isso.
 */
export default function CompactHeader() {
  const { count } = useCart();
  const { openDrawer } = useCartDrawer();

  return (
    <header className="mini-scene">
      <div className="mini-scene-photo" aria-hidden />
      <div className="mini-scene-shade" aria-hidden />
      <div className="scene-birds" aria-hidden>
        {BIRDS.map((b, i) => (
          <svg
            key={i}
            className="bird"
            viewBox="0 0 30 14"
            style={{ top: `${b.top}%`, width: b.size, animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }}
          >
            <g className="wings">
              <path d="M1 8 Q8 -1 15 8 Q22 -1 29 8" fill="none" stroke="#12324f" strokeWidth="2" strokeLinecap="round" />
            </g>
          </svg>
        ))}
      </div>
      <div className="mini-scene-inner container">
        <Link to="/" className="mini-logo" aria-label="Itacaré TCG - início">
          <img src="/logo.png" alt="Itacaré TCG" />
        </Link>
        <div className="actions">
          <Link to="/" className="round-btn" aria-label="Voltar para o início">
            <HomeIcon />
          </Link>
          <NotificationBell />
          <UserMenu />
          <button type="button" className="round-btn cart" onClick={openDrawer} aria-label={`Carrinho, ${count} ${count === 1 ? 'item' : 'itens'}`}>
            <CartIcon />
            {count > 0 && <span className="cart-count">{count}</span>}
          </button>
        </div>
      </div>
    </header>
  );
}
