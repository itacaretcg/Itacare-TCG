import { Fragment, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  api,
  brl,
  CONDITION_LABEL,
  ORDER_STATUS_LABEL,
  RARITY_LABEL,
  type AdminProductInput,
  type AdminSeller,
  type AdminStats,
  type AdminUser,
  type AdminUserDetail,
  type AdminUserInput,
  type CardHit,
  type Category,
  type CardType,
  type Condition,
  type Order,
  type OrderStatus,
  type Product,
  type ProductStatus,
  type Rarity,
} from '../lib/api';
import { BellIcon, CheckIcon, GearIcon, GridIcon, PackageIcon, PlusIcon, SearchIcon, ShopIcon, TagIcon, UsersIcon } from '../components/Icons';
import ProductArt from '../components/Art';
import Modal from '../components/Modal';
import Avatar from '../components/Avatar';
import CardPicker from '../components/CardPicker';
import ModalHero from '../components/ModalHero';
import ImageZoom from '../components/ImageZoom';

type Tab = 'dashboard' | 'produtos' | 'pedidos' | 'vendedores' | 'usuarios' | 'config';
const ADMIN_TABS: Tab[] = ['dashboard', 'produtos', 'pedidos', 'vendedores', 'usuarios', 'config'];
type ProductFilter = ProductStatus | 'todos';
type OrderFilter = OrderStatus | 'todos';
type ChannelFilter = 'todos' | 'online' | 'manual';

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

