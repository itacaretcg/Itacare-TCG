import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import DropdownPortal from './DropdownPortal';
import { BellIcon, HeartIcon, LoginIcon, LogoutIcon, PackageIcon, ShieldIcon, ShopIcon, UserIcon } from './Icons';

const POLL_MS = 45000;

/**
 * Ícone de usuário com menu: visitante (entrar/criar conta) ou logado (perfil, notificações,
 * pedidos, favoritos, loja, sair). As notificações moraram aqui dentro (em vez de um sino à
 * parte) pra manter o header limpo e não disputar espaço em telas pequenas.
 */
export default function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const btnRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = () => api.unreadNotifications().then((r) => { if (active) setUnread(r.count); }).catch(() => undefined);
    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [user?.id]);

  const onLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="user-menu">
      <button
        ref={btnRef}
        type="button"
        className={`round-btn${user ? ' has-user' : ''}`}
        aria-label={user ? `Conta de ${user.name}` : 'Conta'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {user ? (
          <span className="avatar-initial">
            {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.name.trim().charAt(0).toUpperCase()}
          </span>
        ) : (
          <UserIcon />
        )}
        {unread > 0 && <span className="cart-count mobile-only-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      <DropdownPortal open={open} anchorRef={btnRef} onClose={() => setOpen(false)}>
        {user ? (
          <>
            <div className="dropdown-head">
              <span className="avatar-initial big">
                {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.name.trim().charAt(0).toUpperCase()}
              </span>
              <strong>{user.name}</strong>
              <span>{user.email}</span>
              {user.role === 'admin' && <em className="pill ativo">admin</em>}
            </div>
            <Link to="/perfil" role="menuitem" onClick={() => setOpen(false)}><UserIcon /> Meu perfil</Link>
            <Link to="/notificacoes" role="menuitem" className="mobile-only" onClick={() => setOpen(false)}>
              <BellIcon /> Notificações{unread > 0 ? ` (${unread})` : ''}
            </Link>
            <Link to="/pedidos" role="menuitem" onClick={() => setOpen(false)}><PackageIcon /> Meus pedidos</Link>
            <Link to="/favoritos" role="menuitem" onClick={() => setOpen(false)}><HeartIcon /> Favoritos</Link>
            <Link to="/vender/painel" role="menuitem" onClick={() => setOpen(false)}><ShopIcon /> Minha loja</Link>
            {(user.role === 'admin' || user.isAuctioneer) && (
              <Link to="/painel/leiloes" role="menuitem" onClick={() => setOpen(false)}><span>🔨</span> Painel de Leilões</Link>
            )}
            {user.role === 'admin' && (
              <Link to="/admin" role="menuitem" onClick={() => setOpen(false)}><ShieldIcon /> Painel admin</Link>
            )}
            <button type="button" role="menuitem" onClick={onLogout}><LogoutIcon /> Sair</button>
          </>
        ) : (
          <>
            <Link to="/entrar" state={{ backgroundLocation: location }} role="menuitem" onClick={() => setOpen(false)}>
              <LoginIcon /> Entrar
            </Link>
            <Link to="/cadastro" state={{ backgroundLocation: location }} role="menuitem" onClick={() => setOpen(false)}>
              <UserIcon /> Criar conta
            </Link>
          </>
        )}
      </DropdownPortal>
    </div>
  );
}
