import { Link, NavLink } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { useCartDrawer } from '../lib/cartDrawer';
import { MENU } from '../lib/nav';
import { CartIcon, ChevronDown, HomeIcon } from './Icons';
import NotificationBell from './NotificationBell';
import SearchBar from './SearchBar';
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
 * Header enxuto para todas as páginas exceto as 4 do menu (Início/Produtos/Vender/Entrega, que
 * usam a Scene por padrão): mesma foto de praia (com o zoom lento e as gaivotas voando), mas
 * numa faixa bem mais baixa — sem o menu, mas com a mesma busca da Scene em toda página pública
 * (menos /perfil e /admin, que não fazem sentido pra isso).
 */
export default function CompactHeader({
  showSearch,
  isMenuPage,
  onExpand,
}: {
  showSearch: boolean;
  isMenuPage: boolean;
  onExpand: () => void;
}) {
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
          <img src="/logo.webp" alt="Itacaré TCG" />
        </Link>
        {showSearch && (
          <div className="mini-search-wrap">
            <SearchBar />
            <nav className="menu">
              {MENU.map((m) => (
                <NavLink key={m.to} to={m.to} end={m.end}>{m.icon}{m.label}</NavLink>
              ))}
            </nav>
          </div>
        )}
        <div className="actions">
          {isMenuPage && (
            <button type="button" className="round-btn" onClick={onExpand} aria-label="Expandir cabeçalho" title="Expandir cabeçalho">
              <ChevronDown />
            </button>
          )}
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
