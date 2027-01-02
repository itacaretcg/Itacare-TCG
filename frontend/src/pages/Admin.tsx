import { Fragment, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  api,
  brl,
  CONDITION_LABEL,
  ORDER_STATUS_LABEL,
  PIX_KEY_TYPE_LABEL,
  RARITY_LABEL,
  type AdminProductInput,
  type AdminSeller,
  type AdminStats,
  type AdminUser,
  type AdminUserDetail,
  type AdminUserInput,
  type CardHit,
  type CatalogHit,
  type Category,
  type CommissionLedgerEntry,
  type CardType,
  type Condition,
  type Coupon,
  type CouponInput,
  type CouponType,
  type DeliveryOption,
  type Order,
  type OrderStatus,
  type Product,
  type ProductStatus,
  type Rarity,
  type WithdrawalRequest,
  type AnalyticsSummary,
  RARITY_CLASS,
  TOP_GAMES,
  EXTENDED_GAMES,
  GAME_CARD_ATTRIBUTES,
  type PokemonEditionSummary,
  type EditionPriceEstimate,
  trimLogoUrl,
} from '../lib/api';
import { BarChartIcon, BellIcon, CheckIcon, CloseIcon, GearIcon, GridIcon, PackageIcon, PackagePlusIcon, PlusIcon, SearchIcon, ShopIcon, TagIcon, TicketIcon, TrashIcon, TruckIcon, UsersIcon } from '../components/Icons';
import ProductArt from '../components/Art';
import Modal from '../components/Modal';
import SaveSuccessModal from '../components/SaveSuccessModal';
import Avatar from '../components/Avatar';
import CardPicker from '../components/CardPicker';
import CatalogPicker from '../components/CatalogPicker';
import SetFullPageEditor from '../components/SetFullPageEditor';
import ModalHero from '../components/ModalHero';
import ImageZoom from '../components/ImageZoom';
import ProductGalleryField from '../components/ProductGalleryField';
import DeckBuilderEditor from '../components/DeckBuilderEditor';
import AdminAuctionsSection from '../components/AdminAuctionsSection';

type Tab = 'dashboard' | 'analytics' | 'produtos' | 'pedidos' | 'vendedores' | 'usuarios' | 'leiloes' | 'cupons' | 'config';
const ADMIN_TABS: Tab[] = ['dashboard', 'analytics', 'produtos', 'pedidos', 'vendedores', 'usuarios', 'leiloes', 'cupons', 'config'];
type ProductFilter = ProductStatus | 'todos';
type OrderFilter = OrderStatus | 'todos';
type ChannelFilter = 'todos' | 'online' | 'manual';
type StoreFilter = 'todos' | 'oficial' | 'terceiros' | string;

const PAGE_SIZE = 15;
const ORDER_STATUSES: OrderStatus[] = ['pendente', 'confirmado', 'a_caminho', 'entregue', 'cancelado'];
const PRODUCT_FILTERS: { id: ProductFilter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendente', label: 'Pendentes' },
  { id: 'ativo', label: 'Ativos' },
  { id: 'inativo', label: 'Inativos' },
];
const CATEGORY_OPTIONS: { id: Category; label: string }[] = [
  { id: 'single', label: 'Single Cards' },
  { id: 'booster', label: 'Boosters' },
  { id: 'box', label: 'TCG Boxes' },
  { id: 'acessorio', label: 'Acessórios' },
];
const TYPE_LABEL: Record<CardType, string> = {
  grass: 'Planta',
  fire: 'Fogo',
  water: 'Água',
  lightning: 'Elétrico',
  psychic: 'Psíquico',
  fighting: 'Lutador',
  darkness: 'Sombrio',
  metal: 'Metal',
  colorless: 'Incolor',
};
const CONDITIONS = Object.keys(CONDITION_LABEL) as Condition[];
const RARITIES = Object.keys(RARITY_LABEL) as Rarity[];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const matches = (query: string, ...fields: string[]) => {
  const q = norm(query.trim());
  return !q || fields.some((f) => norm(f).includes(q));
};
const buyerObj = (o: Order) => (o.buyer && typeof o.buyer === 'object' ? o.buyer : null);
const customerOf = (o: Order) => (o.channel === 'manual' ? o.customerName : (buyerObj(o)?.name ?? String(o.buyer ?? '')));
const shortId = (id: string) => `#${id.slice(-6).toUpperCase()}`;
const dateBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const itemCount = (o: Order) => o.items.reduce((n, i) => n + i.qty, 0);

/** Paginação simples: volta pra página 1 sempre que o filtro ou a busca muda. */
function usePaged<T>(rows: T[], resetKey: string) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  return { items: rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), page: current, pageCount, setPage };
}

function Pager({ page, pageCount, onChange, total }: { page: number; pageCount: number; onChange: (p: number) => void; total: number }) {
  if (total <= PAGE_SIZE) return null;
  return (
    <nav className="pager" aria-label="Paginação">
      <button type="button" className="table-btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</button>
      <span>Página {page} de {pageCount}</span>
      <button type="button" className="table-btn" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>Próxima</button>
    </nav>
  );
}

function Chart({ kind, values, labels }: { kind: 'line' | 'bars'; values: number[]; labels: string[] }) {
  const W = 220;
  const H = 84;
  const max = Math.max(...values, 1);
  const slot = W / values.length;
  const bw = slot * 0.55;
  const top = Math.max(...values);
  const yOf = (v: number) => H - (v / max) * (H - 8);
  const points = values.map((v, i) => `${i * slot + slot / 2},${yOf(v)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H + 14}`} className="chart" role="img">
      {values.map((v, i) => {
        const h = (v / max) * (H - 8);
        const x = i * slot + (slot - bw) / 2;
        const fill = kind === 'bars' ? (v === top && top > 0 ? '#1f6aa5' : '#a9cfe8') : '#cfe6f3';
        return <rect key={i} x={x} y={H - h} width={bw} height={h} fill={fill} rx="1.5" />;
      })}
      {kind === 'line' && (
        <>
          <polyline points={points} fill="none" stroke="#1f6aa5" strokeWidth="2" />
          {values.map((v, i) => (
            <circle key={i} cx={i * slot + slot / 2} cy={yOf(v)} r="2.6" fill="#1f6aa5" />
          ))}
        </>
      )}
      {labels.map((label, i) => (
        <text key={i} x={i * slot + slot / 2} y={H + 11} textAnchor="middle" fontSize="8" fill="#8a96a1">
          {label}
        </text>
      ))}
    </svg>
  );
}