function ProductTable({
  rows,
  empty,
  onStatus,
  onEdit,
  onDelete,
}: {
  rows: Product[];
  empty: string;
  onStatus: (id: string, status: ProductStatus) => void;
  onEdit?: (p: Product) => void;
  onDelete?: (p: Product) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Produto</th><th>Vendedor</th><th>Preço</th><th>Estoque</th><th>Status</th><th>Ações</th></tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <span className="mini-thumb">{p.imageUrl ? <img src={p.imageUrl} alt="" /> : <ProductArt category={p.category} type={p.type} />}</span>
                {p.name}
              </td>
              <td>{p.seller}</td>
              <td>{brl(p.price)}</td>
              <td>{p.stock}</td>
              <td><span className={`pill ${p.status}`}>{p.status}</span></td>
              <td className="table-actions">
                {p.status === 'pendente' && (
                  <>
                    <button type="button" className="table-btn ok" onClick={() => onStatus(p.id, 'ativo')}>Aprovar</button>
                    <button type="button" className="table-btn danger" onClick={() => onStatus(p.id, 'inativo')}>Recusar</button>
                  </>
                )}
                {p.status === 'ativo' && <button type="button" className="table-btn" onClick={() => onStatus(p.id, 'inativo')}>Pausar</button>}
                {p.status === 'inativo' && <button type="button" className="table-btn ok" onClick={() => onStatus(p.id, 'ativo')}>Reativar</button>}
                {onEdit && <button type="button" className="table-btn" onClick={() => onEdit(p)}>Editar</button>}
                {onDelete && <button type="button" className="table-btn danger" onClick={() => onDelete(p)}>Excluir</button>}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="empty">{empty}</td></tr>}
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
}: {
  rows: Order[];
  openId: string | null;
  onToggle: (id: string) => void;
  onStatus: (id: string, status: OrderStatus) => void;
  onDelete?: (o: Order) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Pedido</th><th>Canal</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Data</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const open = openId === o.id;
            return (
              <Fragment key={o.id}>
                <tr className="admin-order-row" onClick={() => onToggle(o.id)}>
                  <td>{shortId(o.id)}</td>
                  <td><ChannelBadge channel={o.channel} /></td>
                  <td>{customerOf(o)}</td>
                  <td>{itemCount(o)}</td>
                  <td>{brl(o.total)}</td>
                  <td>{dateBR(o.createdAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <select value={o.status} onChange={(e) => onStatus(o.id, e.target.value as OrderStatus)} aria-label={`Status do pedido ${shortId(o.id)}`}>
                      {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
                    </select>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {onDelete && o.channel === 'manual' && (
                      <button type="button" className="table-btn danger" onClick={() => onDelete(o)}>Excluir</button>
                    )}
                  </td>
                </tr>
                {open && (
                  <tr className="admin-order-detail">
                    <td colSpan={8}>
                      <ul>
                        {o.items.map((item, i) => (
                          <li key={i}>
                            <span>{item.qty}× {item.name}</span>
                            <strong>{brl(item.price * item.qty)}</strong>
                          </li>
                        ))}
                      </ul>
                      <p className="muted">
                        {o.channel === 'manual'
                          ? `Venda presencial${o.customerContact ? ` · ${o.customerContact}` : ''}${o.notes ? ` · ${o.notes}` : ''}`
                          : `Entrega: ${o.deliveryRegion || '—'} · frete ${brl(o.deliveryFee)}`}
                      </p>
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
}: {
  product: Product | null;
  sellers: AdminSeller[];
  onSaved: (p: Product) => void;
  onClose: () => void;
}) {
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
          stock: product.stock,
          seller: product.sellerId,
          status: product.status,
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
          stock: 1,
          seller: sellers[0]?.id ?? '',
          status: 'ativo',
        },
  );
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const kind = kindOf(form.category);
  const set = <K extends keyof AdminProductInput>(key: K, value: AdminProductInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const switchKind = (next: ProductKind) => {
    if (next === 'single' || next === 'deck') set('category', next);
    else if (kind !== 'produto') set('category', 'booster');
  };

  const pickCard = (c: CardHit) =>
    setForm((f) => ({ ...f, name: c.name, setName: c.set, cardNumber: c.number, rarity: c.rarity, imageUrl: c.imageUrl, imageZoomUrl: c.imageLarge }));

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
    deck: 'Deck montado ou kit de cartas.',
    produto: 'Booster, box ou acessório lacrado.',
  }[kind];

  return (
    <Modal labelledBy="product-modal-title" onClose={onClose} wide panelClassName="modal-tone-blue">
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
          <div className="admin-field wide card-finder-box">
            <span>Buscar carta oficial</span>
            <CardPicker onPick={pickCard} />
          </div>
        )}

        <div className="admin-form-grid">
          {kind === 'produto' && (
            <label className="admin-field">Tipo de produto
              <select value={form.category} onChange={(e) => set('category', e.target.value as Category)}>
                {SEALED_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
          )}
          <label className={`admin-field${kind === 'produto' ? '' : ' wide'}`}>Nome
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
            </>
          )}
          <label className="admin-field">Tipo (cor)
            <select value={form.type} onChange={(e) => set('type', e.target.value as CardType)}>
              {(Object.keys(TYPE_LABEL) as CardType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          <label className="admin-field">Preço (R$)
            <input type="number" required min={0.01} step="0.01" value={form.price} onChange={(e) => set('price', Number(e.target.value))} />
          </label>
          <label className="admin-field">Estoque
            <input type="number" required min={0} max={9999} step={1} value={form.stock} onChange={(e) => set('stock', Number(e.target.value))} />
          </label>
          <label className="admin-field">Vendedor
            <select required value={form.seller} onChange={(e) => set('seller', e.target.value)}>
              {sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="admin-field">Status
            <select value={form.status} onChange={(e) => set('status', e.target.value as ProductStatus)}>
              <option value="ativo">Ativo</option>
              <option value="pendente">Pendente</option>
              <option value="inativo">Inativo</option>
            </select>
          </label>

          <div className="admin-field wide product-image-field">
            <span>Imagem {kind === 'single' ? 'da carta' : 'do anúncio'}</span>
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

          <label className="admin-field wide">Descrição
            <textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </label>
        </div>

        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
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

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || !detail) return;
    if (form.role !== detail.user.role) {
      const msg = form.role === 'admin' ? 'Dar acesso de administrador a este usuário?' : 'Remover o acesso de administrador deste usuário?';
      if (!window.confirm(msg)) return;
    }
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
                {saved && <p className="success">{saved}</p>}
                <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : 'Salvar alterações'}</button>
              </div>
            </form>

            <h3 className="user-orders-title">Pedidos recentes</h3>
            {detail.orders.length === 0 && <p className="muted">Nenhum pedido ainda.</p>}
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
    </Modal>
  );
}

type DeliveryDraft = { id: string; region: string; time: string; fee: string; freeAbove: string; description: string };
type SettingsDraft = {
  deliveryOptions: DeliveryDraft[];
  contactEmail: string;
  contactWhatsapp: string;
  city: string;
  instagramUrl: string;
  whatsappCommunityUrl: string;
};

function ConfigPanel({ onError }: { onError: (msg: string) => void }) {
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);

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
          })),
          contactEmail: s.contactEmail,
          contactWhatsapp: s.contactWhatsapp,
          city: s.city,
          instagramUrl: s.instagramUrl,
          whatsappCommunityUrl: s.whatsappCommunityUrl,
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
      d && { ...d, deliveryOptions: [...d.deliveryOptions, { id: `regiao-${Date.now().toString(36)}`, region: '', time: '', fee: '0', freeAbove: '', description: '' }] },
    );
  const removeRow = (i: number) => setDraft((d) => d && { ...d, deliveryOptions: d.deliveryOptions.filter((_, idx) => idx !== i) });
  const setField = <K extends 'contactEmail' | 'contactWhatsapp' | 'city' | 'instagramUrl' | 'whatsappCommunityUrl'>(key: K, value: string) =>
    setDraft((d) => d && { ...d, [key]: value });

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
        })),
        contactEmail: draft.contactEmail.trim(),
        contactWhatsapp: draft.contactWhatsapp.trim(),
        city: draft.city.trim(),
        instagramUrl: draft.instagramUrl.trim(),
        whatsappCommunityUrl: draft.whatsappCommunityUrl.trim(),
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
            <p className="muted config-lead">Regiões, taxas e frete grátis. Vale para o checkout e para as páginas de entrega.</p>
          </div>
          <button type="button" className="table-btn" onClick={addRow}>+ Adicionar região</button>
        </div>
        <div className="config-head">
          <span>Região</span><span>Prazo</span><span>Taxa (R$)</span><span>Grátis acima de (R$)</span><span>Descrição</span><span />
        </div>
        {draft.deliveryOptions.map((row, i) => (
          <div className="config-row" key={row.id}>
            <input required aria-label="Região" value={row.region} onChange={(e) => setRow(i, { region: e.target.value })} />
            <input required aria-label="Prazo" placeholder="ex.: 30 min" value={row.time} onChange={(e) => setRow(i, { time: e.target.value })} />
            <input required type="number" min={0} step="0.01" aria-label="Taxa" value={row.fee} onChange={(e) => setRow(i, { fee: e.target.value })} />
            <input type="number" min={0} step="0.01" aria-label="Frete grátis acima de" placeholder="sem frete grátis" value={row.freeAbove} onChange={(e) => setRow(i, { freeAbove: e.target.value })} />
            <input aria-label="Descrição" value={row.description} onChange={(e) => setRow(i, { description: e.target.value })} />
            <button type="button" className="table-btn danger" disabled={draft.deliveryOptions.length === 1} onClick={() => removeRow(i)}>Remover</button>
          </div>
        ))}
      </section>

      <section className="panel config-section">
        <div className="panel-head">
          <div>
            <h3>Contato e marca</h3>
            <p className="muted config-lead">Aparecem na página Sobre e no rodapé.</p>
          </div>
        </div>
        <div className="admin-form-grid">
          <label className="admin-field">E-mail de contato
            <input type="email" required value={draft.contactEmail} onChange={(e) => setField('contactEmail', e.target.value)} />
          </label>
          <label className="admin-field wide">Cidade-sede
            <input value={draft.city} onChange={(e) => setField('city', e.target.value)} />
          </label>
        </div>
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

      <div className="modal-actions">
        <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : 'Salvar configurações'}</button>
      </div>
      {savedOpen && (
        <Modal labelledBy="config-saved-title" onClose={() => setSavedOpen(false)} panelClassName="modal-tone-blue">
          <div className="admin-form">
            <ModalHero titleId="config-saved-title" tone="blue" title="Configurações salvas" subtitle="As entregas e os contatos já estão valendo no site." icon={<CheckIcon />} />
            <div className="modal-actions">
              <button type="button" className="btn btn-blue" onClick={() => setSavedOpen(false)}>Ok, entendi</button>
            </div>
          </div>
        </Modal>
      )}
    </form>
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
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState('');
  const [productFilter, setProductFilter] = useState<ProductFilter>('todos');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('todos');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('todos');
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [selling, setSelling] = useState(false);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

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
    const [s, p, v, o, u] = await Promise.all([api.adminStats(), api.adminProducts(), api.adminSellers(), api.adminOrders(), api.adminUsers()]);
    setStats(s);
    setProducts(p);
    setSellers(v);
    setOrders(o);
    setUsers(u);
  };

  useEffect(() => {
    reloadAll()
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const changeProductStatus = (id: string, status: ProductStatus) =>
    run(async () => {
      const updated = await api.setStatus(id, status);
      setProducts((prev) => prev.map((p) => (p.id === id ? updated : p)));
    });

  const deleteProduct = (p: Product) => {
    if (!window.confirm(`Excluir "${p.name}"? Se ele já tiver pedidos, será só arquivado.`)) return;
    run(async () => {
      const res = await api.adminDeleteProduct(p.id);
      await reloadAll();
      setNotice(res.archived ? `"${p.name}" tem pedidos, então foi arquivado.` : `"${p.name}" excluído.`);
    });
  };

  const changeOrderStatus = (id: string, status: OrderStatus) =>
    run(async () => {
      const updated = await api.setOrderStatus(id, status);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
      setStats(await api.adminStats());
    });

  const deleteSale = (o: Order) => {
    if (!window.confirm(`Excluir a venda manual de ${o.customerName}? O estoque volta.`)) return;
    run(async () => {
      await api.adminDeleteOrder(o.id);
      await reloadAll();
      setNotice('Venda excluída.');
    });
  };

  // Ligar o selo num vendedor desliga o de outro no servidor: recarrega a lista inteira.
  const toggleOfficial = (id: string, isOfficial: boolean) =>
    run(async () => {
      await api.setSellerOfficial(id, isOfficial);
      setSellers(await api.adminSellers());
    });

  const pendingProducts = products.filter((p) => p.status === 'pendente');
  const pendingOrders = orders.filter((o) => o.status === 'pendente');
  const pendingCount = pendingProducts.length + pendingOrders.length;

  const productCount = (f: ProductFilter) => (f === 'todos' ? products.length : products.filter((p) => p.status === f).length);
  const orderCount = (f: OrderFilter) => (f === 'todos' ? orders.length : orders.filter((o) => o.status === f).length);

  const productRows = products.filter((p) => (productFilter === 'todos' || p.status === productFilter) && matches(query, p.name, p.seller, p.setName));
  const orderRows = orders.filter((o) => {
    const b = buyerObj(o);
    return (
      (orderFilter === 'todos' || o.status === orderFilter) &&
      (channelFilter === 'todos' || o.channel === channelFilter) &&
      matches(query, shortId(o.id), customerOf(o), b?.email ?? '', o.customerContact)
    );
  });
  const sellerRows = sellers.filter((s) => matches(query, s.name, s.email, s.city));
  const userRows = users.filter((u) => matches(query, u.name, u.nickname, u.email, u.city));

  const productsPage = usePaged(productRows, `p|${query}|${productFilter}`);
  const ordersPage = usePaged(orderRows, `o|${query}|${orderFilter}|${channelFilter}`);
  const sellersPage = usePaged(sellerRows, `s|${query}`);
  const usersPage = usePaged(userRows, `u|${query}`);

  const nav: { id: Tab; label: string; icon: ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <GridIcon /> },
    { id: 'produtos', label: 'Produtos', icon: <TagIcon />, badge: pendingProducts.length },
    { id: 'pedidos', label: 'Pedidos', icon: <PackageIcon />, badge: pendingOrders.length },
    { id: 'vendedores', label: 'Vendedores', icon: <ShopIcon /> },
    { id: 'usuarios', label: 'Usuários', icon: <UsersIcon /> },
    { id: 'config', label: 'Configurações', icon: <GearIcon /> },
  ];

  const searchPlaceholder: Record<Tab, string> = {
    dashboard: '',
    produtos: 'Buscar produto, vendedor ou coleção',
    pedidos: 'Buscar por código, cliente ou e-mail',
    vendedores: 'Buscar vendedor, e-mail ou cidade',
    usuarios: 'Buscar nome, e-mail ou cidade',
    config: '',
  };

  const search = tab !== 'dashboard' && tab !== 'config' && (
    <label className="mini-search">
      <SearchIcon />
      <input placeholder={searchPlaceholder[tab]} value={query} onChange={(e) => setQuery(e.target.value)} />
    </label>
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
        <header className="admin-top">
          <img src="/logo.png" alt="" />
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
            {notice && <p className="success admin-error">{notice}</p>}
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
                  <ProductTable rows={pendingProducts.slice(0, 6)} empty="Nada pendente. Tudo em dia." onStatus={changeProductStatus} />
                </div>

                <div className="panel admin-panel-gap">
                  <div className="panel-head">
                    <h3>Pedidos recentes</h3>
                    <button type="button" className="table-btn" onClick={() => setTab('pedidos')}>Ver todos</button>
                  </div>
                  <OrderTable rows={orders.slice(0, 5)} openId={openOrder} onToggle={(id) => setOpenOrder(openOrder === id ? null : id)} onStatus={changeOrderStatus} />
                </div>
              </>
            )}

            {loaded && tab === 'produtos' && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Produtos</h3>
                  <div className="panel-tools">
                    {search}
                    <button type="button" className="btn btn-blue admin-add" onClick={() => setEditing('new')}>
                      <PlusIcon /> Novo produto
                    </button>
                  </div>
                </div>
                <Chips options={PRODUCT_FILTERS.map((f) => ({ ...f, count: productCount(f.id) }))} value={productFilter} onChange={setProductFilter} />
                <ProductTable rows={productsPage.items} empty="Nenhum produto encontrado." onStatus={changeProductStatus} onEdit={(p) => setEditing(p)} onDelete={deleteProduct} />
                <Pager page={productsPage.page} pageCount={productsPage.pageCount} onChange={productsPage.setPage} total={productRows.length} />
                <p className="table-foot">Mostrando {productsPage.items.length} de {productRows.length} · {products.length} no total</p>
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
                <Chips
                  options={[
                    { id: 'todos', label: 'Todos os canais', count: orders.length },
                    { id: 'online', label: 'Online', count: orders.filter((o) => o.channel === 'online').length },
                    { id: 'manual', label: 'Manual', count: orders.filter((o) => o.channel === 'manual').length },
                  ]}
                  value={channelFilter}
                  onChange={setChannelFilter}
                />
                <Chips
                  options={[{ id: 'todos' as OrderFilter, label: 'Todos', count: orderCount('todos') }, ...ORDER_STATUSES.map((s) => ({ id: s as OrderFilter, label: ORDER_STATUS_LABEL[s], count: orderCount(s) }))]}
                  value={orderFilter}
                  onChange={setOrderFilter}
                />
                <OrderTable rows={ordersPage.items} openId={openOrder} onToggle={(id) => setOpenOrder(openOrder === id ? null : id)} onStatus={changeOrderStatus} onDelete={deleteSale} />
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
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Nome</th><th>E-mail</th><th>Cidade</th><th>Anúncios</th><th>Desde</th><th>Loja oficial</th></tr>
                    </thead>
                    <tbody>
                      {sellersPage.items.map((s) => (
                        <tr key={s.id}>
                          <td>{s.name}</td>
                          <td>{s.email}</td>
                          <td>{s.city}</td>
                          <td>{s.products}</td>
                          <td>{dateBR(s.createdAt)}</td>
                          <td>
                            <input type="checkbox" checked={s.isOfficial} aria-label={`Loja oficial: ${s.name}`} onChange={(e) => toggleOfficial(s.id, e.target.checked)} />
                          </td>
                        </tr>
                      ))}
                      {sellersPage.items.length === 0 && <tr><td colSpan={6} className="empty">Nenhum vendedor encontrado.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <Pager page={sellersPage.page} pageCount={sellersPage.pageCount} onChange={sellersPage.setPage} total={sellerRows.length} />
                <p className="table-foot">Mostrando {sellersPage.items.length} de {sellerRows.length} · {sellers.length} no total</p>
              </div>
            )}

            {tab === 'config' && <ConfigPanel onError={setError} />}

            {loaded && tab === 'usuarios' && (
              <div className="panel">
                <div className="panel-head">
                  <h3>Usuários</h3>
                  {search}
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Nome</th><th>E-mail</th><th>Cidade</th><th>Pedidos</th><th>Cadastro</th><th>Papel</th></tr>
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
                        </tr>
                      ))}
                      {usersPage.items.length === 0 && <tr><td colSpan={6} className="empty">Nenhum usuário encontrado.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <Pager page={usersPage.page} pageCount={usersPage.pageCount} onChange={usersPage.setPage} total={userRows.length} />
                <p className="table-foot">Mostrando {usersPage.items.length} de {userRows.length} · {users.length} no total</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {editing && (
        <ProductModal
          product={editing === 'new' ? null : editing}
          sellers={sellers}
          onClose={() => setEditing(null)}
          onSaved={async (saved) => {
            setEditing(null);
            await reloadAll();
            setNotice(`"${saved.name}" salvo.`);
          }}
        />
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
      {openUser && <UserModal userId={openUser} onClose={() => setOpenUser(null)} onChanged={() => void reloadAll()} />}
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
