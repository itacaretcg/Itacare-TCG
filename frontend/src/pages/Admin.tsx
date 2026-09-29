import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  api,
  brl,
  ORDER_STATUS_LABEL,
  type AdminSeller,
  type AdminStats,
  type Order,
  type OrderStatus,
  type Product,
  type ProductStatus,
} from '../lib/api';
import { BellIcon, GridIcon, PackageIcon, SearchIcon, TagIcon, UsersIcon } from '../components/Icons';
import ProductArt from '../components/Art';

type Tab = 'dashboard' | 'produtos' | 'pedidos' | 'vendedores';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun'];
const ORDER_STATUSES: OrderStatus[] = ['pendente', 'confirmado', 'a_caminho', 'entregue', 'cancelado'];

function Chart({ kind, values }: { kind: 'linebars' | 'bars' | 'stacked'; values: number[] }) {
  const W = 220;
  const H = 84;
  const max = Math.max(...values, 1);
  const slot = W / values.length;
  const bw = slot * 0.55;
  const top = Math.max(...values);
  const points = values.map((v, i) => `${i * slot + slot / 2},${H - (v / max) * (H - 8)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H + 14}`} className="chart" role="img">
      {values.map((v, i) => {
        const h = (v / max) * (H - 8);
        const x = i * slot + (slot - bw) / 2;
        if (kind === 'stacked') {
          return (
            <g key={i}>
              <rect x={x} y={H - h} width={bw} height={h * 0.6} fill="#8cc4e6" rx="1.500" />
              <rect x={x} y={H - h * 0.4} width={bw} height={h * 0.4} fill="#1f6aa5" rx="1.500" />
            </g>
          );
        }
        const fill = kind === 'bars' ? (v === top ? '#1f6aa5' : '#a9cfe8') : '#cfe6f3';
        return <rect key={i} x={x} y={H - h} width={bw} height={h} fill={fill} rx="1.500" />;
      })}
      {kind === 'linebars' && (
        <>
          <polyline points={points} fill="none" stroke="#1f6aa5" strokeWidth="2" />
          {values.map((v, i) => (
            <circle key={i} cx={i * slot + slot / 2} cy={H - (v / max) * (H - 8)} r="2.600" fill="#1f6aa5" />
          ))}
        </>
      )}
      {values.map((_, i) => (
        <text key={i} x={i * slot + slot / 2} y={H + 11} textAnchor="middle" fontSize="8" fill="#8a96a1">
          {MONTHS[i] ?? ''}
        </text>
      ))}
    </svg>
  );
}

function Stat({ label, value, dot, children }: { label: string; value: number; dot: string; children: React.ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-head">
        <span>{label}</span>
        <small><i style={{ background: dot }} /> Status</small>
      </div>
      <strong>{value.toLocaleString('pt-BR')}</strong>
      {children}
    </div>
  );
}

