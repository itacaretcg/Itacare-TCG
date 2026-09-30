import { useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { MENU } from '../lib/nav';
import { CartIcon, SearchIcon } from './Icons';
import UserMenu from './UserMenu';

/**
 * Header enxuto para todas as páginas exceto a Home — sem a praia animada da Scene, que
 * só faz sentido como vitrine de entrada. Assim, ao navegar, fica óbvio que a página mudou
 * (o conteúdo começa logo abaixo) em vez de repetir o mesmo hero gigante em todo lugar.
 */
export default function CompactHeader() {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const { count } = useCart();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/produtos?q=${encodeURIComponent(q)}`);
  };

  return (
    <header className="topnav">
      <div className="topnav-inner">
        <Link to="/" className="topnav-brand" aria-label="Itacaré TCG - início">
          <img src="/logo.png" alt="" />
          <span>Itacaré TCG</span>
        </Link>
        <form className="topnav-search search" onSubmit={onSubmit} role="search">
          <input
            type="search"
            aria-label="Buscar produtos"
            placeholder="Buscar cartas, boosters, boxes..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="submit" aria-label="Buscar"><SearchIcon /></button>
        </form>
        <nav className="menu topnav-menu">
          {MENU.map((m) => (
            <NavLink key={m.to} to={m.to} end={m.end}>{m.icon}{m.label}</NavLink>
          ))}
        </nav>
        <div className="actions topnav-actions">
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
