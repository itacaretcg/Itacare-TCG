import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, type AppNotification } from '../lib/api';
import { useAuth } from '../lib/auth';
import DropdownPortal from './DropdownPortal';
import { BellIcon } from './Icons';

const POLL_MS = 45000;
const PREVIEW_SIZE = 6;

/**
 * Sino de notificações com contador — ícone próprio ao lado do usuário em telas largas.
 * Em telas estreitas fica escondido (ver `.notif-bell` no CSS): a mesma notificação aparece
 * como item dentro do menu do usuário, pra não disputar espaço com os outros ícones.
 */
export default function NotificationBell() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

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

  // Busca a prévia só quando abre o menu — o contador acima já fica de olho sozinho o tempo todo.
  useEffect(() => {
    if (!open) return;
    setItems(null);
    api.notifications('ativa').then((list) => setItems(list.slice(0, PREVIEW_SIZE))).catch(() => setItems([]));
  }, [open]);

  if (!user) return null;

  const markAllRead = async () => {
    await api.markAllNotificationsRead().catch(() => undefined);
    setItems((prev) => (prev ?? []).map((n) => ({ ...n, read: true })));
    setCount(0);
  };

  const openItem = async (n: AppNotification) => {
    setOpen(false);
    if (!n.read) {
      await api.updateNotification(n.id, { read: true }).catch(() => undefined);
      setCount((c) => Math.max(0, c - 1));
    }
  };

  const hasUnread = (items ?? []).some((n) => !n.read);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="round-btn notif-bell"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Notificações${count > 0 ? `, ${count} não lidas` : ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        <BellIcon />
        {count > 0 && <span className="cart-count">{count > 9 ? '9+' : count}</span>}
      </button>

      <DropdownPortal open={open} anchorRef={btnRef} onClose={() => setOpen(false)} width={340}>
        <div className="notif-dropdown">
          <div className="notif-dropdown-head">
            <strong>Notificações</strong>
            {hasUnread && <button type="button" className="link plain" onClick={markAllRead}>Marcar todas como lidas</button>}
          </div>

          {items === null ? (
            <p className="muted small notif-dropdown-empty">Carregando...</p>
          ) : items.length === 0 ? (
            <p className="muted small notif-dropdown-empty">Nenhuma notificação por aqui ainda.</p>
          ) : (
            <div className="notif-dropdown-list">
              {items.map((n) =>
                n.link ? (
                  <Link key={n.id} to={n.link} className={`notif-dropdown-row${n.read ? '' : ' unread'}`} onClick={() => openItem(n)}>
                    <span className="notif-dropdown-icon">{n.icon}</span>
                    <span className="notif-dropdown-body">
                      <strong>{n.title}</strong>
                      {n.body && <span className="muted">{n.body}</span>}
                    </span>
                  </Link>
                ) : (
                  <button key={n.id} type="button" className={`notif-dropdown-row${n.read ? '' : ' unread'}`} onClick={() => openItem(n)}>
                    <span className="notif-dropdown-icon">{n.icon}</span>
                    <span className="notif-dropdown-body">
                      <strong>{n.title}</strong>
                      {n.body && <span className="muted">{n.body}</span>}
                    </span>
                  </button>
                ),
              )}
            </div>
          )}

          <Link to="/notificacoes" className="notif-dropdown-all" onClick={() => setOpen(false)}>Ver todas as notificações</Link>
        </div>
      </DropdownPortal>
    </>
  );
}