function AdminPanel() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [sellers, setSellers] = useState<AdminSeller[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.adminStats(), api.adminProducts(), api.adminSellers(), api.adminOrders()])
      .then(([s, p, v, o]) => { setStats(s); setProducts(p); setSellers(v); setOrders(o); })
      .catch((e: Error) => setError(e.message));
  }, []);

  const changeStatus = async (id: string, status: ProductStatus) => {
    try {
      const updated = await api.setStatus(id, status);
      setProducts((prev) => prev.map((p) => (p.id === id ? updated : p)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const changeOrderStatus = async (id: string, status: OrderStatus) => {
    try {
      const updated = await api.setOrderStatus(id, status);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pending = products.filter((p) => p.status === 'pendente').length;
  const shown = useMemo(() => {
    const t = filter.trim().toLowerCase();
    const list = t ? products.filter((p) => `${p.name} ${p.seller}`.toLowerCase().includes(t)) : products;
    return tab === 'dashboard' ? list.slice(0, 5) : list;
  }, [products, filter, tab]);

  const nav: { id: Tab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <GridIcon /> },
    { id: 'produtos', label: 'Produtos', icon: <TagIcon />, badge: pending },
    { id: 'pedidos', label: 'Pedidos', icon: <PackageIcon /> },
    { id: 'vendedores', label: 'Vendedores', icon: <UsersIcon /> },
  ];

  return (
    <section className="section">
      <h2>Painel de Admin</h2>
      <div className="admin">
        <header className="admin-top">
          <img src="/logo.png" alt="" />
          <strong>Painel de Administração</strong>
          <span className="spacer" />
          <span className="bell"><BellIcon />{pending > 0 && <i />}</span>
          <span className="avatar" />
        </header>
        <div className="admin-body">
          <aside className="admin-side">
            {nav.map((n) => (
              <button key={n.id} className={tab === n.id ? 'on' : ''} onClick={() => setTab(n.id)} title={n.label} aria-label={n.label}>
                {n.icon}
                {!!n.badge && <em>{n.badge}</em>}
              </button>
            ))}
          </aside>
          <div className="admin-content">
            {error && <p className="error">{error}</p>}

            {tab === 'dashboard' && stats && (
              <div className="stats">
                <Stat label="Faturamento (pedidos)" value={stats.monthlySales} dot="#1f6aa5">
                  <Chart kind="linebars" values={stats.salesSeries.map((s) => s.value)} />
                </Stat>
                <Stat label="Usuários cadastrados" value={stats.newUsers} dot="#e0a95f">
                  <Chart kind="bars" values={stats.usersSeries} />
                </Stat>
                <Stat label="Pedidos realizados" value={stats.deliveries} dot="#3aa66a">
                  <Chart kind="stacked" values={stats.deliveriesSeries} />
                </Stat>
              </div>
            )}

            {(tab === 'dashboard' || tab === 'produtos') && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Gerenciar Produtos</h3>
                  <label className="mini-search">
                    <SearchIcon />
                    <input placeholder="Gerenciar produtos" value={filter} onChange={(e) => setFilter(e.target.value)} />
                  </label>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Produto</th><th>Vendedor</th><th>Preço</th><th>Status</th><th>Ação</th></tr>
                    </thead>
                    <tbody>
                      {shown.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <span className="mini-thumb"><ProductArt category={p.category} type={p.type} /></span>
                            {p.name}
                          </td>
                          <td>{p.seller}</td>
                          <td>{brl(p.price)}</td>
                          <td><span className={`pill ${p.status}`}>{p.status}</span></td>
                          <td>
                            <select value={p.status} onChange={(e) => changeStatus(p.id, e.target.value as ProductStatus)}>
                              <option value="ativo">ativo</option>
                              <option value="pendente">pendente</option>
                              <option value="inativo">inativo</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                      {shown.length === 0 && <tr><td colSpan={5} className="empty">Nenhum produto.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <p className="table-foot">Mostrando {shown.length} de {products.length}</p>
              </div>
            )}

            {tab === 'pedidos' && (
              <div className="panel">
                <div className="panel-head"><h3>Pedidos</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Pedido</th><th>Comprador</th><th>Itens</th><th>Total</th><th>Status</th><th>Ação</th></tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => {
                        const buyer = typeof o.buyer === 'string' ? o.buyer : o.buyer;
                        return (
                          <tr key={o.id}>
                            <td>#{o.id.slice(-6).toUpperCase()}</td>
                            <td>{typeof buyer === 'object' ? `${buyer.name} · ${buyer.email}` : buyer}</td>
                            <td>{o.items.length}</td>
                            <td>{brl(o.total)}</td>
                            <td><span className={`pill order-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span></td>
                            <td>
                              <select value={o.status} onChange={(e) => changeOrderStatus(o.id, e.target.value as OrderStatus)}>
                                {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                      {orders.length === 0 && <tr><td colSpan={6} className="empty">Nenhum pedido ainda.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'vendedores' && (
              <div className="panel">
                <div className="panel-head"><h3>Vendedores</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Nome</th><th>E-mail</th><th>Cidade</th><th>Anúncios</th><th>Desde</th></tr>
                    </thead>
                    <tbody>
                      {sellers.map((s) => (
                        <tr key={s.id}>
                          <td>{s.name}</td>
                          <td>{s.email}</td>
                          <td>{s.city}</td>
                          <td>{s.products}</td>
                          <td>{new Date(s.createdAt).toLocaleDateString('pt-BR')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Só administradores veem o painel (a sessão já é garantida pelo <RequireAuth> em App.tsx). */
export default function Admin() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role !== 'admin') {
    return (
      <section className="section center">
        <h1>Acesso restrito</h1>
        <p className="muted">Esta área é exclusiva para administradores.</p>
        <Link to="/" className="btn btn-blue">Voltar ao início</Link>
      </section>
    );
  }
  return <AdminPanel />;
}
