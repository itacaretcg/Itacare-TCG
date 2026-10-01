import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { BellIcon } from './Icons';

const POLL_MS = 45000;

/**
 * Sino de notificações com contador — ícone próprio ao lado do usuário em telas largas.
 * Em telas estreitas fica escondido (ver `.notif-bell` no CSS): a mesma notificação aparece
 * como item dentro do menu do usuário, pra não disputar espaço com os outros ícones.
 */
export default function NotificationBell() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = () => api.unreadNotifications().then((r) => { if (active) setCount(r.count); }).catch(() => undefined);
    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [user?.id]);

  if (!user) return null;

  return (
    <Link to="/notificacoes" className="round-btn notif-bell" aria-label={`Notificações${count > 0 ? `, ${count} não lidas` : ''}`}>
      <BellIcon />
      {count > 0 && <span className="cart-count">{count > 9 ? '9+' : count}</span>}
    </Link>
  );
}
