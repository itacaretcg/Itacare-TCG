import { useEffect, useRef, useState } from 'react';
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

  // Em telas pequenas o menu (Início/Produtos/Coleções/Vender/Entrega) não cabe e não tinha
  // como rolar pra ver os itens cortados — mesmas setas de rolagem já usadas na barra de TCGs
  // do catálogo (Catalog.tsx).
  const menuScrollRef = useRef<HTMLElement>(null);
  const [canScrollMenuLeft, setCanScrollMenuLeft] = useState(false);
  const [canScrollMenuRight, setCanScrollMenuRight] = useState(false);

  const checkMenuScroll = () => {
    const el = menuScrollRef.current;
    if (!el) return;
    setCanScrollMenuLeft(el.scrollLeft > 6);
    setCanScrollMenuRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  };

  useEffect(() => {
    checkMenuScroll();
    window.addEventListener('resize', checkMenuScroll);
    return () => window.removeEventListener('resize', checkMenuScroll);
  }, []);

  const scrollMenu = (direction: 'left' | 'right') => {
    const el = menuScrollRef.current;
    if (!el) return;
    const amount = Math.max(160, Math.floor(el.clientWidth * 0.6));
    el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
  };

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
            <div className="mini-menu-wrapper">
              <button
                type="button"
                className="catalog-tcg-nav-btn prev mini-menu-nav-btn"
                onClick={() => scrollMenu('left')}
                disabled={!canScrollMenuLeft}
                aria-label="Rolar menu para a esquerda"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <nav className="menu" ref={menuScrollRef} onScroll={checkMenuScroll}>
                {MENU.map((m) => (
                  <NavLink key={m.to} to={m.to} end={m.end}>
                    {m.icon}{m.label}
                    {m.badge && <span className="menu-badge">{m.badge}</span>}
                  </NavLink>
                ))}
              </nav>
              <button
                type="button"
                className="catalog-tcg-nav-btn next mini-menu-nav-btn"
                onClick={() => scrollMenu('right')}
                disabled={!canScrollMenuRight}
                aria-label="Rolar menu para a direita"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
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
