import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { BellIcon } from './Icons';

const POLL_MS = 45000;

/** Sino de notificações com contador — só aparece logado. Usado nos dois headers (Scene e CompactHeader). */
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
    <Link to="/notificacoes" className="round-btn" aria-label={`Notificações${count > 0 ? `, ${count} não lidas` : ''}`}>
      <BellIcon />
      {count > 0 && <span className="cart-count">{count > 9 ? '9+' : count}</span>}
    </Link>
  );
}