function AnalyticsChart({ series }: { series: { day: string; views: number; visitors: number }[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!series || series.length === 0 || series.every((s) => s.views === 0 && s.visitors === 0)) {
    return (
      <div className="analytics-empty-chart">
        <p className="muted">Nenhuma visita registrada no período selecionado.</p>
      </div>
    );
  }

  const W = 640;
  const H = 220;
  const padL = 36;
  const padR = 20;
  const padT = 18;
  const padB = 30;

  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const maxVal = Math.max(...series.map((s) => Math.max(s.views, s.visitors)), 5);
  const niceMax = Math.ceil(maxVal * 1.15);

  const xStep = series.length > 1 ? chartW / (series.length - 1) : chartW;
  const getX = (i: number) => padL + i * xStep;
  const getY = (val: number) => padT + chartH - (val / niceMax) * chartH;

  const viewPoints = series.map((s, i) => ({ x: getX(i), y: getY(s.views) }));
  const visitorPoints = series.map((s, i) => ({ x: getX(i), y: getY(s.visitors) }));

  const viewsLinePath = viewPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const visitorsLinePath = visitorPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const viewsAreaPath = `${viewsLinePath} L ${getX(series.length - 1).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;
  const visitorsAreaPath = `${visitorsLinePath} L ${getX(series.length - 1).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  const gridSteps = [0, 0.25, 0.5, 0.75, 1];
  const stepLabel = series.length > 30 ? 5 : series.length > 14 ? 3 : 1;

  const hovered = hoveredIdx !== null ? series[hoveredIdx] : null;
  const hoveredX = hoveredIdx !== null ? getX(hoveredIdx) : 0;

  return (
    <div className="analytics-chart-wrapper">
      <div className="analytics-chart-legend">
        <span className="legend-item"><span className="legend-dot dot-views" /> Visualizações</span>
        <span className="legend-item"><span className="legend-dot dot-visitors" /> Visitantes únicos</span>
        {hovered && (
          <span className="legend-tooltip">
            <strong>{hovered.day.split('-').slice(1).reverse().join('/')}</strong>: {hovered.views} views · {hovered.visitors} visitantes
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="analytics-svg"
        preserveAspectRatio="none"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="gradViews" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f6aa5" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#1f6aa5" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="gradVisitors" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3aa66a" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#3aa66a" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {gridSteps.map((pct, idx) => {
          const y = padT + chartH * (1 - pct);
          const val = Math.round(niceMax * pct);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(0,0,0,0.06)" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="9" fill="#8a96a1">{val}</text>
            </g>
          );
        })}

        <path d={viewsAreaPath} fill="url(#gradViews)" />
        <path d={visitorsAreaPath} fill="url(#gradVisitors)" />

        <path d={viewsLinePath} fill="none" stroke="#1f6aa5" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d={visitorsLinePath} fill="none" stroke="#3aa66a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />

        {hoveredIdx !== null && (
          <g>
            <line x1={hoveredX} y1={padT} x2={hoveredX} y2={padT + chartH} stroke="#64748b" strokeDasharray="2 2" strokeWidth="1.2" />
            <circle cx={hoveredX} cy={getY(series[hoveredIdx].views)} r="4.5" fill="#1f6aa5" stroke="#fff" strokeWidth="1.5" />
            <circle cx={hoveredX} cy={getY(series[hoveredIdx].visitors)} r="4.5" fill="#3aa66a" stroke="#fff" strokeWidth="1.5" />
          </g>
        )}

        {series.map((s, i) => {
          if (i % stepLabel !== 0 && i !== series.length - 1) return null;
          const x = getX(i);
          const label = s.day.split('-').slice(1).reverse().join('/');
          return (
            <text key={i} x={x} y={H - 8} textAnchor="middle" fontSize="9" fill="#8a96a1">
              {label}
            </text>
          );
        })}

        {series.map((_, i) => {
          const x = getX(i);
          const halfStep = xStep / 2;
          return (
            <rect
              key={i}
              x={x - halfStep}
              y={padT}
              width={xStep}
              height={chartH}
              fill="transparent"
              onMouseEnter={() => setHoveredIdx(i)}
              style={{ cursor: 'pointer' }}
            />
          );
        })}
      </svg>
    </div>
  );
}

function Stat({ label, display, dot, hint, children }: { label: string; display: string; dot: string; hint: string; children?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-head">
        <span>{label}</span>
        <small><i style={{ background: dot }} /> {hint}</small>
      </div>
      <strong>{display}</strong>
      {children}
    </div>
  );
}

function Chips<T extends string>({ options, value, onChange }: { options: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="chip-row">
      {options.map((o) => (
        <button key={o.id} type="button" className={`chip${value === o.id ? ' on' : ''}`} onClick={() => onChange(o.id)}>
          {o.label}
          {o.count !== undefined && <span className="chip-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

function ChannelBadge({ channel }: { channel: 'online' | 'manual' }) {
  return <span className={`channel-badge ${channel}`}>{channel === 'manual' ? 'Manual' : 'Online'}</span>;
}

function InlinePriceInput({ value, onSave }: { value: number; onSave: (val: number) => Promise<void> }) {
  const [current, setCurrent] = useState(String(value));
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCurrent(String(value));
  }, [value]);

  const commit = async () => {
    const parsed = parseFloat(current.replace(',', '.'));
    if (!isNaN(parsed) && parsed > 0 && parsed !== value) {
      setSaving(true);
      try {
        await onSave(parsed);
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      } finally {
        setSaving(false);
      }
    } else {
      setCurrent(String(value));
    }
  };

  return (
    <div className="inline-edit-wrap">
      <span className="inline-currency-prefix">R$</span>
      <input
        type="number"
        step="0.01"
        min="0.01"
        className={`inline-edit-input${saved ? ' is-saved' : ''}${saving ? ' is-saving' : ''}`}
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        title="Clique para editar o preço e pressione Enter ou clique fora para salvar"
      />
      {saved && <span className="inline-saved-check" title="Preço salvo!">✓</span>}
    </div>
  );
}

function InlineStockInput({ value, onSave }: { value: number; onSave: (val: number) => Promise<void> }) {
  const [current, setCurrent] = useState(String(value));
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCurrent(String(value));
  }, [value]);

  const commit = async () => {
    const parsed = parseInt(current, 10);
    if (!isNaN(parsed) && parsed >= 0 && parsed !== value) {
      setSaving(true);
      try {
        await onSave(parsed);
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      } finally {
        setSaving(false);
      }
    } else {
      setCurrent(String(value));
    }
  };

  return (
    <div className="inline-edit-wrap">
      <input
        type="number"
        step="1"
        min="0"
        className={`inline-edit-input stock-input${saved ? ' is-saved' : ''}${saving ? ' is-saving' : ''}`}
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        title="Clique para editar o estoque e pressione Enter ou clique fora para salvar"
      />
      {saved && <span className="inline-saved-check" title="Estoque salvo!">✓</span>}
    </div>
  );
}

function ProductTable({
  rows,
  empty,
  onStatus,
  onEdit,
  onDelete,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onQuickUpdate,
}: {
  rows: Product[];
  empty: string;
  onStatus: (id: string, status: ProductStatus, product?: Product) => void;
  onEdit?: (p: Product) => void;
  onDelete?: (p: Product) => void;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  onQuickUpdate?: (id: string, data: { price?: number; stock?: number }) => Promise<void>;
}) {
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds?.has(r.id));

  return (
    <div className="table-wrap admin-product-table-wrap">
      <table className="admin-product-table">
        <thead>
          <tr>
            {onToggleSelectAll && (
              <th className="col-checkbox">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label="Selecionar todos os produtos desta página"
                />
              </th>
            )}
            <th className="col-product-name">Produto</th>
            <th className="col-product-seller">Vendedor</th>
            <th className="col-product-price">Preço</th>
            <th className="col-product-stock">Estoque</th>
            <th className="col-product-status">Status</th>
            <th className="col-product-actions">Ações</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className={`admin-product-row${selectedIds?.has(p.id) ? ' is-selected' : ''}`}>
              {onToggleSelect && (
                <td className="col-checkbox">
                  <input
                    type="checkbox"
                    checked={selectedIds?.has(p.id) ?? false}
                    onChange={() => onToggleSelect(p.id)}
                    aria-label={`Selecionar ${p.name}`}
                  />
                </td>
              )}
              <td data-label="Produto" className="col-product-name">
                <div className="admin-product-cell">
                  <span className="mini-thumb">
                    {p.imageUrl ? <img src={p.imageUrl} alt="" /> : <ProductArt category={p.category} type={p.type} />}
                  </span>
                  <div className="admin-product-info">
                    <strong>{p.name}</strong>
                    {p.setName && <span className="admin-prod-sub">{p.setName}{p.cardNumber ? ` · ${p.cardNumber}` : ''}</span>}
                    {p.missingCards && <span className="admin-prod-missing" title={p.missingCards}>⚠️ {p.missingCards}</span>}
                  </div>
                </div>
              </td>
              <td data-label="Vendedor" className="col-product-seller">{p.seller}</td>
              <td data-label="Preço" className="col-product-price">
                {onQuickUpdate ? (
                  <InlinePriceInput value={p.price} onSave={(val) => onQuickUpdate(p.id, { price: val })} />
                ) : (
                  <strong>{brl(p.price)}</strong>
                )}
              </td>
              <td data-label="Estoque" className="col-product-stock">
                {onQuickUpdate ? (
                  <InlineStockInput value={p.stock} onSave={(val) => onQuickUpdate(p.id, { stock: val })} />
                ) : (
                  p.stock
                )}
              </td>
              <td data-label="Status" className="col-product-status"><span className={`pill ${p.status}`}>{p.status}</span></td>
              <td data-label="Ações" className="table-actions col-product-actions">
                <div className="admin-product-actions-wrap">
                  {p.status === 'pendente' && (
                    <>
                      <button type="button" className="table-btn ok" onClick={() => onStatus(p.id, 'ativo', p)}>Aprovar</button>
                      <button type="button" className="table-btn danger" onClick={() => onStatus(p.id, 'inativo', p)}>Recusar</button>
                    </>
                  )}
                  {p.status === 'ativo' && <button type="button" className="table-btn" onClick={() => onStatus(p.id, 'inativo', p)}>Pausar</button>}
                  {p.status === 'inativo' && <button type="button" className="table-btn ok" onClick={() => onStatus(p.id, 'ativo', p)}>Reativar</button>}
                  {onEdit && <button type="button" className="table-btn" onClick={() => onEdit(p)}>Editar</button>}
                  {onDelete && <button type="button" className="table-btn danger" onClick={() => onDelete(p)}>Excluir</button>}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr className="empty-row">
              <td colSpan={onToggleSelectAll ? 7 : 6} className="admin-table-empty-cell">
                <div className="admin-empty-state">
                  <span className="admin-empty-icon">✓</span>
                  <p className="admin-empty-msg">{empty}</p>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function OrderTable({
  rows,
  openId,
  onToggle,
  onStatus,
  onDelete,
  deliveryOptions = [],
  onShip,
  onRefreshTracking,
  onMarkPosted,
  onDownloadLabel,
}: {
  rows: Order[];
  openId: string | null;
  onToggle: (id: string) => void;
  onStatus: (id: string, status: OrderStatus) => void;
  onDelete?: (o: Order) => void;
  deliveryOptions?: DeliveryOption[];
  onShip?: (orderId: string, sellerId: string) => void;
  onRefreshTracking?: (orderId: string, sellerId: string) => void;
  onMarkPosted?: (orderId: string, sellerId: string) => void;
  onDownloadLabel?: (orderId: string, sellerId: string) => void;
}) {
  return (
    <div className="table-wrap admin-order-table-wrap">
      <table className="admin-order-table">
        <thead>
          <tr><th>Pedido</th><th>Canal</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Data</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const open = openId === o.id;
            return (
              <Fragment key={o.id}>
                <tr className={`admin-order-row${open ? ' is-open' : ''}`} onClick={() => onToggle(o.id)}>
                  <td data-label="Pedido" className="col-order-id">
                    <strong>{shortId(o.id)}</strong>
                    <span className="order-expand-hint" aria-hidden="true">{open ? '▲ recolher' : '▼ detalhes'}</span>
                  </td>
                  <td data-label="Canal" className="col-order-channel"><ChannelBadge channel={o.channel} /></td>
                  <td data-label="Cliente" className="col-order-customer">{customerOf(o)}</td>
                  <td data-label="Itens" className="col-order-items">{itemCount(o)}</td>
                  <td data-label="Total" className="col-order-total"><strong>{brl(o.total)}</strong></td>
                  <td data-label="Data" className="col-order-date">{dateBR(o.createdAt)}</td>
                  <td data-label="Status" className="col-order-status" onClick={(e) => e.stopPropagation()}>
                    <select value={o.status} onChange={(e) => onStatus(o.id, e.target.value as OrderStatus)} aria-label={`Status do pedido ${shortId(o.id)}`}>
                      {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
                    </select>
                  </td>
                  <td data-label="Ação" className="col-order-actions" onClick={(e) => e.stopPropagation()}>
                    {onDelete && (
                      <button type="button" className="icon-btn" onClick={() => onDelete(o)} aria-label={`Excluir pedido ${shortId(o.id)}`} title="Excluir pedido">
                        <TrashIcon />
                      </button>
                    )}
                  </td>
                </tr>
                {open && (
                  <tr className="admin-order-detail">
                    <td colSpan={8}>
                      <div className="admin-order-detail-inner">
                        <ul className="admin-order-items-list">
                          {o.items.map((item, i) => (
                            <li key={i} className="admin-order-item-li">
                              {item.imageUrl && (
                                <div className="admin-order-item-thumb">
                                  <ImageZoom
                                    src={item.imageUrl}
                                    zoomSrc={item.imageZoomUrl || item.imageUrl}
                                    alt={item.name}
                                    className="order-card-img-small"
                                  />
                                </div>
                              )}
                              <div className="admin-order-item-info">
                                <span className="order-item-name">
                                  <strong>{item.qty}×</strong> {item.name}
                                  {item.cardNumber && <span className="pill pill-num">#{item.cardNumber}</span>}
                                  {item.setName && <span className="pill pill-set">{item.setName}</span>}
                                </span>
                                <span className="muted small">
                                  {item.sellerName ? `Loja: ${item.sellerName} · ` : ''}{brl(item.price)} cada
                                  {item.condition ? ` · ${item.condition}` : ''}
                                </span>
                              </div>
                              <strong className="order-item-price">{brl(item.price * item.qty)}</strong>
                            </li>
                          ))}
                        </ul>
                        <p className="order-delivery-info muted">
                          {o.channel === 'manual'
                            ? `Venda presencial${o.customerContact ? ` · ${o.customerContact}` : ''}${o.notes ? ` · ${o.notes}` : ''}`
                            : `Entrega: ${o.deliveryRegion || '—'} · frete ${brl(o.deliveryFee)}${o.couponDiscount ? ` · cupom ${o.couponCode} (- ${brl(o.couponDiscount)})` : ''}`}
                        </p>
                        {o.channel !== 'manual' && deliveryOptions.find((d) => d.id === o.deliveryId)?.quotedByCep && (
                          <div className="shipping-groups">
                            {o.paymentGroups.map((g) => (
                              <div key={g.seller} className="shipping-group-row">
                                <span className="muted small shipping-seller-name">{g.sellerName}</span>
                                {g.trackingCode ? (
                                  <div className="shipping-pending">
                                    <a href={`https://rastreamento.correios.com.br/app/index.php?objetos=${g.trackingCode}`} target="_blank" rel="noreferrer" className="link small">
                                      Rastreio: {g.trackingCode}
                                    </a>
                                    <button type="button" className="table-btn" onClick={() => onDownloadLabel?.(o.id, g.seller)}>Baixar etiqueta</button>
                                    {g.postedAt ? (
                                      <span className="muted small">Postado em {new Date(g.postedAt).toLocaleDateString('pt-BR')}</span>
                                    ) : (
                                      <button type="button" className="table-btn ok" onClick={() => onMarkPosted?.(o.id, g.seller)}>Marcar como postado</button>
                                    )}
                                  </div>
                                ) : g.melhorEnvioId ? (
                                  <div className="shipping-pending">
                                    <span className="muted small">Frete pago, etiqueta processando...</span>
                                    <button type="button" className="table-btn" onClick={() => onRefreshTracking?.(o.id, g.seller)}>Verificar etiqueta</button>
                                  </div>
                                ) : g.status === 'pago' ? (
                                  <button type="button" className="table-btn" onClick={() => onShip?.(o.id, g.seller)}>Gerar etiqueta</button>
                                ) : (
                                  <span className="muted small">Aguardando pagamento pra gerar etiqueta</span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {rows.length === 0 && <tr><td colSpan={8} className="empty">Nenhum pedido encontrado.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

type ProductKind = 'single' | 'deck' | 'produto';
const KIND_TABS: { id: ProductKind; label: string }[] = [
  { id: 'single', label: 'Carta avulsa' },
  { id: 'deck', label: 'Deck' },
  { id: 'produto', label: 'Produto lacrado' },
];
const SEALED_CATEGORIES: { id: Category; label: string }[] = [
  { id: 'booster', label: 'Booster' },
  { id: 'box', label: 'TCG Box' },
  { id: 'acessorio', label: 'Acessório' },
];
const kindOf = (c: Category): ProductKind => (c === 'single' || c === 'deck' ? c : 'produto');

function ProductModal({
  product,
  sellers,
  onSaved,
  onClose,
  onDelete,
}: {
  product: Product | null;
  sellers: AdminSeller[];
  onSaved: (p: Product) => void;
  onClose: () => void;
  onDelete?: (p: Product) => void;
}) {
  const { user } = useAuth();
  const officialSeller = sellers.find((s) => s.isOfficial) ?? (user?.email ? sellers.find((s) => s.email === user.email) : undefined) ?? sellers[0];
  const [form, setForm] = useState<AdminProductInput>(() =>
    product
      ? {
          name: product.name,
          description: product.description,
          price: product.price,
          category: product.category,
          type: product.type,
          condition: product.condition,
          rarity: product.rarity,
          setName: product.setName,
          cardNumber: product.cardNumber,
          imageUrl: product.imageUrl,
          imageZoomUrl: product.imageZoomUrl,
          gallery: product.gallery ?? [],
          catalogRef: product.catalogRef,
          stock: product.stock,
          seller: product.sellerId,
          status: product.status,
          game: product.game || 'pokemon',
          deckFormat: product.deckFormat || 'Standard',
          deckSourceUrl: product.deckSourceUrl || '',
          deckItems: product.deckItems ?? [],
        }
      : {
          name: '',
          description: '',
          price: 0,
          category: 'single',
          type: 'colorless',
          condition: 'NM',
          rarity: 'common',
          setName: '',
          cardNumber: '',
          imageUrl: '',
          imageZoomUrl: '',
          gallery: [],
          catalogRef: '',
          stock: 1,
          seller: officialSeller?.id ?? '',
          status: 'ativo',
          game: 'pokemon',
          deckFormat: 'Standard',
          deckSourceUrl: '',
          deckItems: [],
        },
  );

  // A listagem do admin omite `description` e `deckItems` por performance — ao abrir
  // para editar, busca o documento completo para nunca perder a decklist nem a descrição.
  useEffect(() => {
    if (!product?.id) return;
    let cancelled = false;
    api
      .adminProduct(product.id)
      .then((full) => {
        if (cancelled) return;
        setForm((prev) => ({
          ...prev,
          description: full.description ?? prev.description,
          deckFormat: full.deckFormat || prev.deckFormat || 'Standard',
          deckSourceUrl: full.deckSourceUrl || prev.deckSourceUrl || '',
          deckItems: full.deckItems ?? prev.deckItems ?? [],
          gallery: full.gallery ?? prev.gallery ?? [],
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [product?.id]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const kind = kindOf(form.category);
  const set = <K extends keyof AdminProductInput>(key: K, value: AdminProductInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const [isPickingCard, setIsPickingCard] = useState<boolean>(!product);
  const hasSelectedCard = Boolean(form.imageUrl && form.name);
  const [marketPriceSuggestion, setMarketPriceSuggestion] = useState<CardHit['marketPrice'] | null>(null);

  const switchKind = (next: ProductKind) => {
    if (next === 'single' || next === 'deck') set('category', next);
    else if (kind !== 'produto') set('category', 'booster');
    if (!product) setIsPickingCard(true);
  };

  const pickCard = (c: CardHit) => {
    setForm((f) => ({
      ...f,
      name: c.name,
      game: c.game || f.game || 'pokemon',
      setName: c.set,
      cardNumber: c.number,
      rarity: c.rarity,
      imageUrl: c.imageUrl,
      imageZoomUrl: c.imageLarge,
      catalogRef: `card:${c.id}`,
      price: f.price > 0 ? f.price : (c.marketPrice?.avg ?? f.price),
    }));
    setMarketPriceSuggestion(c.marketPrice || null);
    setIsPickingCard(false);
  };

  const pickCatalog = (p: CatalogHit) => {
    setForm((f) => ({
      ...f,
      name: p.name,
      setName: p.setName,
      imageUrl: p.imageUrl,
      imageZoomUrl: p.imageZoomUrl || p.imageUrl,
      catalogRef: `sealed:${p.id}`,
      category: kind === 'produto' ? (/box/i.test(p.name) ? 'box' : /booster|pack/i.test(p.name) ? 'booster' : 'acessorio') : f.category,
    }));
    setIsPickingCard(false);
  };

  const uploadFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const { url } = await api.uploadImage(file);
      setForm((f) => ({ ...f, imageUrl: url, imageZoomUrl: url }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = product ? await api.adminUpdateProduct(product.id, form) : await api.adminCreateProduct(form);
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const heroTitle = product ? 'Editar anúncio' : 'Novo anúncio';
  const heroSub = {
    single: 'Carta avulsa: busque a carta oficial ou preencha à mão.',
    deck: 'Importe direto do MYP por link, cole sua decklist ou edite carta a carta.',
    set: 'Selecione a coleção oficial de Pokémon para vender o set completo.',
    produto: 'Busque o booster, box ou acessório pelo nome ou preencha à mão.',
  }[kind];

  return (
    <Modal labelledBy="product-modal-title" onClose={onClose} wide panelClassName="modal-tone-blue seller-product-modal-panel">
      <form className="admin-form" onSubmit={submit}>
        <ModalHero titleId="product-modal-title" tone="blue" title={heroTitle} subtitle={heroSub} icon={<TagIcon />} />

        <div className="modal-tabs" role="tablist" aria-label="Tipo de anúncio">
          {KIND_TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={kind === t.id} className={kind === t.id ? 'on' : ''} onClick={() => switchKind(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {kind === 'single' && (
          hasSelectedCard && !isPickingCard ? (
            <div className="selected-card-banner">
              <div className="selected-card-content">
                <span className="selected-card-thumb">
                  <img src={form.imageUrl} alt="" />
                </span>
                <div className="selected-card-info">
                  <div className="selected-card-tag-row">
                    <span className="selected-card-tag">✓ Carta selecionada</span>
                    {form.rarity && <span className={`rarity-tag ${RARITY_CLASS[form.rarity]}`}>{RARITY_LABEL[form.rarity] || form.rarity}</span>}
                  </div>
                  <strong className="selected-card-name">{form.name}</strong>
                  <p className="selected-card-meta">
                    {form.setName && <span>Coleção: {form.setName}</span>}
                    {form.cardNumber && <span> · Nº {form.cardNumber}</span>}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="selected-card-change-btn"
                onClick={() => setIsPickingCard(true)}
                aria-label="Trocar carta selecionada"
              >
                <CloseIcon />
                <span>Trocar carta</span>
              </button>
            </div>
          ) : (
            <div className="admin-field wide card-finder-box">
              <div className="card-finder-head-row">
                <span>Buscar carta oficial</span>
                {hasSelectedCard && (
                  <button
                    type="button"
                    className="table-btn"
                    onClick={() => setIsPickingCard(false)}
                  >
                    Voltar para carta selecionada
                  </button>
                )}
              </div>
              <CardPicker
                selectedId={form.catalogRef}
                initialGame={form.game || 'pokemon'}
                onGameChange={(g: string) => {
                  set('game', g);
                  const firstAttr = GAME_CARD_ATTRIBUTES[g]?.values[0]?.id ?? 'colorless';
                  set('type', firstAttr);
                }}
                onPick={pickCard}
              />
            </div>
          )
        )}

        {kind === 'deck' && (
          <DeckBuilderEditor
            game={form.game || 'pokemon'}
            items={form.deckItems ?? []}
            format={form.deckFormat || 'Standard'}
            sourceUrl={form.deckSourceUrl || ''}
            onChangeItems={(next) => setForm((f) => ({ ...f, deckItems: next }))}
            onChangeFormat={(next) => setForm((f) => ({ ...f, deckFormat: next }))}
            onChangeSourceUrl={(next) => setForm((f) => ({ ...f, deckSourceUrl: next }))}
            onApplyImportedDeck={(parsed) => {
              setForm((f) => ({
                ...f,
                name: parsed.name || f.name,
                description: parsed.description || f.description,
                price: parsed.suggestedPrice > 0 && !f.price ? parsed.suggestedPrice : f.price,
                imageUrl: parsed.coverImageUrl || f.imageUrl,
                imageZoomUrl: parsed.coverImageUrl || f.imageZoomUrl,
                deckFormat: parsed.format || f.deckFormat || 'Standard',
                deckSourceUrl: parsed.sourceUrl || f.deckSourceUrl || '',
                deckItems: parsed.items,
              }));
            }}
            onPinCoverImage={(url) => {
              setForm((f) => ({ ...f, imageUrl: url, imageZoomUrl: url }));
            }}
            onGenerateDescription={(text) => {
              setForm((f) => ({ ...f, description: text }));
            }}
          />
        )}

        {kind === 'produto' && (
          hasSelectedCard && !isPickingCard ? (
            <div className="selected-card-banner">
              <div className="selected-card-content">
                <span className="selected-card-thumb product">
                  <img src={form.imageUrl} alt="" />
                </span>
                <div className="selected-card-info">
                  <span className="selected-card-tag">✓ Produto selecionado</span>
                  <strong className="selected-card-name">{form.name}</strong>
                  <p className="selected-card-meta">
                    {form.setName && <span>Coleção: {form.setName}</span>}
                    {form.category && <span> · {SEALED_CATEGORIES.find((c) => c.id === form.category)?.label || form.category}</span>}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="selected-card-change-btn"
                onClick={() => setIsPickingCard(true)}
                aria-label="Trocar produto selecionado"
              >
                <CloseIcon />
                <span>Trocar produto</span>
              </button>
            </div>
          ) : (
            <div className="admin-field wide card-finder-box">
              <div className="card-finder-head-row">
                <span>Buscar produto</span>
                {hasSelectedCard && (
                  <button
                    type="button"
                    className="table-btn"
                    onClick={() => setIsPickingCard(false)}
                  >
                    Voltar para produto selecionado
                  </button>
                )}
              </div>
              <CatalogPicker
                selectedId={form.catalogRef}
                onPick={pickCatalog}
              />
            </div>
          )
        )}

        {kind === 'deck' && (
          <div className="seller-section-divider">
            <span>Detalhes & Publicação</span>
          </div>
        )}

        <div className="admin-form-grid seller-product-form-grid">
          {kind !== 'single' && (
            <>
              <label className="admin-field">Card Game (TCG)
                <select
                  value={form.game || 'pokemon'}
                  onChange={(e) => {
                    const nextGame = e.target.value;
                    set('game', nextGame);
                    const firstAttr = GAME_CARD_ATTRIBUTES[nextGame]?.values[0]?.id ?? 'colorless';
                    set('type', firstAttr);
                  }}
                >
                  <optgroup label="Principais TCGs">
                    {TOP_GAMES.map((g) => <option key={g.id} value={g.id}>{g.icon} {g.label}</option>)}
                  </optgroup>
                  <optgroup label="Outros TCGs">
                    {EXTENDED_GAMES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                  </optgroup>
                  <optgroup label="Acessórios e Geral">
                    <option value="universal">🌐 Universal / Multijogos (Sleeves, Toploaders etc.)</option>
                  </optgroup>
                </select>
              </label>

              {kind === 'produto' ? (
                <label className="admin-field">Tipo de produto
                  <select value={form.category} onChange={(e) => set('category', e.target.value as Category)}>
                    {SEALED_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
              ) : (
                <label className="admin-field">Vendedor
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={
                      product
                        ? (sellers.find((s) => s.id === form.seller)?.name || product.seller || 'Loja')
                        : `${officialSeller?.name ?? 'Loja Oficial'} (Sua loja)`
                    }
                    title="O vendedor do anúncio é a sua própria loja"
                  />
                </label>
              )}
            </>
          )}

          <label className="admin-field">Nome
            <input required minLength={2} maxLength={120} value={form.name} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label className="admin-field">Coleção / set
            <input maxLength={80} value={form.setName} onChange={(e) => set('setName', e.target.value)} />
          </label>

          {kind === 'single' && (
            <>
              <label className="admin-field">Número na coleção
                <input maxLength={20} placeholder="ex.: 025/165" value={form.cardNumber} onChange={(e) => set('cardNumber', e.target.value)} />
              </label>
              <label className="admin-field">Condição
                <select value={form.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
                  {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
                </select>
              </label>
              <label className="admin-field">Raridade
                <select value={form.rarity} onChange={(e) => set('rarity', e.target.value as Rarity)}>
                  {RARITIES.map((r) => <option key={r} value={r}>{RARITY_LABEL[r]}</option>)}
                </select>
              </label>
              <label className="admin-field">{GAME_CARD_ATTRIBUTES[form.game || 'pokemon']?.label ?? 'Tipo / Atributo'}
                <select value={form.type} onChange={(e) => set('type', e.target.value)}>
                  {(GAME_CARD_ATTRIBUTES[form.game || 'pokemon']?.values ?? GAME_CARD_ATTRIBUTES.pokemon.values).map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </label>
              <label className="admin-field wide">Vendedor
                <input
                  type="text"
                  readOnly
                  disabled
                  value={
                    product
                      ? (sellers.find((s) => s.id === form.seller)?.name || product.seller || 'Loja')
                      : `${officialSeller?.name ?? 'Loja Oficial'} (Sua loja)`
                  }
                  title="O vendedor do anúncio é a sua própria loja"
                />
              </label>
            </>
          )}

          {kind === 'produto' && (
            <label className="admin-field wide">Vendedor
              <input
                type="text"
                readOnly
                disabled
                value={
                  product
                    ? (sellers.find((s) => s.id === form.seller)?.name || product.seller || 'Loja')
                    : `${officialSeller?.name ?? 'Loja Oficial'} (Sua loja)`
                }
                title="O vendedor do anúncio é a sua própria loja"
              />
            </label>
          )}

          <div className="admin-field wide seller-compact-trio">
            <div className="admin-field">
              <div className="price-label-row">
                <label htmlFor="admin-price">Preço (R$)</label>
                {kind === 'single' && marketPriceSuggestion && (
                  <button
                    type="button"
                    className="apply-market-price-pill"
                    title="Aplicar preço sugerido pelo mercado nacional (1 clique)"
                    onClick={() => set('price', marketPriceSuggestion.avg)}
                  >
                    ✨ R$ {marketPriceSuggestion.avg.toFixed(2).replace('.', ',')}
                  </button>
                )}
              </div>
              <input id="admin-price" type="number" required min={0.01} step="0.01" value={form.price || ''} onChange={(e) => set('price', Number(e.target.value))} />
            </div>
            <label className="admin-field">Estoque
              <input type="number" required min={0} max={9999} step={1} value={form.stock} onChange={(e) => set('stock', Number(e.target.value))} />
            </label>
            <label className="admin-field">Status
              <select value={form.status} onChange={(e) => set('status', e.target.value as ProductStatus)}>
                <option value="ativo">Ativo</option>
                <option value="pendente">Pendente</option>
                <option value="inativo">Inativo</option>
              </select>
            </label>
          </div>

          <div className="admin-field wide seller-media-pair">
            <div className="seller-media-card product-image-field">
              <span className="seller-media-label">Imagem {kind === 'single' ? 'da carta' : 'do anúncio'}</span>
              <div className="product-image-row">
                {form.imageUrl ? (
                  <ImageZoom src={form.imageUrl} zoomSrc={form.imageZoomUrl || undefined} alt={form.name || 'Produto'} className="product-image-preview" />
                ) : (
                  <div className="product-image-empty">Sem imagem</div>
                )}
                <div className="product-image-actions">
                  <label className="table-btn">
                    {uploading ? 'Enviando…' : 'Enviar foto'}
                    <input type="file" accept="image/*" hidden disabled={uploading} onChange={uploadFile} />
                  </label>
                  {form.imageUrl && (
                    <button type="button" className="table-btn danger" onClick={() => setForm((f) => ({ ...f, imageUrl: '', imageZoomUrl: '' }))}>Remover</button>
                  )}
                </div>
              </div>
            </div>

            <div className="seller-media-card seller-media-gallery">
              <ProductGalleryField gallery={form.gallery ?? []} onChange={(update) => setForm((f) => ({ ...f, gallery: update(f.gallery ?? []) }))} />
            </div>
          </div>

          <label className="admin-field wide seller-description-field">
            <span className="seller-description-head">
              Descrição <small>{(form.description || '').length}/2000</small>
            </span>
            <textarea rows={4} maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </label>
        </div>

        {error && <p className="error seller-modal-error">{error}</p>}
        <div className="modal-actions seller-modal-actions">
          {product && onDelete && (
            <button type="button" className="icon-btn" onClick={() => onDelete(product)} aria-label="Excluir anúncio" title="Excluir anúncio">
              <TrashIcon />
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : 'Salvar anúncio'}</button>
        </div>
      </form>
    </Modal>
  );
}

type SaleLine = { productId: string; qty: number; price: number };

function SaleModal({ products, onSaved, onClose }: { products: Product[]; onSaved: () => void; onClose: () => void }) {
  const [customerName, setCustomerName] = useState('');
  const [customerContact, setCustomerContact] = useState('');
  const [status, setStatus] = useState<OrderStatus>('entregue');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<SaleLine[]>(() =>
    products[0] ? [{ productId: products[0].id, qty: 1, price: products[0].price }] : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const priceOf = (id: string) => products.find((p) => p.id === id)?.price ?? 0;
  const total = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const updateLine = (i: number, patch: Partial<SaleLine>) => setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.adminCreateSale({ customerName, customerContact, status, notes, items: lines.map((l) => ({ productId: l.productId, qty: l.qty, price: l.price })) });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal labelledBy="sale-modal-title" onClose={onClose} wide panelClassName="modal-tone-gold">
      <form className="admin-form" onSubmit={submit}>
        <ModalHero titleId="sale-modal-title" tone="gold" title="Nova venda manual" subtitle="Venda presencial ou fora do site. Entra no faturamento do mês e baixa o estoque." icon={<PackageIcon />} />
        <div className="admin-form-grid">
          <label className="admin-field">Cliente
            <input required minLength={2} maxLength={80} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </label>
          <label className="admin-field">Contato (opcional)
            <input maxLength={120} placeholder="WhatsApp, e-mail…" value={customerContact} onChange={(e) => setCustomerContact(e.target.value)} />
          </label>
          <label className="admin-field">Status
            <select value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)}>
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="admin-field wide">Observações
            <input maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>

        <div className="sale-lines">
          {lines.map((line, i) => (
            <div key={i} className="sale-line">
              <select value={line.productId} aria-label="Produto" onChange={(e) => updateLine(i, { productId: e.target.value, price: priceOf(e.target.value) })}>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} · estoque {p.stock}</option>)}
              </select>
              <input type="number" min={1} max={999} value={line.qty} aria-label="Quantidade" onChange={(e) => updateLine(i, { qty: Math.max(1, Number(e.target.value)) })} />
              <input type="number" min={0} step="0.01" value={line.price} aria-label="Preço unitário" onChange={(e) => updateLine(i, { price: Number(e.target.value) })} />
              <button type="button" className="table-btn danger" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}>Remover</button>
            </div>
          ))}
          <button type="button" className="table-btn" disabled={products.length === 0} onClick={() => setLines((prev) => [...prev, { productId: products[0].id, qty: 1, price: products[0].price }])}>
            + Adicionar item
          </button>
        </div>

        <p className="sale-total">Total <strong>{brl(total)}</strong></p>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-blue" disabled={busy || lines.length === 0}>{busy ? 'Registrando…' : 'Registrar venda'}</button>
        </div>
      </form>
    </Modal>
  );
}

function UserModal({ userId, onClose, onChanged }: { userId: string; onClose: () => void; onChanged: () => void }) {
  const { user: me } = useAuth();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [form, setForm] = useState<AdminUserInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [confirmRoleChange, setConfirmRoleChange] = useState(false);

  const load = async () => {
    const d = await api.adminUserDetail(userId);
    setDetail(d);
    setForm({ name: d.user.name, nickname: d.user.nickname, city: d.user.city, phone: d.user.phone ?? '', role: d.user.role });
  };

  useEffect(() => {
    load().catch((e: Error) => setError(e.message));
    // load muda só com o userId; recriar a função a cada render não é necessário
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const set = <K extends keyof AdminUserInput>(key: K, value: AdminUserInput[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      await api.adminUpdateUser(userId, form);
      await load();
      setSaved('Alterações salvas.');
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || !detail) return;
    if (form.role !== detail.user.role) {
      setConfirmRoleChange(true);
      return;
    }
    await save();
  };

  const spent = detail?.orders.filter((o) => o.status !== 'cancelado').reduce((s, o) => s + o.total, 0) ?? 0;

  return (
    <Modal labelledBy="user-modal-title" onClose={onClose} wide panelClassName="modal-tone-violet">
      <div className="admin-form">
        {!detail && !error && <p className="empty">Carregando…</p>}
        {error && !detail && <p className="error">{error}</p>}
        {detail && form && (
          <>
            <ModalHero titleId="user-modal-title" tone="violet" title={detail.user.name} subtitle={`${detail.user.email} · cliente desde ${dateBR(detail.user.createdAt)}`} icon={<Avatar name={detail.user.name} src={detail.user.avatarUrl} size="lg" />} />

            <div className="user-kpis">
              <div><strong>{detail.orders.length}</strong><span>pedidos</span></div>
              <div><strong>{brl(spent)}</strong><span>total comprado</span></div>
              <div>
                <strong>{detail.seller ? 'Sim' : 'Não'}</strong>
                <span>
                  {detail.seller ? <Link to={`/loja/${detail.seller.id}`} className="user-store-link">loja {detail.seller.name}</Link> : 'vendedor'}
                </span>
              </div>
            </div>

            <form onSubmit={submit} className="admin-form-grid">
              <label className="admin-field">Nome
                <input required minLength={2} maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} />
              </label>
              <label className="admin-field">Apelido
                <input maxLength={40} value={form.nickname} onChange={(e) => set('nickname', e.target.value)} />
              </label>
              <label className="admin-field">Cidade
                <input maxLength={80} value={form.city} onChange={(e) => set('city', e.target.value)} />
              </label>
              <label className="admin-field">Telefone
                <input maxLength={20} value={form.phone} onChange={(e) => set('phone', e.target.value)} />
              </label>
              <label className="admin-field">Papel
                <select value={form.role} disabled={detail.user.id === me?.id} onChange={(e) => set('role', e.target.value as 'user' | 'admin')}>
                  <option value="user">Cliente</option>
                  <option value="admin">Administrador</option>
                </select>
              </label>
              <div className="modal-actions wide">
                {error && <p className="error">{error}</p>}
                <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : 'Salvar alterações'}</button>
              </div>
              <SaveSuccessModal
                open={Boolean(saved)}
                onClose={() => setSaved('')}
                kicker="USUÁRIO ATUALIZADO"
                title="Alterações salvas!"
                subtitle="Os dados da conta já foram atualizados no sistema."
              />
            </form>

            <h3 className="user-orders-title">Pedidos recentes</h3>
            {detail.orders.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>Nenhum pedido ainda.</p>}
            <ul className="user-orders">
              {detail.orders.slice(0, 8).map((o) => (
                <li key={o.id}>
                  <span>{shortId(o.id)} · {dateBR(o.createdAt)}</span>
                  <span className={`pill order-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span>
                  <strong>{brl(o.total)}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {confirmRoleChange && form && (
        <Modal labelledBy="confirm-role-title" onClose={() => setConfirmRoleChange(false)} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-role-title"
              tone="violet"
              title={form.role === 'admin' ? 'Dar acesso de administrador?' : 'Remover acesso de administrador?'}
              subtitle={
                form.role === 'admin'
                  ? `${form.name} vai poder gerenciar produtos, pedidos e outros usuários.`
                  : `${form.name} perde o acesso ao painel de administração.`
              }
              icon={<UsersIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={() => setConfirmRoleChange(false)}>Cancelar</button>
              <button
                type="button"
                className="btn btn-blue"
                disabled={busy}
                onClick={() => {
                  setConfirmRoleChange(false);
                  void save();
                }}
              >
                {busy ? 'Salvando…' : 'Confirmar'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

type DeliveryDraft = { id: string; region: string; time: string; fee: string; freeAbove: string; description: string; quotedByCep: boolean };
type PartnerDraft = { id: string; name: string; imageUrl: string; url: string };
type SettingsDraft = {
  deliveryOptions: DeliveryDraft[];
  partners: PartnerDraft[];
  contactEmail: string;
  contactWhatsapp: string;
  city: string;
  instagramUrl: string;
  whatsappCommunityUrl: string;
  melhorEnvioToken: string;
  melhorEnvioSandbox: boolean;
  originZip: string;
  originName: string;
  originDocument: string;
  originPhone: string;
  originEmail: string;
  originStreet: string;
  originNumber: string;
  originComplement: string;
  originNeighborhood: string;
  originCity: string;
  originState: string;
  pickupAddress: string;
  pickupInstructions: string;
  minOrderSubtotal: string;
};

function ConfigPanel({
  onError,
  officialSeller,
  uploadingLogo,
  onUploadOfficialLogo,
  onResetOfficialLogo,
}: {
  onError: (msg: string) => void;
  officialSeller: AdminSeller | null;
  uploadingLogo: boolean;
  onUploadOfficialLogo: (file: File) => void;
  onResetOfficialLogo: () => void;
}) {
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [cepLookup, setCepLookup] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [uploadingPartner, setUploadingPartner] = useState<number | null>(null);

  useEffect(() => {
    api
      .adminSettings()
      .then((s) =>
        setDraft({
          deliveryOptions: s.deliveryOptions.map((d) => ({
            id: d.id,
            region: d.region,
            time: d.time,
            fee: String(d.fee),
            freeAbove: d.freeAbove != null ? String(d.freeAbove) : '',
            description: d.description ?? '',
            quotedByCep: d.quotedByCep,
          })),
          partners: (s.partners ?? []).map((p) => ({ id: p.id, name: p.name, imageUrl: p.imageUrl, url: p.url ?? '' })),
          contactEmail: s.contactEmail,
          contactWhatsapp: s.contactWhatsapp,
          city: s.city,
          instagramUrl: s.instagramUrl,
          whatsappCommunityUrl: s.whatsappCommunityUrl,
          melhorEnvioToken: s.melhorEnvioToken,
          melhorEnvioSandbox: s.melhorEnvioSandbox,
          originZip: s.originZip,
          originName: s.originName,
          originDocument: s.originDocument,
          originPhone: s.originPhone,
          originEmail: s.originEmail,
          originStreet: s.originStreet,
          originNumber: s.originNumber,
          originComplement: s.originComplement,
          originNeighborhood: s.originNeighborhood,
          originCity: s.originCity,
          originState: s.originState,
          pickupAddress: s.pickupAddress || 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000',
          pickupInstructions: s.pickupInstructions || 'Retirada no balcão da loja. Apresente o comprovante ou número do pedido ao chegar.',
          minOrderSubtotal: String(typeof s.minOrderSubtotal === 'number' ? s.minOrderSubtotal : 10),
        }),
      )
      .catch((e: Error) => onError(e.message));
    // carrega uma vez ao abrir a aba
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft) return <p className="empty">Carregando configurações…</p>;

  const setRow = (i: number, patch: Partial<DeliveryDraft>) =>
    setDraft((d) => d && { ...d, deliveryOptions: d.deliveryOptions.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) });
  const addRow = () =>
    setDraft((d) =>
      d && { ...d, deliveryOptions: [...d.deliveryOptions, { id: `regiao-${Date.now().toString(36)}`, region: '', time: '', fee: '0', freeAbove: '', description: '', quotedByCep: false }] },
    );
  const removeRow = (i: number) => setDraft((d) => d && { ...d, deliveryOptions: d.deliveryOptions.filter((_, idx) => idx !== i) });

  const setPartnerRow = (i: number, patch: Partial<PartnerDraft>) =>
    setDraft((d) => d && { ...d, partners: d.partners.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) });
  const addPartnerRow = () =>
    setDraft((d) => d && { ...d, partners: [...d.partners, { id: `parceiro-${Date.now().toString(36)}`, name: '', imageUrl: '', url: '' }] });
  const removePartnerRow = (i: number) => setDraft((d) => d && { ...d, partners: d.partners.filter((_, idx) => idx !== i) });
  const movePartnerRow = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      if (!d) return d;
      const j = i + dir;
      if (j < 0 || j >= d.partners.length) return d;
      const partners = [...d.partners];
      [partners[i], partners[j]] = [partners[j], partners[i]];
      return { ...d, partners };
    });
  const uploadPartnerLogo = async (i: number, file: File) => {
    setUploadingPartner(i);
    try {
      const { url } = await api.uploadImage(file);
      setPartnerRow(i, { imageUrl: url });
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setUploadingPartner(null);
    }
  };

  const setField = <
    K extends
      | 'contactEmail'
      | 'contactWhatsapp'
      | 'city'
      | 'instagramUrl'
      | 'whatsappCommunityUrl'
      | 'melhorEnvioToken'
      | 'originZip'
      | 'originName'
      | 'originDocument'
      | 'originPhone'
      | 'originEmail'
      | 'originStreet'
      | 'originNumber'
      | 'originComplement'
      | 'originNeighborhood'
      | 'originCity'
      | 'originState'
      | 'pickupAddress'
      | 'pickupInstructions'
      | 'minOrderSubtotal',
  >(
    key: K,
    value: string,
  ) => setDraft((d) => d && { ...d, [key]: value });

  // Busca automática por CEP (ViaCEP) — preenche rua/bairro/cidade/UF sozinho, só número e
  // complemento continuam manuais (CEP não sabe disso). Dispara ao sair do campo de CEP.
  const lookupOriginCep = async () => {
    const digits = (draft?.originZip ?? '').replace(/\D/g, '');
    if (digits.length !== 8) return;
    setCepLookup('loading');
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await res.json();
      if (data.erro) {
        setCepLookup('error');
        return;
      }
      setDraft((d) => d && {
        ...d,
        originStreet: data.logradouro || d.originStreet,
        originNeighborhood: data.bairro || d.originNeighborhood,
        originCity: data.localidade || d.originCity,
        originState: data.uf || d.originState,
      });
      setCepLookup('success');
      setTimeout(() => setCepLookup((s) => (s === 'success' ? 'idle' : s)), 2500);
    } catch {
      setCepLookup('error');
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.adminSaveSettings({
        deliveryOptions: draft.deliveryOptions.map((d) => ({
          id: d.id,
          region: d.region.trim(),
          time: d.time.trim(),
          fee: Number(d.fee) || 0,
          freeAbove: d.freeAbove.trim() === '' ? null : Number(d.freeAbove),
          description: d.description.trim(),
          quotedByCep: d.quotedByCep,
        })),
        partners: draft.partners
          .filter((p) => p.name.trim() && p.imageUrl.trim())
          .map((p) => ({ id: p.id, name: p.name.trim(), imageUrl: p.imageUrl.trim(), url: p.url.trim() })),
        contactEmail: draft.contactEmail.trim(),
        contactWhatsapp: draft.contactWhatsapp.trim(),
        city: draft.city.trim(),
        instagramUrl: draft.instagramUrl.trim(),
        whatsappCommunityUrl: draft.whatsappCommunityUrl.trim(),
        melhorEnvioToken: draft.melhorEnvioToken.trim(),
        melhorEnvioSandbox: draft.melhorEnvioSandbox,
        originZip: draft.originZip.trim(),
        originName: draft.originName.trim(),
        originDocument: draft.originDocument.trim(),
        originPhone: draft.originPhone.trim(),
        originEmail: draft.originEmail.trim(),
        originStreet: draft.originStreet.trim(),
        originNumber: draft.originNumber.trim(),
        originComplement: draft.originComplement.trim(),
        originNeighborhood: draft.originNeighborhood.trim(),
        originCity: draft.originCity.trim(),
        originState: draft.originState.trim().toUpperCase(),
        pickupAddress: draft.pickupAddress.trim(),
        pickupInstructions: draft.pickupInstructions.trim(),
        minOrderSubtotal: Math.max(0, Number(draft.minOrderSubtotal.replace(',', '.')) || 0),
      });
      setSavedOpen(true);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="config" onSubmit={save}>
      <section className="panel config-section">
        <div className="panel-head">
          <div>
            <h3>Entregas</h3>
            <p className="muted config-lead">Regiões, taxas e frete grátis. Vale para o checkout e para as páginas de entrega. Marque "Correios" pra região cotar o frete real pelo CEP no carrinho (precisa do Melhor Envio configurado abaixo) — a Taxa cadastrada vira só o valor de reserva caso a cotação falhe.</p>
          </div>
          <button type="button" className="table-btn" onClick={addRow}>+ Adicionar região</button>
        </div>
        <div className="config-head">
          <span>Região</span><span>Prazo</span><span>Taxa (R$)</span><span>Grátis acima de (R$)</span><span>Descrição</span><span>Cota por CEP</span><span />
        </div>
        {draft.deliveryOptions.map((row, i) => (
          <div className="config-row" key={row.id}>
            <input required aria-label="Região" value={row.region} onChange={(e) => setRow(i, { region: e.target.value })} />
            <input required aria-label="Prazo" placeholder="ex.: 30 min" value={row.time} onChange={(e) => setRow(i, { time: e.target.value })} />
            <input required type="number" min={0} step="0.01" aria-label="Taxa" value={row.fee} onChange={(e) => setRow(i, { fee: e.target.value })} />
            <input type="number" min={0} step="0.01" aria-label="Frete grátis acima de" placeholder="sem frete grátis" value={row.freeAbove} onChange={(e) => setRow(i, { freeAbove: e.target.value })} />
            <input aria-label="Descrição" value={row.description} onChange={(e) => setRow(i, { description: e.target.value })} />
            <label className="quoted-field">
              <input type="checkbox" checked={row.quotedByCep} onChange={(e) => setRow(i, { quotedByCep: e.target.checked })} />
              Correios
            </label>
            <button type="button" className="table-btn danger" disabled={draft.deliveryOptions.length === 1} onClick={() => removeRow(i)}>Remover</button>
          </div>
        ))}
      </section>

      <div className="config-row-pair">
        <section className="panel config-section config-section-half">
          <div className="panel-head">
            <div>
              <h3>Retirada no Balcão (Loja Física)</h3>
              <p className="muted config-lead">Endereço e orientações exibidos para o comprador que escolhe "Retirada na Loja" no carrinho e no pedido.</p>
            </div>
          </div>
          <div className="admin-form-grid">
            <label className="admin-field wide">Endereço completo de retirada
              <input
                placeholder="Ex.: Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000"
                value={draft.pickupAddress}
                onChange={(e) => setField('pickupAddress', e.target.value)}
              />
            </label>
            <label className="admin-field wide">Instruções e horários de retirada
              <textarea
                rows={3}
                placeholder="Ex.: Retirada no balcão da loja de seg a sex das 10h às 18h. Apresente o comprovante ou número do pedido ao chegar."
                value={draft.pickupInstructions}
                onChange={(e) => setField('pickupInstructions', e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="panel config-section config-section-half">
          <div className="panel-head">
            <div>
              <h3>Contato e marca</h3>
              <p className="muted config-lead">Aparecem na página Sobre e no rodapé.</p>
            </div>
          </div>
          <div className="admin-form-grid">
            {officialSeller && (
              <div className="admin-field wide">
                <span>Logo / Avatar da loja oficial ({officialSeller.name})</span>
                <div className="product-image-row" style={{ marginTop: 6 }}>
                  <span className="store-icon">
                    {officialSeller.logoUrl ? <img src={officialSeller.logoUrl} alt={officialSeller.name} /> : <ShopIcon />}
                  </span>
                  <div className="product-image-actions">
                    <label className="table-btn">
                      {uploadingLogo ? 'Enviando…' : 'Enviar imagem'}
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        disabled={uploadingLogo}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onUploadOfficialLogo(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {officialSeller.hasCustomLogo && (
                      <button
                        type="button"
                        className="table-btn"
                        disabled={uploadingLogo}
                        onClick={onResetOfficialLogo}
                      >
                        Usar logo padrão
                      </button>
                    )}
                  </div>
                </div>
                <small className="muted">Aparece na página de Lojas, na vitrine oficial e nos pedidos.</small>
              </div>
            )}
            <label className="admin-field">E-mail de contato
              <input type="email" required value={draft.contactEmail} onChange={(e) => setField('contactEmail', e.target.value)} />
            </label>
            <label className="admin-field">Cidade-sede
              <input value={draft.city} onChange={(e) => setField('city', e.target.value)} />
            </label>
            <label className="admin-field">Valor mínimo do pedido (R$)
              <input
                type="number"
                min={0}
                max={10000}
                step="0.50"
                value={draft.minOrderSubtotal}
                onChange={(e) => setField('minOrderSubtotal', e.target.value)}
                placeholder="10"
              />
              <small className="muted">Use 0 para sem mínimo ou 1 para testes (padrão: R$ 10,00).</small>
            </label>
          </div>
        </section>
      </div>

      <section className="panel config-section">
        <div className="panel-head">
          <div>
            <h3>Parceiros</h3>
            <p className="muted config-lead">Logos exibidas na seção "Parceiros" da home, na ordem abaixo. O link é opcional — se preenchido, a logo abre o site/Instagram/WhatsApp do parceiro em uma nova aba.</p>
          </div>
          <button type="button" className="table-btn" onClick={addPartnerRow}>+ Adicionar parceiro</button>
        </div>
        {draft.partners.map((row, i) => (
          <div className="config-row partner-config-row" key={row.id}>
            <div className="product-image-row">
              {row.imageUrl ? (
                <img src={trimLogoUrl(row.imageUrl)} alt={row.name || 'Logo do parceiro'} className="partner-row-preview" />
              ) : (
                <div className="product-image-empty partner-row-preview">Sem logo</div>
              )}
              <label className="table-btn">
                {uploadingPartner === i ? 'Enviando…' : 'Enviar logo'}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={uploadingPartner === i}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadPartnerLogo(i, file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <input aria-label="Nome do parceiro" placeholder="Nome do parceiro" value={row.name} onChange={(e) => setPartnerRow(i, { name: e.target.value })} />
            <input type="url" aria-label="Link do parceiro" placeholder="https://instagram.com/parceiro (opcional)" value={row.url} onChange={(e) => setPartnerRow(i, { url: e.target.value })} />
            <div className="partner-row-actions">
              <button type="button" className="table-btn" disabled={i === 0} onClick={() => movePartnerRow(i, -1)} aria-label="Mover para cima">↑</button>
              <button type="button" className="table-btn" disabled={i === draft.partners.length - 1} onClick={() => movePartnerRow(i, 1)} aria-label="Mover para baixo">↓</button>
              <button type="button" className="table-btn danger" onClick={() => removePartnerRow(i)}>Remover</button>
            </div>
          </div>
        ))}
        {draft.partners.length === 0 && <p className="empty">Nenhum parceiro cadastrado ainda.</p>}
      </section>

      <section className="panel config-section">
        <div className="panel-head">
          <div>
            <h3>Redes sociais</h3>
            <p className="muted config-lead">Alimentam a barra fixa de ícones e o botão de WhatsApp nas páginas do site. Deixe em branco para esconder o ícone.</p>
          </div>
        </div>
        <div className="admin-form-grid">
          <label className="admin-field">WhatsApp
            <input value={draft.contactWhatsapp} placeholder="(73) 99999-9999" onChange={(e) => setField('contactWhatsapp', e.target.value)} />
          </label>
          <label className="admin-field">Link do Instagram
            <input type="url" placeholder="https://instagram.com/itacaretcg" value={draft.instagramUrl} onChange={(e) => setField('instagramUrl', e.target.value)} />
          </label>
          <label className="admin-field wide">Link da comunidade do WhatsApp
            <input type="url" placeholder="https://chat.whatsapp.com/…" value={draft.whatsappCommunityUrl} onChange={(e) => setField('whatsappCommunityUrl', e.target.value)} />
          </label>
        </div>
      </section>

      <section className="panel config-section">
        <div className="panel-head">
          <div>
            <h3>Frete via Correios (Melhor Envio)</h3>
            <p className="muted config-lead">
              Cota o frete real da região "{draft.deliveryOptions.find((d) => d.id === 'costa')?.region ?? 'costa'}" por CEP do comprador. Sem token, o valor fixo cadastrado em Entregas acima continua valendo.
              Crie uma conta grátis em <a href="https://melhorenvio.com.br" target="_blank" rel="noreferrer">melhorenvio.com.br</a> e gere um token em Gerenciar Contas → Tokens.
            </p>
          </div>
        </div>
        <div className="admin-form-grid">
          <label className="admin-field wide">Token de acesso (Melhor Envio)
            <input type="password" autoComplete="off" placeholder="cole aqui o token gerado no painel do Melhor Envio" value={draft.melhorEnvioToken} onChange={(e) => setField('melhorEnvioToken', e.target.value)} />
          </label>
          <label className="admin-field checkbox-field wide">
            <input type="checkbox" checked={draft.melhorEnvioSandbox} onChange={(e) => setDraft((d) => d && { ...d, melhorEnvioSandbox: e.target.checked })} />
            Ambiente de testes (sandbox) — desmarque quando for cobrar frete de verdade
          </label>
        </div>

        <p className="muted small" style={{ marginTop: 14 }}>
          Endereço e identidade de quem envia — só a cotação usa o CEP sozinho; gerar a etiqueta de verdade (botão "Gerar etiqueta" nos pedidos) exige tudo isso preenchido.
        </p>
        <div className="admin-form-grid">
          <label className="admin-field">Nome/razão social de quem envia
            <input placeholder="Itacaré TCG" value={draft.originName} onChange={(e) => setField('originName', e.target.value)} />
          </label>
          <label className="admin-field">CPF ou CNPJ de quem envia
            <input placeholder="somente números" value={draft.originDocument} onChange={(e) => setField('originDocument', e.target.value)} />
          </label>
          <label className="admin-field">Telefone de quem envia
            <input placeholder="(73) 99999-9999" value={draft.originPhone} onChange={(e) => setField('originPhone', e.target.value)} />
          </label>
          <label className="admin-field">E-mail de quem envia
            <input type="email" value={draft.originEmail} onChange={(e) => setField('originEmail', e.target.value)} />
          </label>
          <label className="admin-field">CEP de origem
            <input placeholder="45530-000" value={draft.originZip} onChange={(e) => setField('originZip', e.target.value)} onBlur={lookupOriginCep} />
            {cepLookup === 'loading' && <small className="muted">Buscando endereço...</small>}
            {cepLookup === 'success' && <small className="success">✓ Endereço encontrado e preenchido abaixo.</small>}
            {cepLookup === 'error' && <small className="error">CEP não encontrado — preencha o resto manualmente.</small>}
          </label>
          <label className="admin-field wide">Rua/avenida
            <input value={draft.originStreet} onChange={(e) => setField('originStreet', e.target.value)} />
          </label>
          <label className="admin-field">Número
            <input value={draft.originNumber} onChange={(e) => setField('originNumber', e.target.value)} />
          </label>
          <label className="admin-field">Complemento
            <input value={draft.originComplement} onChange={(e) => setField('originComplement', e.target.value)} />
          </label>
          <label className="admin-field">Bairro
            <input value={draft.originNeighborhood} onChange={(e) => setField('originNeighborhood', e.target.value)} />
          </label>
          <label className="admin-field">Cidade
            <input value={draft.originCity} onChange={(e) => setField('originCity', e.target.value)} />
          </label>
          <label className="admin-field">UF
            <input maxLength={2} placeholder="BA" value={draft.originState} onChange={(e) => setField('originState', e.target.value)} />
          </label>
        </div>
      </section>

      <div className="modal-actions">
        <button type="submit" className="btn btn-blue" disabled={busy || uploadingPartner !== null}>
          {busy ? 'Salvando…' : uploadingPartner !== null ? 'Aguarde o envio da logo…' : 'Salvar configurações'}
        </button>
      </div>
      <SaveSuccessModal
        open={savedOpen}
        onClose={() => setSavedOpen(false)}
        kicker="CONFIGURAÇÕES"
        title="Configurações salvas!"
        subtitle="As entregas, limites e contatos já estão valendo no site."
      />
    </form>
  );
}

const WITHDRAWAL_STATUS_LABEL: Record<WithdrawalRequest['status'], string> = { pendente: 'Pendente', pago: 'Pago', recusado: 'Recusado' };

function CopyPixBtn({ pixKey }: { pixKey: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(pixKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback silencioso
    }
  };
  return (
    <button type="button" className="table-btn" style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={onCopy} title="Copiar chave Pix">
      {copied ? '✓ Copiado' : 'Copiar'}
    </button>
  );
}

/** Saque é sempre manual: o vendedor pede, o admin manda o Pix por fora e só marca aqui como
 * pago (ou recusa, o que devolve o valor pro saldo disponível do vendedor). */
function WithdrawalsPanel() {
  const [list, setList] = useState<WithdrawalRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = () => { void api.adminWithdrawals().then(setList); };
  useEffect(load, []);

  const resolve = async (id: string, status: 'pago' | 'recusado') => {
    setBusyId(id);
    setError('');
    try {
      await api.resolveWithdrawal(id, { status });
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const pending = list.filter((w) => w.status === 'pendente');
  const resolved = list.filter((w) => w.status !== 'pendente').slice(0, 20);

  return (
    <div className="panel">
      <div className="panel-head"><h3>Pedidos de saque</h3></div>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Vendedor</th><th>Valor</th><th>Chave Pix</th><th>Pedido em</th><th>Ação</th></tr>
          </thead>
          <tbody>
            {pending.map((w) => (
              <tr key={w.id}>
                <td>{w.seller}</td>
                <td>{brl(w.amount)}</td>
                <td>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="pill role-user">{PIX_KEY_TYPE_LABEL[w.pixKeyType] ?? w.pixKeyType}</span>
                    <code style={{ fontSize: '0.85rem' }}>{w.pixKey}</code>
                    <CopyPixBtn pixKey={w.pixKey} />
                  </div>
                </td>
                <td>{dateBR(w.createdAt)}</td>
                <td className="row-actions">
                  <button className="table-btn ok" disabled={busyId === w.id} onClick={() => resolve(w.id, 'pago')}>Marcar como pago</button>
                  <button className="table-btn danger" disabled={busyId === w.id} onClick={() => resolve(w.id, 'recusado')}>Recusar</button>
                </td>
              </tr>
            ))}
            {pending.length === 0 && <tr><td colSpan={5} className="empty">Nenhum saque pendente.</td></tr>}
          </tbody>
        </table>
      </div>
      {resolved.length > 0 && (
        <>
          <h4 className="table-foot">Últimos resolvidos</h4>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Vendedor</th><th>Valor</th><th>Status</th><th>Resolvido em</th></tr></thead>
              <tbody>
                {resolved.map((w) => (
                  <tr key={w.id}>
                    <td>{w.seller}</td>
                    <td>{brl(w.amount)}</td>
                    <td><span className={`pill ${w.status === 'pago' ? 'ativo' : 'inativo'}`}>{WITHDRAWAL_STATUS_LABEL[w.status]}</span></td>
                    <td>{w.resolvedAt ? dateBR(w.resolvedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const COUPON_TYPE_LABEL: Record<CouponType, string> = { percentual: 'Percentual', fixo: 'Valor fixo', frete_gratis: 'Frete grátis' };
const EMPTY_COUPON: CouponInput = {
  code: '', type: 'percentual', value: 10, active: true, startsAt: null, endsAt: null,
  minOrderValue: 0, usageLimit: null, usageLimitPerUser: null, note: '',
};
const pad2 = (n: number) => String(n).padStart(2, '0');
const isoToDateInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
// Datas valem pelo dia inteiro no fuso de quem cria: início às 00:00, fim às 23:59:59.
const dateInputToIso = (value: string, endOfDay: boolean) => (value ? new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}`).toISOString() : null);
const couponValueLabel = (c: CouponInput) => (c.type === 'percentual' ? `${c.value}% off` : c.type === 'fixo' ? `${brl(c.value)} off` : 'Frete grátis');

function couponStatus(c: Coupon): { label: string; tone: 'ativo' | 'pendente' | 'inativo' } {
  const now = Date.now();
  if (!c.active) return { label: 'Pausado', tone: 'inativo' };
  if (c.endsAt && new Date(c.endsAt).getTime() < now) return { label: 'Expirado', tone: 'inativo' };
  if (c.usageLimit != null && c.uses >= c.usageLimit) return { label: 'Esgotado', tone: 'inativo' };
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return { label: 'Agendado', tone: 'pendente' };
  return { label: 'Ativo', tone: 'ativo' };
}

function CouponModal({ initial, onSaved, onClose }: { initial: Coupon | null; onSaved: () => void; onClose: () => void }) {
  const [form, setForm] = useState<CouponInput>(() => (initial ? {
    code: initial.code, type: initial.type, value: initial.value, active: initial.active, startsAt: initial.startsAt, endsAt: initial.endsAt,
    minOrderValue: initial.minOrderValue, usageLimit: initial.usageLimit, usageLimitPerUser: initial.usageLimitPerUser, note: initial.note,
  } : EMPTY_COUPON));
  const [startDate, setStartDate] = useState(isoToDateInput(initial?.startsAt ?? null));
  const [endDate, setEndDate] = useState(isoToDateInput(initial?.endsAt ?? null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<CouponInput>) => setForm((f) => ({ ...f, ...patch }));
  const optionalInt = (v: string) => (v.trim() === '' ? null : Math.max(1, Math.floor(Number(v))));
  const codeLocked = !!initial && initial.uses > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const data: CouponInput = {
      ...form,
      code: form.code.trim().toUpperCase(),
      value: form.type === 'frete_gratis' ? 0 : form.value,
      startsAt: dateInputToIso(startDate, false),
      endsAt: dateInputToIso(endDate, true),
    };
    try {
      if (initial) await api.updateCoupon(initial.id, data);
      else await api.createCoupon(data);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal labelledBy="coupon-modal-title" onClose={onClose} wide panelClassName="modal-tone-violet">
      <form className="admin-form" onSubmit={submit}>
        <ModalHero
          titleId="coupon-modal-title"
          tone="violet"
          title={initial ? `Editar cupom ${initial.code}` : 'Novo cupom'}
          subtitle="O desconto vale só para os produtos vendidos pela loja oficial — vendedores parceiros nunca recebem menos."
          icon={<TagIcon />}
        />
        <div className="coupon-type-pick" role="radiogroup" aria-label="Tipo de desconto">
          {(Object.keys(COUPON_TYPE_LABEL) as CouponType[]).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={form.type === t}
              className={form.type === t ? 'on' : ''}
              onClick={() => set({ type: t, value: t === 'percentual' ? (form.type === 'percentual' ? form.value : 10) : t === 'fixo' ? (form.type === 'fixo' ? form.value : 10) : 0 })}
            >
              <strong>{t === 'percentual' ? '%' : t === 'fixo' ? 'R$' : <TruckIcon />}</strong>
              <span>{COUPON_TYPE_LABEL[t]}</span>
            </button>
          ))}
        </div>
        <div className="admin-form-grid">
          <label className="admin-field">Código
            <input
              required
              minLength={3}
              maxLength={30}
              pattern="[A-Za-z0-9_\-]+"
              title="Use só letras, números, - ou _"
              placeholder="Ex.: VERAO10"
              className="coupon-code-input"
              value={form.code}
              disabled={codeLocked}
              onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/\s/g, '') })}
            />
            {codeLocked && <small className="muted">Já foi usado — o código não muda mais.</small>}
          </label>
          {form.type !== 'frete_gratis' ? (
            <label className="admin-field">{form.type === 'percentual' ? 'Desconto (%)' : 'Desconto (R$)'}
              <input
                required
                type="number"
                min={form.type === 'percentual' ? 1 : 0.01}
                max={form.type === 'percentual' ? 100 : undefined}
                step={form.type === 'percentual' ? 1 : 0.01}
                value={form.value}
                onChange={(e) => set({ value: Number(e.target.value) })}
              />
            </label>
          ) : (
            <div className="admin-field coupon-free-hint">
              <span>Desconto</span>
              <p className="muted small">Zera o frete dos itens da loja oficial no pedido.</p>
            </div>
          )}
          <label className="admin-field">Pedido mínimo (R$)
            <input type="number" min={0} step="0.01" placeholder="Sem mínimo" value={form.minOrderValue || ''} onChange={(e) => set({ minOrderValue: Number(e.target.value) || 0 })} />
          </label>
          <label className="admin-field">Limite total de usos
            <input type="number" min={1} step={1} placeholder="Ilimitado" value={form.usageLimit ?? ''} onChange={(e) => set({ usageLimit: optionalInt(e.target.value) })} />
          </label>
          <label className="admin-field">Válido a partir de
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label className="admin-field">Válido até
            <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} />
          </label>
          <label className="admin-field">Usos por cliente
            <input type="number" min={1} step={1} placeholder="Ilimitado" value={form.usageLimitPerUser ?? ''} onChange={(e) => set({ usageLimitPerUser: optionalInt(e.target.value) })} />
          </label>
          <label className="admin-field coupon-active-toggle">
            <span>Status</span>
            <span className="coupon-switch">
              <input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
              <span>{form.active ? 'Ativo — já pode ser usado' : 'Pausado'}</span>
            </span>
          </label>
          <label className="admin-field wide">Nota interna (opcional)
            <input maxLength={200} placeholder="Ex.: campanha de férias no Instagram" value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : initial ? 'Salvar alterações' : 'Criar cupom'}</button>
        </div>
      </form>
    </Modal>
  );
}

function CouponsPanel() {
  const [list, setList] = useState<Coupon[] | null>(null);
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Coupon | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = () => {
    api.adminCoupons().then(setList).catch((err: Error) => { setList([]); setError(err.message); });
  };
  useEffect(load, []);

  const toggle = async (c: Coupon) => {
    setBusyId(c.id);
    setError('');
    try {
      const { id: _id, uses: _u, totalDiscount: _t, createdAt: _c, ...input } = c;
      await api.updateCoupon(c.id, { ...input, active: !c.active });
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyId(deleting.id);
    setError('');
    try {
      await api.deleteCoupon(deleting.id);
      setDeleting(null);
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="panel coupons-panel">
      <div className="panel-head">
        <div>
          <h3>Cupons de desconto</h3>
          <p className="muted small coupons-sub">Valem só para os produtos da loja oficial. Usos de pedidos cancelados voltam pro cupom.</p>
        </div>
        <button type="button" className="btn btn-blue btn-sm" onClick={() => setEditing('new')}><PlusIcon /> Novo cupom</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      {list === null ? (
        <div className="coupon-grid" aria-busy="true">
          {[0, 1, 2].map((k) => <div key={k} className="coupon-card coupon-skeleton" />)}
        </div>
      ) : list.length === 0 ? (
        <div className="coupon-empty">
          <span className="coupon-empty-icon"><TagIcon /></span>
          <strong>Nenhum cupom criado ainda</strong>
          <p className="muted small">Crie um cupom de % off, valor fixo ou frete grátis e divulgue o código nas redes.</p>
          <button type="button" className="btn btn-blue btn-sm" onClick={() => setEditing('new')}><PlusIcon /> Criar primeiro cupom</button>
        </div>
      ) : (
        <div className="coupon-grid">
          {list.map((c) => {
            const status = couponStatus(c);
            return (
              <article key={c.id} className={`coupon-card ${status.tone === 'inativo' ? 'is-off' : ''}`}>
                <header className="coupon-card-head">
                  <code className="coupon-code">{c.code}</code>
                  <span className={`pill ${status.tone}`}>{status.label}</span>
                </header>
                <p className="coupon-value">{couponValueLabel(c)}</p>
                <dl className="coupon-meta">
                  <div><dt>Usos</dt><dd>{c.uses}{c.usageLimit != null ? ` / ${c.usageLimit}` : ''}</dd></div>
                  <div><dt>Descontado</dt><dd>{brl(c.totalDiscount)}</dd></div>
                  <div><dt>Mínimo</dt><dd>{c.minOrderValue > 0 ? brl(c.minOrderValue) : '—'}</dd></div>
                  <div><dt>Por cliente</dt><dd>{c.usageLimitPerUser ?? '∞'}</dd></div>
                  <div className="wide"><dt>Validade</dt><dd>{c.startsAt || c.endsAt ? `${c.startsAt ? dateBR(c.startsAt) : 'agora'} → ${c.endsAt ? dateBR(c.endsAt) : 'sem fim'}` : 'Sem prazo'}</dd></div>
                </dl>
                {c.note && <p className="coupon-note-text muted small">{c.note}</p>}
                <div className="coupon-actions">
                  <button type="button" className={`table-btn ${c.active ? '' : 'ok'}`} disabled={busyId === c.id} onClick={() => toggle(c)}>
                    {c.active ? 'Pausar' : 'Ativar'}
                  </button>
                  <button type="button" className="table-btn" disabled={busyId === c.id} onClick={() => setEditing(c)}>Editar</button>
                  <button type="button" className="table-btn danger" disabled={busyId === c.id} onClick={() => setDeleting(c)} aria-label={`Excluir cupom ${c.code}`}>
                    <TrashIcon />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <CouponModal
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      {deleting && (
        <Modal labelledBy="coupon-delete-title" onClose={() => setDeleting(null)}>
          <ModalHero titleId="coupon-delete-title" tone="gold" title={`Excluir ${deleting.code}?`} subtitle="O código para de funcionar na hora. Pedidos que já usaram o cupom continuam com o desconto registrado." icon={<TrashIcon />} />
          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={() => setDeleting(null)}>Cancelar</button>
            <button type="button" className="btn btn-danger" disabled={busyId === deleting.id} onClick={confirmDelete}>
              {busyId === deleting.id ? 'Excluindo…' : 'Excluir cupom'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const CATEGORY_LABEL_SHORT: Record<Category, string> = {
  single: 'Carta', deck: 'Deck', set: 'Set', booster: 'Booster', box: 'Box', acessorio: 'Acessório',
};

/** Extrato item a item de toda comissão já cobrada — o detalhe por trás dos números agregados
 * (taxa atual, saldo) que aparecem na tabela de vendedores e no painel do vendedor. */
function CommissionLedgerPanel() {
  const [list, setList] = useState<CommissionLedgerEntry[]>([]);

  useEffect(() => { void api.adminCommissionLedger().then(setList); }, []);

  if (list.length === 0) return null;

  return (
    <div className="panel">
      <div className="panel-head"><h3>Extrato de comissão</h3></div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Vendedor</th><th>Produto</th><th>Qtd</th><th>Valor bruto</th><th>Taxa</th><th>Comissão</th><th>Data</th></tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td>{e.seller}</td>
                <td>{e.productName} <small className="muted">({CATEGORY_LABEL_SHORT[e.category]})</small></td>
                <td>{e.qty}</td>
                <td>{brl(e.grossAmount)}</td>
                <td>{Number((e.ratePercent * 100).toFixed(2))}%</td>
                <td>{brl(e.commissionAmount)}</td>
                <td>{dateBR(e.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ImportSetModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (res: { totalCards: number; imported: number; skipped: number; setName: string }) => void;
}) {
  const [game, setGame] = useState('pokemon');
  const [sets, setSets] = useState<PokemonEditionSummary[]>([]);
  const [loadingSets, setLoadingSets] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedSet, setSelectedSet] = useState<PokemonEditionSummary | null>(null);
  const [defaultPrice, setDefaultPrice] = useState(1.0);
  const [condition, setCondition] = useState<Condition>('NM');
  const [status, setStatus] = useState<ProductStatus>('inativo');
  const [skipExisting, setSkipExisting] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingSets(true);
    setSelectedSet(null);
    setError('');
    api
      .searchSets(query, game)
      .then((res) => {
        if (active) {
          setSets(res.items);
          setLoadingSets(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Falha ao buscar coleções do jogo.');
          setLoadingSets(false);
        }
      });
    return () => {
      active = false;
    };
  }, [game, query]);

  const handleImport = async () => {
    if (!selectedSet) return;
    setImporting(true);
    setError('');
    try {
      const res = await api.adminImportSet({
        game,
        setRef: selectedSet.setRef || selectedSet.id,
        setName: selectedSet.name,
        defaultPrice,
        condition,
        status,
        skipExisting,
      });
      onImported(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar cartas do set.');
    } finally {
      setImporting(false);
    }
  };

  const gameOptions = [
    { id: 'pokemon', label: 'Pokémon TCG', icon: '⚡' },
    { id: 'onepiece', label: 'One Piece Card Game', icon: '🏴‍☠️' },
    { id: 'lorcana', label: 'Disney Lorcana', icon: '✨' },
    { id: 'dbsfusion', label: 'DBS Fusion World', icon: '🐉' },
    { id: 'gundam', label: 'Gundam', icon: '🤖' },
  ];

  return (
    <Modal labelledBy="import-set-modal-title" onClose={onClose} wide panelClassName="modal-tone-blue">
      <div className="admin-form">
        <ModalHero
          titleId="import-set-modal-title"
          tone="blue"
          title="Importar Set Completo"
          subtitle="Escolha o jogo e o set oficial para criar todas as cartas como rascunho (estoque 0 e preço de referência). Em seguida, ajuste o estoque e o preço direto na tabela!"
          icon={<PackagePlusIcon />}
        />

        {error && <div className="alert alert-danger">{error}</div>}

        <div className="admin-field wide">
          <label>1. Escolha o Jogo</label>
          <div className="game-tabs-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {gameOptions.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`chip${game === g.id ? ' on' : ''}`}
                onClick={() => setGame(g.id)}
              >
                <span>{g.icon}</span> {g.label}
              </button>
            ))}
          </div>
        </div>

        <div className="admin-field wide">
          <label>2. Buscar Coleção / Set</label>
          <input
            type="text"
            placeholder="Digite o nome ou código da coleção (ex: 151, Reinado Delta, The Dominance of God)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="set-picker-list-box" style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 8, marginBottom: 16 }}>
          {loadingSets && <p className="muted" style={{ padding: 12 }}>Carregando coleções oficiais...</p>}
          {!loadingSets && sets.length === 0 && <p className="muted" style={{ padding: 12 }}>Nenhuma coleção encontrada.</p>}
          {!loadingSets &&
            sets.map((s) => {
              const isSelected = selectedSet?.id === s.id;
              return (
                <div
                  key={s.id}
                  onClick={() => setSelectedSet(s)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    background: isSelected ? 'var(--blue-subtle, rgba(59,130,246,0.15))' : 'transparent',
                    border: isSelected ? '1px solid var(--blue, #3b82f6)' : '1px solid transparent',
                    marginBottom: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {s.logoUrl ? (
                      <img src={s.logoUrl} alt="" style={{ height: 28, maxWidth: 60, objectFit: 'contain' }} />
                    ) : (
                      <span style={{ fontSize: 18 }}>🗃️</span>
                    )}
                    <div>
                      <strong>{s.name}</strong>
                      {s.code && <span className="muted small" style={{ marginLeft: 8 }}>({s.code})</span>}
                    </div>
                  </div>
                  <span className="pill" style={{ fontSize: '0.8rem' }}>
                    {s.totalCards ? `${s.totalCards} cartas` : 'Coleção oficial'}
                  </span>
                </div>
              );
            })}
        </div>

        {selectedSet && (
          <div className="set-import-options" style={{ background: 'var(--card-bg, #1e293b)', padding: 14, borderRadius: 8, border: '1px solid var(--border)', marginBottom: 16 }}>
            <h4 style={{ margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>✓</span> Set selecionado: {selectedSet.name} {selectedSet.totalCards ? `(${selectedSet.totalCards} cartas)` : ''}
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <label className="admin-field">
                <span>Preço padrão de referência (R$)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={defaultPrice}
                  onChange={(e) => setDefaultPrice(parseFloat(e.target.value) || 0)}
                />
              </label>

              <label className="admin-field">
                <span>Condição padrão</span>
                <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_LABEL[c]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="admin-field">
                <span>Status inicial</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)}>
                  <option value="inativo">Inativo (Rascunho recomendado)</option>
                  <option value="ativo">Ativo (visível na loja)</option>
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, cursor: 'pointer', fontSize: '0.9rem' }}>
              <input
                type="checkbox"
                checked={skipExisting}
                onChange={(e) => setSkipExisting(e.target.checked)}
              />
              <span>Não duplicar cartas que eu já cadastrei desta coleção</span>
            </label>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={importing}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-blue"
            onClick={handleImport}
            disabled={!selectedSet || importing}
          >
            {importing ? 'Importando cartas oficiais…' : selectedSet ? `Importar todas as cartas de ${selectedSet.name}` : 'Selecione uma coleção'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function BulkAdjustPriceModal({
  count,
  onClose,
  onConfirm,
}: {
  count: number;
  onClose: () => void;
  onConfirm: (percent: number) => Promise<void>;
}) {
  const [percent, setPercent] = useState(10);
  const [isIncrease, setIsIncrease] = useState(true);
  const [busy, setBusy] = useState(false);

  const finalPercent = isIncrease ? Math.abs(percent) : -Math.abs(percent);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onConfirm(finalPercent);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal labelledBy="bulk-price-modal-title" onClose={onClose} panelClassName="modal-tone-blue">
      <form onSubmit={handleSubmit} className="admin-form">
        <ModalHero
          titleId="bulk-price-modal-title"
          tone="blue"
          title="Reajustar Preço em Massa"
          subtitle={`Aplicar alteração percentual nos ${count} produto(s) selecionado(s).`}
          icon={<TagIcon />}
        />

        <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
          <button
            type="button"
            className={`btn ${isIncrease ? 'btn-blue' : 'btn-outline'}`}
            style={{ flex: 1 }}
            onClick={() => setIsIncrease(true)}
          >
            + Aumentar Preço
          </button>
          <button
            type="button"
            className={`btn ${!isIncrease ? 'btn-danger' : 'btn-outline'}`}
            style={{ flex: 1 }}
            onClick={() => setIsIncrease(false)}
          >
            - Desconto / Reduzir
          </button>
        </div>

        <label className="admin-field wide">
          <span>Porcentagem (%)</span>
          <input
            type="number"
            min="0.1"
            max="1000"
            step="0.5"
            required
            value={percent}
            onChange={(e) => setPercent(parseFloat(e.target.value) || 0)}
          />
        </label>

        <div style={{ background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.25)', borderRadius: 6, padding: '10px 14px', fontSize: '0.9rem', marginBottom: 16 }}>
          <strong>Simulação:</strong> Uma carta de R$ 10,00 passará a custar{' '}
          <strong style={{ color: isIncrease ? 'var(--green, #22c55e)' : 'var(--amber, #f59e0b)' }}>
            R$ {(10 * (1 + finalPercent / 100)).toFixed(2).replace('.', ',')}
          </strong>{' '}
          ({finalPercent > 0 ? `+${finalPercent}%` : `${finalPercent}%`}).
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-blue" disabled={busy || percent <= 0}>
            {busy ? 'Aplicando reajuste…' : `Reajustar ${count} anúncio(s)`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AdminPanel() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('aba');
  const tab: Tab = ADMIN_TABS.includes(tabParam as Tab) ? (tabParam as Tab) : 'dashboard';
  const setTab = (next: Tab) => setSearchParams(next === 'dashboard' ? {} : { aba: next }, { replace: true });
  const [loaded, setLoaded] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [sellers, setSellers] = useState<AdminSeller[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState('');
  const [productFilter, setProductFilter] = useState<ProductFilter>('todos');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('todos');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('todos');
  const [storeFilter, setStoreFilter] = useState<StoreFilter>('todos');
  const [commissionDrafts, setCommissionDrafts] = useState<Record<string, string>>({});
  const [bulkCommissionConfirm, setBulkCommissionConfirm] = useState<{ customRate: number | null; label: string } | null>(null);
  const [applyingBulkCommission, setApplyingBulkCommission] = useState(false);
  const [bulkCommissionInput, setBulkCommissionInput] = useState('5');
  const [uploadingSellerLogoId, setUploadingSellerLogoId] = useState<string | null>(null);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [importingSet, setImportingSet] = useState(false);
  const [bulkPriceModalOpen, setBulkPriceModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [archiveWarning, setArchiveWarning] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState(false);

  // Editor em tela cheia para sets completos
  const [setFullPageEditorOpen, setSetFullPageEditorOpen] = useState(false);
  const [editingSetProduct, setEditingSetProduct] = useState<Product | null>(null);

  // Modais de confirmação e sucesso para aprovação/recusa de anúncios pendentes
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    product: Product;
    nextStatus: 'ativo' | 'inativo';
  } | null>(null);
  const [statusActionBusy, setStatusActionBusy] = useState(false);
  const [statusSuccessNotice, setStatusSuccessNotice] = useState<{
    title: string;
    message: string;
    status: 'ativo' | 'inativo';
  } | null>(null);
  const openDeleteConfirm = (p: Product) => {
    setDeleteTarget(p);
    setArchiveWarning(false);
  };
  const closeDeleteConfirm = () => {
    setDeleteTarget(null);
    setArchiveWarning(false);
  };
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [deleteSellerTarget, setDeleteSellerTarget] = useState<AdminSeller | null>(null);
  const [sellerHasOrders, setSellerHasOrders] = useState(false);
  const [deletingSeller, setDeletingSeller] = useState(false);
  const openDeleteSeller = (s: AdminSeller) => {
    setDeleteSellerTarget(s);
    setSellerHasOrders(false);
  };
  const closeDeleteSeller = () => {
    setDeleteSellerTarget(null);
    setSellerHasOrders(false);
  };
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUser | null>(null);
  const [userArchived, setUserArchived] = useState(false);
  const [deletingUser, setDeletingUser] = useState(false);
  const openDeleteUser = (u: AdminUser) => {
    setDeleteUserTarget(u);
    setUserArchived(false);
  };
  const closeDeleteUser = () => {
    setDeleteUserTarget(null);
    setUserArchived(false);
  };
  const [selling, setSelling] = useState(false);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const adminTopRef = useRef<HTMLElement>(null);
  const mountedTabRef = useRef(false);

  // Trocar de aba não deve jogar a página pro topo (o header grande fica longe demais) nem
  // deixar o scroll onde estava (a barra "Painel de Administração" ficaria escondida lá em
  // cima). O limite é essa barra: ela sobe até ficar no topo da tela, nunca mais que isso.
  // Pula a primeira renderização pra não rolar a página ao simplesmente abrir o painel.
  useEffect(() => {
    if (!mountedTabRef.current) {
      mountedTabRef.current = true;
      return;
    }
    adminTopRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, [tab]);

  useEffect(() => {
    if (!bellOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!bellRef.current?.contains(e.target as Node)) setBellOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBellOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [bellOpen]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reloadAll = async () => {
    // Carrega primeiro os stats leves pro Dashboard abrir imediatamente, sem travar esperando
    // todas as tabelas pesadas (produtos/pedidos/usuários).
    try {
      const s = await api.adminStats();
      setStats(s);
    } finally {
      setLoaded(true);
    }

    // Demais abas carregam de forma independente em segundo plano (uma falha/lentidão nunca trava as outras)
    void Promise.allSettled([
      api.adminSellers().then(setSellers),
      api.adminOrders().then(setOrders),
      api.adminUsers().then(setUsers),
      api.delivery().then(setDeliveryOptions),
      api.adminProducts().then(setProducts),
    ]);
  };

  useEffect(() => {
    reloadAll().catch((e: Error) => {
      setError(e.message);
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAnalytics = async (days = analyticsDays) => {
    setAnalyticsLoading(true);
    try {
      const data = await api.adminAnalyticsSummary(days);
      setAnalyticsData(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'analytics') {
      loadAnalytics(analyticsDays);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, analyticsDays]);

  useEffect(() => setQuery(''), [tab]);

  const run = async (action: () => Promise<void>) => {
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const confirmProductStatusChange = async () => {
    if (!statusConfirmTarget) return;
    setStatusActionBusy(true);
    setError('');
    try {
      const { product, nextStatus } = statusConfirmTarget;
      const updated = await api.setStatus(product.id, nextStatus);
      setProducts((prev) => prev.map((p) => (p.id === product.id ? updated : p)));
      setStatusConfirmTarget(null);

      const isApprove = nextStatus === 'ativo';
      setStatusSuccessNotice({
        title: isApprove ? 'Anúncio aprovado com sucesso!' : 'Anúncio recusado com sucesso!',
        message: isApprove
          ? `O anúncio "${product.name}" foi aprovado e agora está disponível para venda na loja.`
          : `O anúncio "${product.name}" foi recusado e movido para a lista de inativos.`,
        status: nextStatus,
      });
      setNotice(
        isApprove
          ? `"${product.name}" aprovado com sucesso.`
          : `"${product.name}" recusado e inativado.`
      );
    } catch (err) {
      setError((err as Error).message || 'Falha ao atualizar status do anúncio');
    } finally {
      setStatusActionBusy(false);
    }
  };

  const changeProductStatus = (id: string, status: ProductStatus, prod?: Product) => {
    const targetProduct = prod || products.find((p) => p.id === id);
    if (targetProduct && targetProduct.status === 'pendente') {
      setStatusConfirmTarget({
        product: targetProduct,
        nextStatus: status === 'ativo' ? 'ativo' : 'inativo',
      });
      return;
    }

    run(async () => {
      const updated = await api.setStatus(id, status);
      setProducts((prev) => prev.map((p) => (p.id === id ? updated : p)));
    });
  };

  const toggleSelectProduct = (id: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllProducts = () => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      const currentPageIds = productsPage.items.map((p) => p.id);
      const allSelected = currentPageIds.length > 0 && currentPageIds.every((id) => next.has(id));
      if (allSelected) {
        for (const id of currentPageIds) next.delete(id);
      } else {
        for (const id of currentPageIds) next.add(id);
      }
      return next;
    });
  };

  const quickUpdateProduct = async (id: string, data: { price?: number; stock?: number }) => {
    try {
      await api.adminUpdateProduct(id, data);
      setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...data } : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao atualizar produto');
    }
  };

  const handleBulkAction = async (action: 'activate' | 'pause' | 'delete' | 'adjust_price', percent?: number) => {
    if (selectedProductIds.size === 0) return;
    const ids = Array.from(selectedProductIds);
    setError('');
    setNotice('');
    try {
      const res = await api.adminBulkAction({ action, ids, percent });
      if (action === 'activate') {
        setProducts((prev) => prev.map((p) => (selectedProductIds.has(p.id) ? { ...p, status: 'ativo' } : p)));
        setNotice(`${res.modifiedCount} produto(s) ativado(s)!`);
      } else if (action === 'pause') {
        setProducts((prev) => prev.map((p) => (selectedProductIds.has(p.id) ? { ...p, status: 'inativo' } : p)));
        setNotice(`${res.modifiedCount} produto(s) pausado(s)!`);
      } else if (action === 'adjust_price') {
        const factor = 1 + (percent || 0) / 100;
        setProducts((prev) =>
          prev.map((p) =>
            selectedProductIds.has(p.id)
              ? { ...p, price: Math.max(0.01, Math.round(p.price * factor * 100) / 100) }
              : p,
          ),
        );
        setNotice(`Preço de ${res.modifiedCount} produto(s) reajustado em ${percent && percent > 0 ? `+${percent}%` : `${percent}%`}!`);
      } else if (action === 'delete') {
        setProducts((prev) => prev.filter((p) => !selectedProductIds.has(p.id)));
        setNotice(`${res.modifiedCount} produto(s) excluído(s)/arquivado(s)!`);
      }
      setSelectedProductIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao executar ação em lote');
    }
  };

  const performDeleteProduct = async (force = false) => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletingProduct(true);
    setError('');
    setNotice('');
    try {
      const res = await api.adminDeleteProduct(target.id, { force });
      if (res.archived && !force) {
        setArchiveWarning(true);
        await reloadAll();
        return;
      }
      setDeleteTarget(null);
      setArchiveWarning(false);
      setEditing((e) => (e !== 'new' && e?.id === target.id ? null : e));
      await reloadAll();
      setNotice(force ? `"${target.name}" excluído definitivamente.` : `"${target.name}" excluído.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingProduct(false);
    }
  };

  const changeOrderStatus = (id: string, status: OrderStatus) =>
    run(async () => {
      const updated = await api.setOrderStatus(id, status);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
      setStats(await api.adminStats());
    });

  const shipGroup = (orderId: string, sellerId: string) =>
    run(async () => {
      const updated = await api.adminGenerateLabel(orderId, sellerId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    });

  const refreshTracking = (orderId: string, sellerId: string) =>
    run(async () => {
      const updated = await api.adminRefreshTracking(orderId, sellerId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    });

  const markPosted = (orderId: string, sellerId: string) =>
    run(async () => {
      const updated = await api.adminMarkPosted(orderId, sellerId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    });

  const downloadLabel = (orderId: string, sellerId: string) =>
    run(async () => {
      const { labelUrl } = await api.adminLabelUrl(orderId, sellerId);
      window.open(labelUrl, '_blank');
    });

  const performDeleteOrder = async () => {
    if (!deleteOrderTarget) return;
    const target = deleteOrderTarget;
    setDeletingOrder(true);
    setError('');
    setNotice('');
    try {
      await api.adminDeleteOrder(target.id, { force: target.channel !== 'manual' });
      setDeleteOrderTarget(null);
      await reloadAll();
      setNotice('Pedido excluído.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingOrder(false);
    }
  };

  // Ligar o selo num vendedor desliga o de outro no servidor: recarrega a lista inteira.
  const toggleOfficial = (id: string, isOfficial: boolean) =>
    run(async () => {
      await api.setSellerOfficial(id, isOfficial);
      setSellers(await api.adminSellers());
    });

  const uploadSellerLogo = async (s: AdminSeller, file: File) => {
    setUploadingSellerLogoId(s.id);
    setError('');
    setNotice('');
    try {
      await api.adminUploadSellerLogo(s.id, file);
      setSellers(await api.adminSellers());
      setNotice(`Logo da loja "${s.name}" atualizada com sucesso!`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingSellerLogoId(null);
    }
  };

  const clearSellerLogo = async (s: AdminSeller) => {
    setUploadingSellerLogoId(s.id);
    setError('');
    setNotice('');
    try {
      await api.adminSetSellerLogo(s.id, '');
      setSellers(await api.adminSellers());
      setNotice(
        s.isOfficial
          ? `Logo da loja "${s.name}" restaurada para o padrão oficial.`
          : `Logo da loja "${s.name}" removida.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingSellerLogoId(null);
    }
  };

  const saveSellerCommission = (s: AdminSeller, customRate: number | null) =>
    run(async () => {
      await api.setSellerCommission(s.id, customRate);
      setCommissionDrafts((prev) => {
        const next = { ...prev };
        delete next[s.id];
        return next;
      });
      setSellers(await api.adminSellers());
      setNotice(
        customRate === null
          ? `Comissão de ${s.name} voltou para a tabela automática por volume.`
          : `Comissão de ${s.name} definida para ${Number((customRate * 100).toFixed(2))}%.`,
      );
    });

  const applyBulkCommission = (customRate: number | null) => {
    const label =
      customRate === null
        ? 'restaurar a tabela automática por volume em TODAS as lojas comuns'
        : `definir ${Number((customRate * 100).toFixed(2))}% de comissão em TODAS as lojas comuns (não-oficiais)`;
    setBulkCommissionConfirm({ customRate, label });
  };

  const confirmBulkCommission = async () => {
    if (!bulkCommissionConfirm) return;
    const { customRate } = bulkCommissionConfirm;
    setApplyingBulkCommission(true);
    try {
      await run(async () => {
        const res = await api.bulkSetSellerCommission(customRate);
        setCommissionDrafts({});
        setSellers(await api.adminSellers());
        setNotice(
          customRate === null
            ? `Tabela automática restaurada (${res.updatedCount} loja(s) atualizada(s)).`
            : `Promoção aplicada: ${Number((customRate * 100).toFixed(2))}% em ${res.updatedCount} loja(s) comum(ns).`,
        );
      });
      setBulkCommissionConfirm(null);
    } finally {
      setApplyingBulkCommission(false);
    }
  };

  const performDeleteSeller = async (force = false) => {
    if (!deleteSellerTarget) return;
    const target = deleteSellerTarget;
    setDeletingSeller(true);
    setError('');
    setNotice('');
    try {
      const res = await api.adminDeleteSeller(target.id, { force });
      if (res.hasOrders && !force) {
        setSellerHasOrders(true);
        return;
      }
      setDeleteSellerTarget(null);
      setSellerHasOrders(false);
      await reloadAll();
      setNotice(`Loja "${target.name}" excluída.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingSeller(false);
    }
  };

  const performDeleteUser = async (force = false) => {
    if (!deleteUserTarget) return;
    const target = deleteUserTarget;
    setDeletingUser(true);
    setError('');
    setNotice('');
    try {
      const res = await api.adminDeleteUser(target.id, { force });
      if (res.archived) {
        setUserArchived(true);
        await reloadAll();
        return;
      }
      setDeleteUserTarget(null);
      setUserArchived(false);
      if (openUser === target.id) setOpenUser(null);
      await reloadAll();
      setNotice(force ? `Conta de "${target.name}" excluída definitivamente.` : `Conta de "${target.name}" excluída.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingUser(false);
    }
  };

  const pendingProducts = products.filter((p) => p.status === 'pendente');
  const pendingOrders = orders.filter((o) => o.status === 'pendente');
  const pendingCount = pendingProducts.length + pendingOrders.length;

  const productCount = (f: ProductFilter) => (f === 'todos' ? products.length : products.filter((p) => p.status === f).length);
  const orderCount = (f: OrderFilter) => (f === 'todos' ? orders.length : orders.filter((o) => o.status === f).length);
  const officialSellerIds = new Set(sellers.filter((s) => s.isOfficial).map((s) => s.id));
  const orderSellerIds = (o: Order) =>
    [...new Set([...o.paymentGroups.map((g) => g.seller), ...o.items.map((i) => i.seller)].filter(Boolean))];
  const matchesStore = (o: Order, filter: StoreFilter) => {
    if (filter === 'todos') return true;
    const ids = orderSellerIds(o);
    if (filter === 'oficial') return ids.some((id) => officialSellerIds.has(id));
    if (filter === 'terceiros') return ids.some((id) => !officialSellerIds.has(id));
    return ids.includes(filter);
  };
  const orderCountBySeller = new Map<string, number>();
  for (const o of orders) {
    for (const sid of orderSellerIds(o)) orderCountBySeller.set(sid, (orderCountBySeller.get(sid) ?? 0) + 1);
  }
  const sellersSortedForFilter = [...sellers].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  // Busca inteligente e avançada para o admin (cobre múltiplos campos por aba)
  const productRows = products.filter((p) => {
    if (productFilter !== 'todos' && p.status !== productFilter) return false;
    if (!query.trim()) return true;
    return matches(
      query,
      p.name,
      p.seller,
      p.setName,
      p.category,
      p.rarity,
      p.type,
      p.condition,
      p.cardNumber,
      String(p.price)
    );
  });
  const orderRows = orders.filter((o) => {
    const b = buyerObj(o);
    if (orderFilter !== 'todos' && o.status !== orderFilter) return false;
    if (channelFilter !== 'todos' && o.channel !== channelFilter) return false;
    if (!matchesStore(o, storeFilter)) return false;
    if (!query.trim()) return true;
    const itemsNames = o.items.map((i) => i.name).join(' ');
    const trackingCodes = o.paymentGroups.map((g) => g.trackingCode || '').join(' ');
    const sellerNames = o.paymentGroups.map((g) => g.sellerName || '').join(' ');
    return matches(
      query,
      shortId(o.id),
      customerOf(o),
      b?.email ?? '',
      o.customerContact,
      o.deliveryRegion,
      itemsNames,
      trackingCodes,
      sellerNames,
      String(o.total)
    );
  });
  const sellerRows = sellers.filter((s) => matches(query, s.name, s.email, s.city));
  const userRows = users.filter((u) => matches(query, u.name, u.nickname || '', u.email, u.city || '', u.role));

  const productsPage = usePaged(productRows, `p|${query}|${productFilter}`);
  const ordersPage = usePaged(orderRows, `o|${query}|${orderFilter}|${channelFilter}|${storeFilter}`);
  const sellersPage = usePaged(sellerRows, `s|${query}`);
  const usersPage = usePaged(userRows, `u|${query}`);

  const nav: { id: Tab; label: string; icon: ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <GridIcon /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChartIcon /> },
    { id: 'produtos', label: 'Produtos', icon: <TagIcon />, badge: pendingProducts.length },
    { id: 'pedidos', label: 'Pedidos', icon: <PackageIcon />, badge: pendingOrders.length },
    { id: 'vendedores', label: 'Vendedores', icon: <ShopIcon /> },
    { id: 'usuarios', label: 'Usuários', icon: <UsersIcon /> },
    { id: 'leiloes', label: 'Leilões', icon: <span>🔨</span> },
    { id: 'cupons', label: 'Cupons', icon: <TicketIcon /> },
    { id: 'config', label: 'Configurações', icon: <GearIcon /> },
  ];

  const searchPlaceholder: Record<Tab, string> = {
    dashboard: '',
    analytics: '',
    produtos: 'Buscar por nome, edição, raridade, vendedor...',
    pedidos: 'Buscar código, cliente, item ou rastreio...',
    vendedores: 'Buscar vendedor, e-mail ou cidade...',
    usuarios: 'Buscar nome, e-mail, apelido ou cidade...',
    leiloes: '',
    cupons: '',
    config: '',
  };

  const search = tab !== 'dashboard' && tab !== 'analytics' && tab !== 'config' && tab !== 'leiloes' && tab !== 'cupons' && (
    <form className="admin-search-form" onSubmit={(e) => e.preventDefault()} role="search">
      <div className="admin-search-box">
        <input
          type="search"
          aria-label={searchPlaceholder[tab]}
          placeholder={searchPlaceholder[tab]}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="admin-search-clear"
            onClick={() => setQuery('')}
            aria-label="Limpar busca"
          >
            ×
          </button>
        )}
        <button type="submit" className="admin-search-btn" aria-label="Buscar">
          <SearchIcon />
        </button>
      </div>
    </form>
  );

  const firstName = (user?.name ?? '').split(' ')[0];

  return (
    <div className="admin-page">
      <header className="admin-hero">
        <span className="admin-kicker">Administração</span>
        <h1 className="admin-title">Central de Comando</h1>
        <p className="admin-lede">Olá, {firstName}. Anúncios, vendas e clientes do Itacaré TCG num só lugar.</p>
      </header>

      <div className="admin">
        <header className="admin-top" ref={adminTopRef}>
          <img src="/logo.webp" alt="Itacaré TCG" />
          <strong className="admin-top-title">Painel de Administração</strong>
          <div className="admin-top-right">
          <div className="bell-wrap" ref={bellRef}>
            <button
              type="button"
              className={`bell${pendingCount > 0 ? ' ringing' : ''}`}
              aria-label={`${pendingCount} itens aguardando sua ação`}
              aria-expanded={bellOpen}
              onClick={() => setBellOpen((o) => !o)}
            >
              <BellIcon />
              {pendingCount > 0 && <span className="bell-count">{pendingCount}</span>}
            </button>
            {bellOpen && (
              <div className="bell-pop">
                <p className="bell-pop-title">Aguardando sua ação</p>
                {pendingCount === 0 && <p className="muted">Nada pendente. Tudo em dia.</p>}
                {pendingProducts.length > 0 && (
                  <button type="button" className="bell-item" onClick={() => { setTab('produtos'); setProductFilter('pendente'); setBellOpen(false); }}>
                    <span>Anúncios para aprovar</span><strong>{pendingProducts.length}</strong>
                  </button>
                )}
                {pendingOrders.length > 0 && (
                  <button type="button" className="bell-item" onClick={() => { setTab('pedidos'); setOrderFilter('pendente'); setBellOpen(false); }}>
                    <span>Pedidos pendentes</span><strong>{pendingOrders.length}</strong>
                  </button>
                )}
              </div>
            )}
          </div>
          <span className="admin-user">
            <Avatar name={user?.name ?? '?'} src={user?.avatarUrl} size="sm" />
            <span className="admin-user-name">{user?.name}</span>
          </span>
          </div>
        </header>

        <div className="admin-body">
          <aside className="admin-side">
            {nav.map((n) => (
              <button key={n.id} type="button" className={tab === n.id ? 'on' : ''} onClick={() => setTab(n.id)} title={n.label} aria-label={n.label}>
                {n.icon}
                {!!n.badge && <em>{n.badge}</em>}
              </button>
            ))}
          </aside>

          <div className="admin-content">
            {error && <p className="error admin-error">{error}</p>}
            <SaveSuccessModal
              open={Boolean(notice)}
              onClose={() => setNotice('')}
              kicker="AÇÃO CONCLUÍDA"
              title="Salvo com sucesso!"
              subtitle={notice}
            />
            {!loaded && <p className="empty">Carregando…</p>}

            {loaded && tab === 'dashboard' && stats && (
              <>
                <div className="stats">
                  <Stat label="Faturamento" display={brl(stats.totals.revenue)} dot="#1f6aa5" hint="últimos 6 meses">
                    <Chart kind="line" values={stats.salesSeries} labels={stats.months} />
                  </Stat>
                  <Stat label="Pedidos" display={stats.totals.orders.toLocaleString('pt-BR')} dot="#3aa66a" hint="online + manual">
                    <Chart kind="bars" values={stats.ordersSeries} labels={stats.months} />
                  </Stat>
                  <Stat label="Usuários" display={stats.totals.users.toLocaleString('pt-BR')} dot="#e0a95f" hint="novos por mês">
                    <Chart kind="bars" values={stats.usersSeries} labels={stats.months} />
                  </Stat>
                  <Stat label="Aguardando aprovação" display={stats.totals.pendingProducts.toLocaleString('pt-BR')} dot="#ff7a2f" hint="anúncios">
                    <p className="stat-note">Aprove ou recuse abaixo.</p>
                  </Stat>
                </div>

                <div className="panel">
                  <div className="panel-head">
                    <h3>Aprovações pendentes</h3>
                    {pendingProducts.length > 6 && (
                      <button type="button" className="table-btn" onClick={() => { setTab('produtos'); setProductFilter('pendente'); }}>
                        Ver todas ({pendingProducts.length})
                      </button>
                    )}
                  </div>
                  <ProductTable
                    rows={pendingProducts.slice(0, 6)}
                    empty="Nada pendente. Tudo em dia."
                    onStatus={changeProductStatus}
                    onEdit={(p) => {
                      if (p.category === 'set') {
                        setEditingSetProduct(p);
                        setSetFullPageEditorOpen(true);
                      } else {
                        setEditing(p);
                      }
                    }}
                  />
                </div>

                <div className="panel admin-panel-gap">
                  <div className="panel-head">
                    <h3>Pedidos recentes</h3>
                    <button type="button" className="table-btn" onClick={() => setTab('pedidos')}>Ver todos</button>
                  </div>
                  <OrderTable rows={orders.slice(0, 5)} openId={openOrder} onToggle={(id) => setOpenOrder(openOrder === id ? null : id)} onStatus={changeOrderStatus} deliveryOptions={deliveryOptions} onShip={shipGroup} onRefreshTracking={refreshTracking} onMarkPosted={markPosted} onDownloadLabel={downloadLabel} />
                </div>
              </>
            )}

            {loaded && tab === 'analytics' && (
              <>
                <div className="panel" style={{ marginBottom: 16 }}>
                  <div className="panel-head" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <BarChartIcon /> Analytics e Métricas da Plataforma
                      </h3>
                      <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                        Acompanhe acessos anônimos, visitantes únicos e faturamento por TCG em tempo real.
                      </p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {[
                        { label: '7 dias', value: 7 },
                        { label: '30 dias', value: 30 },
                        { label: '90 dias', value: 90 },
                      ].map((r) => (
                        <button
                          key={r.value}
                          type="button"
                          className={`table-btn${analyticsDays === r.value ? ' ok' : ''}`}
                          style={{ fontWeight: analyticsDays === r.value ? 600 : 400, padding: '6px 12px' }}
                          onClick={() => setAnalyticsDays(r.value)}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {analyticsLoading && !analyticsData && (
                  <p className="empty">Carregando métricas de analytics…</p>
                )}

                {analyticsData && (
                  <>
                    <div className="stats">
                      <Stat
                        label="Páginas vistas"
                        display={analyticsData.totals.views.toLocaleString('pt-BR')}
                        dot="#1f6aa5"
                        hint={`últimos ${analyticsDays} dias`}
                      >
                        <p className="stat-note">Tráfego total registrado</p>
                      </Stat>
                      <Stat
                        label="Visitantes únicos"
                        display={analyticsData.totals.uniqueVisitors.toLocaleString('pt-BR')}
                        dot="#3aa66a"
                        hint="dispositivos únicos"
                      >
                        <p className="stat-note">Anônimo · sem cookies</p>
                      </Stat>
                      <Stat
                        label="Usuários ativos"
                        display={analyticsData.platform.activeUsers.toLocaleString('pt-BR')}
                        dot="#e0a95f"
                        hint="no período"
                      >
                        <p className="stat-note">
                          de {analyticsData.platform.totalUsers} total · {analyticsData.platform.newUsers} novo(s)
                        </p>
                      </Stat>
                      <Stat
                        label="Receita confirmada"
                        display={brl(analyticsData.platform.revenue.total)}
                        dot="#ff7a2f"
                        hint={`${analyticsData.platform.revenue.orders} pedido(s)`}
                      >
                        <p className="stat-note">
                          Ticket médio: {brl(analyticsData.platform.revenue.avgTicket)}
                        </p>
                      </Stat>
                    </div>

                    <div className="panel" style={{ marginBottom: 16 }}>
                      <div className="panel-head">
                        <h3>Visitas e Visualizações Diárias</h3>
                        <span className="muted" style={{ fontSize: '0.8rem' }}>Últimos {analyticsDays} dias</span>
                      </div>
                      <AnalyticsChart series={analyticsData.series} />
                    </div>

                    <div className="analytics-grid">
                      <div className="panel">
                        <div className="panel-head">
                          <h3>Páginas Mais Acessadas</h3>
                          <span className="muted" style={{ fontSize: '0.8rem' }}>Últimos {analyticsDays} dias</span>
                        </div>
                        {analyticsData.topPages.length === 0 ? (
                          <p className="empty">Sem dados suficientes de navegação ainda.</p>
                        ) : (
                          <ul className="analytics-list">
                            {analyticsData.topPages.map((p) => {
                              const maxV = Math.max(1, ...analyticsData.topPages.map((x) => x.views));
                              const pct = Math.max(4, Math.round((p.views / maxV) * 100));
                              return (
                                <li key={p.path} className="analytics-bar-item">
                                  <span className="analytics-bar-path" title={p.path}>{p.path}</span>
                                  <div className="analytics-bar-track">
                                    <div className="analytics-bar-fill" style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="analytics-bar-val">{p.views.toLocaleString('pt-BR')}</span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>

                      <div className="panel">
                        <div className="panel-head">
                          <h3>Vendas por Card Game (TCG)</h3>
                          <span className="muted" style={{ fontSize: '0.8rem' }}>Últimos {analyticsDays} dias</span>
                        </div>
                        {analyticsData.platform.revenue.byGame.length === 0 ? (
                          <p className="empty">Nenhuma venda de card game no período.</p>
                        ) : (
                          <ul className="analytics-list">
                            {analyticsData.platform.revenue.byGame.map((g) => {
                              const maxR = Math.max(1, ...analyticsData.platform.revenue.byGame.map((x) => x.revenue));
                              const pct = Math.max(4, Math.round((g.revenue / maxR) * 100));
                              const meta = TOP_GAMES.find((x) => x.id === g.game);
                              const label = meta ? `${meta.icon} ${meta.label}` : g.game;
                              return (
                                <li key={g.game} className="analytics-bar-item">
                                  <span className="analytics-bar-path">
                                    <strong>{label}</strong>
                                    <small className="muted" style={{ marginLeft: 6 }}>({g.count} itens)</small>
                                  </span>
                                  <div className="analytics-bar-track">
                                    <div className="analytics-bar-fill fill-game" style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="analytics-bar-val">{brl(g.revenue)}</span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {loaded && tab === 'produtos' && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Produtos</h3>
                  <div className="panel-tools">
                    {search}
                    <button
                      type="button"
                      className="btn btn-gold admin-add"
                      onClick={() => {
                        setEditingSetProduct(null);
                        setSetFullPageEditorOpen(true);
                      }}
                      title="Cadastrar um set completo oficial como produto único para venda"
                    >
                      <TagIcon /> + Vender set completo
                    </button>
                    <button type="button" className="btn btn-blue admin-add" onClick={() => setEditing('new')}>
                      <PlusIcon /> Novo produto
                    </button>
                  </div>
                </div>
                <Chips options={PRODUCT_FILTERS.map((f) => ({ ...f, count: productCount(f.id) }))} value={productFilter} onChange={setProductFilter} />
                <ProductTable
                  rows={productsPage.items}
                  empty="Nenhum produto encontrado."
                  onStatus={changeProductStatus}
                  onEdit={(p) => {
                    if (p.category === 'set') {
                      setEditingSetProduct(p);
                      setSetFullPageEditorOpen(true);
                    } else {
                      setEditing(p);
                    }
                  }}
                  onDelete={openDeleteConfirm}
                  selectedIds={selectedProductIds}
                  onToggleSelect={toggleSelectProduct}
                  onToggleSelectAll={toggleSelectAllProducts}
                  onQuickUpdate={quickUpdateProduct}
                />
                <Pager page={productsPage.page} pageCount={productsPage.pageCount} onChange={productsPage.setPage} total={productRows.length} />
                <p className="table-foot">Mostrando {productsPage.items.length} de {productRows.length} · {products.length} no total</p>

                {selectedProductIds.size > 0 && (
                  <div className="admin-bulk-floating-bar">
                    <div className="bulk-bar-info">
                      <strong>{selectedProductIds.size}</strong> produto(s) selecionado(s)
                      {selectedProductIds.size < productRows.length && (
                        <button
                          type="button"
                          className="table-btn"
                          style={{ marginLeft: 8, fontSize: '0.78rem' }}
                          onClick={() => setSelectedProductIds(new Set(productRows.map((p) => p.id)))}
                          title="Selecionar todos os produtos que correspondem ao filtro atual"
                        >
                          Selecionar todos ({productRows.length})
                        </button>
                      )}
                    </div>
                    <div className="bulk-bar-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => handleBulkAction('activate')}
                        title="Ativar anúncios selecionados"
                      >
                        ✓ Ativar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => handleBulkAction('pause')}
                        title="Pausar anúncios selecionados"
                      >
                        ⏸ Pausar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-blue"
                        onClick={() => setBulkPriceModalOpen(true)}
                        title="Alterar preço em porcentagem"
                      >
                        % Reajustar Preço
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => {
                          if (confirm(`Tem certeza que deseja excluir ${selectedProductIds.size} produto(s) selecionado(s)? Se houver pedidos associados, ficarão inativos.`)) {
                            handleBulkAction('delete');
                          }
                        }}
                        title="Excluir anúncios selecionados"
                      >
                        <TrashIcon /> Excluir
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => setSelectedProductIds(new Set())}
                      >
                        Desmarcar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {loaded && tab === 'pedidos' && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Pedidos</h3>
                  <div className="panel-tools">
                    {search}
                    <button type="button" className="btn btn-gold admin-add" onClick={() => setSelling(true)} disabled={products.length === 0}>
                      <PlusIcon /> Nova venda manual
                    </button>
                  </div>
                </div>
                <div className="chip-row">
                  {[
                    { id: 'todos' as ChannelFilter, label: 'Todos os canais', count: orders.length },
                    { id: 'online' as ChannelFilter, label: 'Online', count: orders.filter((o) => o.channel === 'online').length },
                    { id: 'manual' as ChannelFilter, label: 'Manual', count: orders.filter((o) => o.channel === 'manual').length },
                  ].map((o) => (
                    <button key={o.id} type="button" className={`chip${channelFilter === o.id ? ' on' : ''}`} onClick={() => setChannelFilter(o.id)}>
                      {o.label}
                      <span className="chip-count">{o.count}</span>
                    </button>
                  ))}
                  {/* Cancelado é status do pedido (não canal), mas fica aqui do lado do Manual pra
                      não abrir uma segunda linha de chips só por causa dele. */}
                  <button
                    type="button"
                    className={`chip chip-clear${orderFilter === 'cancelado' ? ' on' : ''}`}
                    onClick={() => setOrderFilter(orderFilter === 'cancelado' ? 'todos' : 'cancelado')}
                  >
                    Cancelado
                    <span className="chip-count">{orderCount('cancelado')}</span>
                  </button>
                </div>
                <Chips
                  options={[
                    { id: 'todos' as OrderFilter, label: 'Todos', count: orderCount('todos') },
                    ...ORDER_STATUSES.filter((s) => s !== 'cancelado').map((s) => ({ id: s as OrderFilter, label: ORDER_STATUS_LABEL[s], count: orderCount(s) })),
                  ]}
                  value={orderFilter}
                  onChange={setOrderFilter}
                />
                <div className="chip-row" aria-label="Filtrar pedidos por loja">
                  {[
                    { id: 'todos', label: 'Todas as lojas', count: orders.length },
                    { id: 'oficial', label: 'Loja Oficial', count: orders.filter((o) => matchesStore(o, 'oficial')).length },
                    { id: 'terceiros', label: 'Vendedores terceiros', count: orders.filter((o) => matchesStore(o, 'terceiros')).length },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`chip${storeFilter === opt.id ? ' on' : ''}`}
                      onClick={() => setStoreFilter(opt.id)}
                    >
                      {opt.label}
                      <span className="chip-count">{opt.count}</span>
                    </button>
                  ))}
                  <select
                    className={`chip admin-store-select${storeFilter !== 'todos' && storeFilter !== 'oficial' && storeFilter !== 'terceiros' ? ' on' : ''}`}
                    aria-label="Filtrar por loja específica"
                    value={storeFilter !== 'todos' && storeFilter !== 'oficial' && storeFilter !== 'terceiros' ? storeFilter : ''}
                    onChange={(e) => setStoreFilter(e.target.value || 'todos')}
                  >
                    <option value="">Filtrar loja específica…</option>
                    {sellersSortedForFilter.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.isOfficial ? `⭐ ${s.name}` : s.name} ({orderCountBySeller.get(s.id) ?? 0})
                      </option>
                    ))}
                  </select>
                </div>
                <OrderTable rows={ordersPage.items} openId={openOrder} onToggle={(id) => setOpenOrder(openOrder === id ? null : id)} onStatus={changeOrderStatus} onDelete={setDeleteOrderTarget} deliveryOptions={deliveryOptions} onShip={shipGroup} onRefreshTracking={refreshTracking} onMarkPosted={markPosted} onDownloadLabel={downloadLabel} />
                <Pager page={ordersPage.page} pageCount={ordersPage.pageCount} onChange={ordersPage.setPage} total={orderRows.length} />
                <p className="table-foot">Mostrando {ordersPage.items.length} de {orderRows.length} · {orders.length} no total</p>
              </div>
            )}

            {loaded && tab === 'vendedores' && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Vendedores</h3>
                  {search}
                </div>
                <div className="admin-commission-promo">
                  <span className="muted small">
                    <strong>Promoção / ajuste global:</strong> defina uma taxa fixa para todas as lojas comuns ou restaure a tabela progressiva (10%→5%).
                  </span>
                  <div className="admin-commission-promo-controls">
                    <label className="admin-commission-promo-field">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={bulkCommissionInput}
                        onChange={(e) => setBulkCommissionInput(e.target.value)}
                        aria-label="Porcentagem global de comissão"
                      />
                      <span>%</span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-blue btn-sm"
                      onClick={() => {
                        const pct = Number(bulkCommissionInput.replace(',', '.'));
                        if (!Number.isFinite(pct) || pct < 0 || pct > 100) return setError('Informe uma porcentagem entre 0% e 100%.');
                        applyBulkCommission(pct / 100);
                      }}
                    >
                      Aplicar em todas
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => applyBulkCommission(0)}
                      title="Zerar comissão de todas as lojas comuns"
                    >
                      Zerar todas (0%)
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => applyBulkCommission(null)}
                    >
                      Voltar p/ automático
                    </button>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Nome</th><th>E-mail</th><th>Cidade</th><th>Anúncios</th><th>Comissão (lacrado/deck)</th><th>Desde</th><th>Loja oficial</th><th /></tr>
                    </thead>
                    <tbody>
                      {sellersPage.items.map((s) => {
                        const currentPctStr = String(Number((s.commissionRatePercent * 100).toFixed(2)));
                        const draftStr = commissionDrafts[s.id] ?? currentPctStr;
                        const parsedPct = Number(draftStr.replace(',', '.'));
                        const validPct = draftStr.trim() !== '' && Number.isFinite(parsedPct) && parsedPct >= 0 && parsedPct <= 100;
                        const isDirty = draftStr !== currentPctStr;
                        return (
                          <tr key={s.id}>
                            <td className="user-cell">
                              <Avatar name={s.name} src={s.logoUrl} size="sm" />
                              <div>
                                <div>{s.name}</div>
                                <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                                  <label className="table-btn" style={{ padding: '2px 8px', fontSize: '0.75rem' }}>
                                    {uploadingSellerLogoId === s.id ? 'Enviando…' : 'Trocar logo'}
                                    <input
                                      type="file"
                                      accept="image/*"
                                      hidden
                                      disabled={uploadingSellerLogoId === s.id}
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) void uploadSellerLogo(s, file);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                  {s.hasCustomLogo && (
                                    <button
                                      type="button"
                                      className="table-btn"
                                      style={{ padding: '2px 8px', fontSize: '0.75rem' }}
                                      disabled={uploadingSellerLogoId === s.id}
                                      onClick={() => void clearSellerLogo(s)}
                                    >
                                      {s.isOfficial ? 'Padrão' : 'Remover'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>{s.email}</td>
                            <td>{s.city}</td>
                            <td>
                              {s.products}
                              {s.totalProducts != null && s.totalProducts !== s.products && (
                                <small className="muted"> ({s.totalProducts} total)</small>
                              )}
                            </td>
                            <td>
                              {s.isOfficial ? (
                                '—'
                              ) : (
                                <div className="admin-seller-commission-cell">
                                  <div className="admin-seller-commission-edit">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      step="0.5"
                                      value={draftStr}
                                      aria-label={`Porcentagem de comissão para ${s.name}`}
                                      onChange={(e) => setCommissionDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))}
                                    />
                                    <span>%</span>
                                    <button
                                      type="button"
                                      className="table-btn ok"
                                      disabled={!validPct || !isDirty}
                                      onClick={() => saveSellerCommission(s, parsedPct / 100)}
                                    >
                                      Salvar
                                    </button>
                                    {s.isCustomCommission && (
                                      <button
                                        type="button"
                                        className="table-btn"
                                        title="Voltar para a tabela automática por volume"
                                        onClick={() => saveSellerCommission(s, null)}
                                      >
                                        Auto
                                      </button>
                                    )}
                                  </div>
                                  <span className={`pill ${s.isCustomCommission ? 'pendente' : 'ativo'}`}>
                                    {s.isCustomCommission ? (s.commissionRatePercent === 0 ? 'Parceiro 0%' : 'Personalizada') : 'Automática'}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td>{dateBR(s.createdAt)}</td>
                            <td>
                              <input type="checkbox" checked={s.isOfficial} aria-label={`Loja oficial: ${s.name}`} onChange={(e) => toggleOfficial(s.id, e.target.checked)} />
                            </td>
                            <td>
                              <button type="button" className="icon-btn" onClick={() => openDeleteSeller(s)} aria-label={`Excluir loja ${s.name}`} title="Excluir loja">
                                <TrashIcon />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {sellersPage.items.length === 0 && <tr><td colSpan={8} className="empty">Nenhum vendedor encontrado.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <Pager page={sellersPage.page} pageCount={sellersPage.pageCount} onChange={sellersPage.setPage} total={sellerRows.length} />
                <p className="table-foot">Mostrando {sellersPage.items.length} de {sellerRows.length} · {sellers.length} no total</p>
              </div>
            )}

            {loaded && tab === 'vendedores' && <WithdrawalsPanel />}
            {loaded && tab === 'vendedores' && <CommissionLedgerPanel />}

            {tab === 'cupons' && <CouponsPanel />}
            {tab === 'config' && (() => {
              const officialSeller = sellers.find((s) => s.isOfficial) ?? null;
              return (
                <ConfigPanel
                  onError={setError}
                  officialSeller={officialSeller}
                  uploadingLogo={Boolean(officialSeller && uploadingSellerLogoId === officialSeller.id)}
                  onUploadOfficialLogo={(file) => {
                    if (officialSeller) void uploadSellerLogo(officialSeller, file);
                  }}
                  onResetOfficialLogo={() => {
                    if (officialSeller) void clearSellerLogo(officialSeller);
                  }}
                />
              );
            })()}

            {loaded && tab === 'usuarios' && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Usuários</h3>
                  {search}
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Nome</th><th>E-mail</th><th>Cidade</th><th>Pedidos</th><th>Cadastro</th><th>Papel</th><th /></tr>
                    </thead>
                    <tbody>
                      {usersPage.items.map((u) => (
                        <tr key={u.id} className="clickable-row" onClick={() => setOpenUser(u.id)}>
                          <td className="user-cell"><Avatar name={u.name} src={u.avatarUrl} size="sm" /><span>{u.name}{u.nickname && <small className="muted"> ({u.nickname})</small>}</span></td>
                          <td>{u.email}</td>
                          <td>{u.city || '—'}</td>
                          <td>{u.orders}</td>
                          <td>{dateBR(u.createdAt)}</td>
                          <td><span className={`pill role-${u.role}`}>{u.role === 'admin' ? 'admin' : 'cliente'}</span></td>
                          <td onClick={(e) => e.stopPropagation()}>
                            {u.id !== user?.id && (
                              <button type="button" className="icon-btn" onClick={() => openDeleteUser(u)} aria-label={`Excluir usuário ${u.name}`} title="Excluir usuário">
                                <TrashIcon />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {usersPage.items.length === 0 && <tr><td colSpan={7} className="empty">Nenhum usuário encontrado.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <Pager page={usersPage.page} pageCount={usersPage.pageCount} onChange={usersPage.setPage} total={userRows.length} />
                <p className="table-foot">Mostrando {usersPage.items.length} de {userRows.length} · {users.length} no total</p>
              </div>
            )}

            {tab === 'leiloes' && (
              <AdminAuctionsSection />
            )}
          </div>
        </div>
      </div>

      {editing && (
        <ProductModal
          product={editing === 'new' ? null : editing}
          sellers={sellers}
          onClose={() => setEditing(null)}
          onDelete={openDeleteConfirm}
          onSaved={async (saved) => {
            setEditing(null);
            await reloadAll();
            setNotice(`"${saved.name}" salvo.`);
          }}
        />
      )}
      {importingSet && (
        <ImportSetModal
          onClose={() => setImportingSet(false)}
          onImported={async (res) => {
            setImportingSet(false);
            await reloadAll();
            setProductFilter('inativo');
            setQuery(res.setName);
            setNotice(`${res.imported} carta(s) de "${res.setName}" importada(s) como rascunho com sucesso! ${res.skipped > 0 ? `(${res.skipped} já existiam). ` : ''}Ajuste estoque e preço na tabela abaixo.`);
          }}
        />
      )}
      {bulkPriceModalOpen && (
        <BulkAdjustPriceModal
          count={selectedProductIds.size}
          onClose={() => setBulkPriceModalOpen(false)}
          onConfirm={async (pct) => {
            await handleBulkAction('adjust_price', pct);
          }}
        />
      )}
      {deleteTarget && !archiveWarning && (
        <Modal labelledBy="confirm-delete-product-title" onClose={closeDeleteConfirm} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-delete-product-title"
              tone="violet"
              title="Excluir anúncio?"
              subtitle={`"${deleteTarget.name}" vai ser removido. Se já tiver pedidos, fica só arquivado.`}
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeDeleteConfirm}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={deletingProduct} onClick={() => performDeleteProduct(false)}>
                {deletingProduct ? 'Excluindo…' : 'Excluir'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {deleteTarget && archiveWarning && (
        <Modal labelledBy="confirm-force-delete-product-title" onClose={closeDeleteConfirm} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-force-delete-product-title"
              tone="violet"
              title="Esse anúncio já tem pedido"
              subtitle={`"${deleteTarget.name}" ficou inativo (arquivado) porque já tem pedido associado. Quer forçar a exclusão definitiva mesmo assim? Os pedidos já feitos continuam intactos, só o vínculo com este produto some.`}
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeDeleteConfirm}>Manter arquivado</button>
              <button type="button" className="btn btn-danger" disabled={deletingProduct} onClick={() => performDeleteProduct(true)}>
                {deletingProduct ? 'Excluindo…' : 'Forçar exclusão'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {bulkCommissionConfirm && (
        <Modal
          labelledBy="confirm-bulk-commission-title"
          onClose={() => !applyingBulkCommission && setBulkCommissionConfirm(null)}
          panelClassName="modal-tone-blue"
        >
          <div className="admin-form">
            <ModalHero
              titleId="confirm-bulk-commission-title"
              tone="blue"
              title={bulkCommissionConfirm.customRate === null ? 'Restaurar comissão automática?' : 'Aplicar comissão global?'}
              subtitle={`Tem certeza que deseja ${bulkCommissionConfirm.label}?`}
              icon={<TagIcon />}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={applyingBulkCommission}
                onClick={() => setBulkCommissionConfirm(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-blue"
                disabled={applyingBulkCommission}
                onClick={() => void confirmBulkCommission()}
              >
                {applyingBulkCommission ? 'Aplicando…' : 'Confirmar'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {deleteOrderTarget && (
        <Modal labelledBy="confirm-delete-order-title" onClose={() => setDeleteOrderTarget(null)} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-delete-order-title"
              tone="violet"
              title="Excluir pedido?"
              subtitle={
                deleteOrderTarget.channel === 'manual'
                  ? `A venda manual de ${deleteOrderTarget.customerName} vai ser removida. O estoque volta.`
                  : `Esse pedido é online (pago via Mercado Pago). Excluir desfaz o saldo do vendedor (pendente ou já liberado) e remove avaliações ligadas a ele — o pagamento em si NÃO é estornado automaticamente no Mercado Pago. Use só pra pedido de teste.`
              }
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={() => setDeleteOrderTarget(null)}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={deletingOrder} onClick={performDeleteOrder}>
                {deletingOrder ? 'Excluindo…' : 'Excluir'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {selling && (
        <SaleModal
          products={products}
          onClose={() => setSelling(false)}
          onSaved={async () => {
            setSelling(false);
            await reloadAll();
            setNotice('Venda manual registrada.');
          }}
        />
      )}
      {openUser && (
        <UserModal userId={openUser} onClose={() => setOpenUser(null)} onChanged={() => void reloadAll()} />
      )}
      {deleteSellerTarget && !sellerHasOrders && (
        <Modal labelledBy="confirm-delete-seller-title" onClose={closeDeleteSeller} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-delete-seller-title"
              tone="violet"
              title="Excluir loja?"
              subtitle={`A loja "${deleteSellerTarget.name}" e os anúncios dela vão ser removidos. Se já tiver pedido de verdade, avisamos antes de apagar.`}
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeDeleteSeller}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={deletingSeller} onClick={() => performDeleteSeller(false)}>
                {deletingSeller ? 'Excluindo…' : 'Excluir'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {deleteSellerTarget && sellerHasOrders && (
        <Modal labelledBy="confirm-force-delete-seller-title" onClose={closeDeleteSeller} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-force-delete-seller-title"
              tone="violet"
              title="Essa loja tem pedido de verdade"
              subtitle={`A loja "${deleteSellerTarget.name}" tem pedido associado. Forçar a exclusão desfaz o saldo/comissão desses pedidos e apaga a loja com todos os anúncios, avaliações e extrato. Use só pra loja de teste.`}
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeDeleteSeller}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={deletingSeller} onClick={() => performDeleteSeller(true)}>
                {deletingSeller ? 'Excluindo…' : 'Forçar exclusão'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {deleteUserTarget && !userArchived && (
        <Modal labelledBy="confirm-delete-user-title" onClose={closeDeleteUser} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-delete-user-title"
              tone="violet"
              title="Excluir usuário?"
              subtitle={`A conta de ${deleteUserTarget.name} vai ser removida. Se tiver loja ou pedido, por enquanto só desativa (bloqueia login) — depois dá pra forçar a exclusão definitiva.`}
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeDeleteUser}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={deletingUser} onClick={() => performDeleteUser(false)}>
                {deletingUser ? 'Excluindo…' : 'Excluir'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {deleteUserTarget && userArchived && (
        <Modal labelledBy="confirm-force-delete-user-title" onClose={closeDeleteUser} panelClassName="modal-tone-violet">
          <div className="admin-form">
            <ModalHero
              titleId="confirm-force-delete-user-title"
              tone="violet"
              title="Essa conta tem loja ou pedido"
              subtitle={`A conta de ${deleteUserTarget.name} foi desativada (login bloqueado) porque tem loja e/ou pedido associado. Forçar a exclusão definitiva apaga a loja, os produtos dela e os pedidos do usuário, desfazendo saldo e avaliações ligadas a eles. Use só pra conta de teste.`}
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeDeleteUser}>Manter desativada</button>
              <button type="button" className="btn btn-danger" disabled={deletingUser} onClick={() => performDeleteUser(true)}>
                {deletingUser ? 'Excluindo…' : 'Forçar exclusão'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {setFullPageEditorOpen && (
        <SetFullPageEditor
          initialProduct={editingSetProduct}
          isAdmin={true}
          onClose={() => {
            setSetFullPageEditorOpen(false);
            setEditingSetProduct(null);
          }}
          onSaved={async (saved, extraCount, skippedNoPhotoCount) => {
            setSetFullPageEditorOpen(false);
            setEditingSetProduct(null);
            await reloadAll();
            if (saved === null) {
              const skippedMsg = skippedNoPhotoCount && skippedNoPhotoCount > 0
                ? ` ${skippedNoPhotoCount} carta(s) não foram publicadas (sem foto confirmada no catálogo oficial ou erro ao publicar).`
                : '';
              setNotice(`${extraCount ?? 0} carta(s) avulsa(s) publicada(s) com sucesso!${skippedMsg}`);
              return;
            }
            const extraMsg = extraCount && extraCount > 0 ? ` E ${extraCount} carta(s) repetida(s) foram anunciadas como avulsa(s).` : '';
            const skippedMsg =
              skippedNoPhotoCount && skippedNoPhotoCount > 0
                ? ` ${skippedNoPhotoCount} carta(s) excedente(s) não foram anunciadas automaticamente por falta de foto confirmada no catálogo oficial.`
                : '';
            setNotice(`"${saved.name}" salvo com sucesso!${extraMsg}${skippedMsg}`);
          }}
        />
      )}

      {statusConfirmTarget && (
        <Modal
          labelledBy="confirm-status-product-title"
          onClose={() => !statusActionBusy && setStatusConfirmTarget(null)}
          panelClassName="modal-tone-violet"
        >
          <div className="admin-form">
            <ModalHero
              titleId="confirm-status-product-title"
              tone="violet"
              title={
                statusConfirmTarget.nextStatus === 'ativo'
                  ? 'Aprovar e publicar anúncio?'
                  : 'Recusar anúncio do vendedor?'
              }
              subtitle={
                statusConfirmTarget.nextStatus === 'ativo'
                  ? `O anúncio "${statusConfirmTarget.product.name}" de ${
                      statusConfirmTarget.product.seller || 'Vendedor'
                    } será aprovado e ficará visível publicamente na loja para todos os compradores.`
                  : `Tem certeza que deseja recusar o anúncio "${statusConfirmTarget.product.name}" de ${
                      statusConfirmTarget.product.seller || 'Vendedor'
                    }? O produto ficará inativo e não aparecerá para compra na loja.`
              }
              icon={
                statusConfirmTarget.nextStatus === 'ativo' ? (
                  <CheckIcon />
                ) : (
                  <CloseIcon />
                )
              }
            />

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                marginTop: 4,
              }}
            >
              {statusConfirmTarget.product.imageUrl && (
                <img
                  src={statusConfirmTarget.product.imageUrl}
                  alt=""
                  style={{ width: 44, height: 44, objectFit: 'contain', borderRadius: 4 }}
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.92rem' }}>
                  {statusConfirmTarget.product.name}
                </div>
                <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 2 }}>
                  Vendedor: <strong>{statusConfirmTarget.product.seller || 'Loja'}</strong> • Preço: <strong>{brl(statusConfirmTarget.product.price)}</strong> • Estoque: <strong>{statusConfirmTarget.product.stock}</strong>
                </div>
              </div>
            </div>

            <div className="modal-actions" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={statusActionBusy}
                onClick={() => setStatusConfirmTarget(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`btn ${
                  statusConfirmTarget.nextStatus === 'ativo' ? 'btn-blue' : 'btn-danger'
                }`}
                disabled={statusActionBusy}
                onClick={confirmProductStatusChange}
              >
                {statusActionBusy
                  ? 'Processando...'
                  : statusConfirmTarget.nextStatus === 'ativo'
                  ? '✓ Aprovar anúncio'
                  : '✕ Recusar anúncio'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {statusSuccessNotice && (
        <Modal
          labelledBy="status-success-title"
          onClose={() => setStatusSuccessNotice(null)}
          panelClassName="modal-tone-violet"
        >
          <div className="admin-form" style={{ textAlign: 'center' }}>
            <ModalHero
              titleId="status-success-title"
              tone="violet"
              title={statusSuccessNotice.title}
              subtitle={statusSuccessNotice.message}
              icon={statusSuccessNotice.status === 'ativo' ? <CheckIcon /> : <CloseIcon />}
            />
            <div className="modal-actions" style={{ justifyContent: 'center', marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-blue"
                onClick={() => setStatusSuccessNotice(null)}
              >
                OK, entendido
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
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
