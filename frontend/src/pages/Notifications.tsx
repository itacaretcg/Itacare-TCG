import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type AppNotification, type NotificationStatus } from '../lib/api';
import { ArchiveIcon, ArrowLeftIcon, BellIcon, CheckIcon, TrashIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

const TABS: { id: NotificationStatus; label: string }[] = [
  { id: 'ativa', label: 'Ativas' },
  { id: 'arquivada', label: 'Arquivadas' },
  { id: 'excluida', label: 'Excluídas' },
];

const EMPTY_MSG: Record<NotificationStatus, string> = {
  ativa: 'Nenhuma notificação por aqui ainda.',
  arquivada: 'Nenhuma notificação arquivada.',
  excluida: 'A lixeira está vazia.',
};

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function Notifications() {
  const [tab, setTab] = useState<NotificationStatus>('ativa');
  const [items, setItems] = useState<AppNotification[] | null>(null);

  useEffect(() => {
    setItems(null);
    api.notifications(tab).then(setItems).catch(() => setItems([]));
  }, [tab]);

  const update = async (id: string, data: Partial<{ read: boolean; status: NotificationStatus }>) => {
    const updated = await api.updateNotification(id, data).catch(() => null);
    if (!updated) return;
    setItems((prev) => {
      if (!prev) return prev;
      if (data.status !== undefined) return prev.filter((n) => n.id !== id);
      return prev.map((n) => (n.id === id ? updated : n));
    });
  };

  const markAllRead = async () => {
    await api.markAllNotificationsRead().catch(() => undefined);
    setItems((prev) => (prev ?? []).map((n) => ({ ...n, read: true })));
  };

  const hasUnread = tab === 'ativa' && (items ?? []).some((n) => !n.read);

  return (
    <section className="section">
      <PageTitle icon={<BellIcon />} title="Notificações" subtitle="Avisos de pedidos, vendas e novidades da sua conta." />

      <nav className="tabs notif-tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {hasUnread && (
        <div className="notif-toolbar">
          <button type="button" className="link plain" onClick={markAllRead}>Marcar todas como lidas</button>
        </div>
      )}

      {items === null ? (
        <p className="empty">Carregando...</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><BellIcon /></span>
          <p>{EMPTY_MSG[tab]}</p>
        </div>
      ) : (
        <div className="notif-list">
          {items.map((n) => (
            <div key={n.id} className={`notif-row${n.read ? '' : ' unread'}`}>
              {n.link ? (
                <Link to={n.link} className="notif-icon" onClick={() => !n.read && update(n.id, { read: true })}>{n.icon}</Link>
              ) : (
                <span className="notif-icon">{n.icon}</span>
              )}
              <div className="notif-body">
                <strong>{n.title}</strong>
                {n.body && <p className="muted">{n.body}</p>}
                <span className="notif-time">{formatWhen(n.createdAt)}</span>
              </div>
              <div className="notif-actions">
                {tab === 'ativa' ? (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      title={n.read ? 'Marcar como não lida' : 'Marcar como lida'}
                      aria-label={n.read ? 'Marcar como não lida' : 'Marcar como lida'}
                      onClick={() => update(n.id, { read: !n.read })}
                    >
                      <CheckIcon />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Arquivar"
                      aria-label="Arquivar notificação"
                      onClick={() => update(n.id, { status: 'arquivada' })}
                    >
                      <ArchiveIcon />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Excluir"
                      aria-label="Excluir notificação"
                      onClick={() => update(n.id, { status: 'excluida' })}
                    >
                      <TrashIcon />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Restaurar"
                    aria-label="Restaurar notificação"
                    onClick={() => update(n.id, { status: 'ativa' })}
                  >
                    <ArrowLeftIcon />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
