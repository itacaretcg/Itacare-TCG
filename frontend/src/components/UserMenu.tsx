import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { HeartIcon, LoginIcon, LogoutIcon, PackageIcon, ShieldIcon, ShopIcon, UserIcon } from './Icons';

/** Ícone de usuário com menu: visitante (entrar/criar conta) ou logado (perfil, pedidos, favoritos, loja, sair). */
export default function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="user-menu" ref={ref}>
      <button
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
      </button>

      {open && (
        <div className="dropdown" role="menu">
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
              <Link to="/perfil" role="menuitem"><UserIcon /> Meu perfil</Link>
              <Link to="/pedidos" role="menuitem"><PackageIcon /> Meus pedidos</Link>
              <Link to="/favoritos" role="menuitem"><HeartIcon /> Favoritos</Link>
              <Link to="/vender/painel" role="menuitem"><ShopIcon /> Minha loja</Link>
              {user.role === 'admin' && (
                <Link to="/admin" role="menuitem"><ShieldIcon /> Painel admin</Link>
              )}
              <button type="button" role="menuitem" onClick={onLogout}><LogoutIcon /> Sair</button>
            </>
          ) : (
            <>
              <Link to="/entrar" state={{ backgroundLocation: location }} role="menuitem"><LoginIcon /> Entrar</Link>
              <Link to="/cadastro" state={{ backgroundLocation: location }} role="menuitem"><UserIcon /> Criar conta</Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
