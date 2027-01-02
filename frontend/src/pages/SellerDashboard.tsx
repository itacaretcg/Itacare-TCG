import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  api,
  ApiError,
  brl,
  CONDITION_LABEL,
  guessSealedCategory,
  LANGUAGE_LABEL,
  ORDER_STATUS_LABEL,
  RARITY_LABEL,
  VARIANT_LABEL,
  type CardHit,
  type CardType,
  type CardVariant,
  type Category,
  type CatalogHit,
  type Condition,
  type Language,
  type MypArchiveSummary,
  type OrderStatus,
  type PaymentStatus,
  type PixKeyType,
  type Product,
  type Rarity,
  RARITY_CLASS,
  type Review,
  type Seller,
  type SellerCommission,
  type SellerOrder,
  type SellerOrdersResponse,
  type SellerProductInput,
  type WithdrawalRequest,
  TOP_GAMES,
  EXTENDED_GAMES,
  GAME_CARD_ATTRIBUTES,
  type PokemonEditionSummary,
  type EditionPriceEstimate,
} from '../lib/api';
import ProductArt from '../components/Art';
import CardPicker from '../components/CardPicker';
import CatalogPicker from '../components/CatalogPicker';
import SetFullPageEditor from '../components/SetFullPageEditor';
import DeckBuilderEditor from '../components/DeckBuilderEditor';
import ImageZoom from '../components/ImageZoom';
import ProductGalleryField from '../components/ProductGalleryField';
import Modal from '../components/Modal';
import ModalHero from '../components/ModalHero';
import SaveSuccessModal from '../components/SaveSuccessModal';
import MypStoreImportPanel, { MypStoreConfigCard } from '../components/MypStoreImportPanel';
import { BarChartIcon, CardsIcon, CheckIcon, CloseIcon, EditIcon, HomeIcon, InfoIcon, PackageIcon, PlusIcon, ShopIcon, StarIcon, TagIcon, TrashIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';
import { StarDisplay } from '../components/StarRating';

const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'holo', 'ultra', 'secret'];
const LANGUAGES: Language[] = ['pt', 'en', 'jp'];
const VARIANTS: CardVariant[] = ['normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol'];
const TYPE_LABEL: Record<CardType, string> = {
  grass: 'Planta', fire: 'Fogo', water: 'Água', lightning: 'Elétrico', psychic: 'Psíquico',
  fighting: 'Lutador', darkness: 'Sombrio', metal: 'Metal', colorless: 'Incolor',
};
const PIX_KEY_TYPE_LABEL: Record<PixKeyType, string> = {
  cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', phone: 'Telefone', random: 'Chave aleatória',
};

// A mesma carta oficial existe em dezenas de coleções — "Carta avulsa" é o único tipo que
// ganha a busca (CardPicker); os outros dois são produto lacrado, sem ficha de carta.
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

/** Logo da loja — mesmo fluxo de upload do avatar do usuário (Profile.tsx), só que grava em
 * Seller.logoUrl em vez de User.avatarUrl. Sem logo, a vitrine mostra o ícone padrão de loja.
 * Vive dentro do banner "Painel de Vendedor" (PageTitle, slot `right`) — não é mais um painel
 * próprio: era um painel inteiro só pra um círculo pequeno, ocupando uma linha inteira do
 * painel sozinho logo abaixo dos cards de estatística. */
function SellerLogo({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const { url } = await api.uploadSellerLogo(file);
      onSaved(await api.updateSellerLogo(url));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível trocar a logo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`avatar-wrap${busy ? ' busy' : ''}`} title="Logo da loja — aparece na sua vitrine pública e nos seus anúncios">
      <span className="avatar-big">
        {seller.logoUrl ? <img src={seller.logoUrl} alt="" /> : <ShopIcon />}
      </span>
      <label className="avatar-edit-btn" aria-label="Trocar logo da loja">
        <EditIcon />
        <input type="file" accept="image/*" onChange={onLogoChange} disabled={busy} />
      </label>
      {error && <p className="error small seller-logo-error" role="alert">{error}</p>}
    </div>
  );
}

const WITHDRAWAL_STATUS_PILL: Record<WithdrawalRequest['status'], string> = { pendente: 'pendente', pago: 'ativo', recusado: 'inativo' };

/** Comissão (só produto lacrado/deck — carta avulsa nunca paga) e saldo: a venda fica "a liberar"
 * até o pedido ser marcado como entregue, aí vira saldo disponível já com a taxa descontada.
 * Saque é manual (mesmo modelo da LigaSegura): o vendedor pede, o admin manda o Pix por fora. */
function CommissionPanel({ seller }: { seller: Seller }) {
  const [info, setInfo] = useState<SellerCommission | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => {
    api.mySellerCommission().then(setInfo).catch(() => undefined);
    api.myWithdrawals().then(setWithdrawals).catch(() => undefined);
  };
  useEffect(load, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.requestWithdrawal(Number(amount));
      setAmount('');
      setNotice('Saque solicitado — você recebe o Pix assim que o admin aprovar.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível solicitar o saque.');
    } finally {
      setBusy(false);
    }
  };

  if (!info) return null;
  const progressPct = info.nextTierAt ? Math.min(100, (info.unitsSold / info.nextTierAt) * 100) : 100;
  const rateDisplay = `${Number((info.ratePercent * 100).toFixed(2))}%`;

  return (
    <div className="panel">
      <div className="panel-head centered"><h3>Comissão e saldo</h3></div>
      <p className="muted small">Taxa só em produto lacrado e deck — carta avulsa nunca paga comissão.</p>
      <div className="stats">
        <div className="stat">
          <span className="stat-head">Sua taxa atual</span>
          <strong>{rateDisplay}</strong>
          {info.isCustom && (
            <small className="muted">{info.ratePercent === 0 ? 'Parceiro isento' : 'Taxa personalizada'}</small>
          )}
        </div>
        <div className="stat"><span className="stat-head">Vendidos (lacrado/deck)</span><strong>{info.unitsSold}</strong></div>
        <div className="stat"><span className="stat-head">A liberar</span><strong>{brl(info.balancePending)}</strong></div>
        <div className="stat"><span className="stat-head">Disponível pra saque</span><strong>{brl(info.balanceAvailable)}</strong></div>
      </div>
      {info.nextTierAt != null && (
        <div className="commission-progress">
          <div className="commission-progress-bar"><span style={{ width: `${progressPct}%` }} /></div>
          <p className="muted small">Faltam {info.nextTierAt - info.unitsSold} vendas pra cair pra {(info.nextRatePercent! * 100).toFixed(0)}%</p>
        </div>
      )}
      {seller.pixKey ? (
        <form onSubmit={submit} className="form seller-form">
          <div className="form-grid">
            <label>
              Solicitar saque (R$)
              <input required type="number" min="0.01" max={info.balanceAvailable || undefined} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-blue" disabled={busy || info.balanceAvailable <= 0}>{busy ? 'Enviando...' : 'Solicitar saque'}</button>
        </form>
      ) : (
        <div className="empty" style={{ marginTop: 14 }}>
          <p>⚠️ <strong>Você ainda não cadastrou uma chave Pix para receber seus saques.</strong></p>
          <p className="muted small">Cadastre sua chave no painel "Recebimento via Pix" logo abaixo para liberar o botão de saque.</p>
        </div>
      )}
      <SaveSuccessModal
        open={Boolean(notice)}
        onClose={() => setNotice('')}
        kicker="SOLICITAÇÃO ENVIADA"
        title="Saque solicitado!"
        subtitle={notice}
      />
      {withdrawals.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Valor</th><th>Status</th></tr></thead>
            <tbody>
              {withdrawals.map((w) => (
                <tr key={w.id}>
                  <td>{new Date(w.createdAt).toLocaleDateString('pt-BR')}</td>
                  <td data-label="Valor">{brl(w.amount)}</td>
                  <td data-label="Status"><span className={`pill ${WITHDRAWAL_STATUS_PILL[w.status]}`}>{w.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const PAYMENT_STATUS_LABEL_SELLER: Record<PaymentStatus, string> = { pendente: 'Aguardando pagamento', pago: 'Pago', falhou: 'Falhou' };

const SALES_STATUS_FILTERS: { id: 'all' | OrderStatus; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'pendente', label: 'Pendentes' },
  { id: 'confirmado', label: 'Confirmados' },
  { id: 'a_caminho', label: 'A caminho' },
  { id: 'entregue', label: 'Entregues' },
  { id: 'cancelado', label: 'Cancelados' },
];

/** Uma venda precisa da atenção do vendedor em dois casos: Pix direto ainda não confirmado (não
 * tem webhook — só ele mesmo, olhando o extrato, sabe se caiu) ou etiqueta dos Correios pronta
 * mas ainda não levada na agência. Vira um selo "Precisa de ação" no card, sem mudar a ordem (mais
 * recente primeiro continua previsível). */
function needsSellerAction(o: SellerOrder) {
  if (o.status === 'cancelado') return false;
  if (o.group.method === 'pix_direto' && o.group.status === 'pendente') return true;
  if (o.group.trackingCode && !o.group.postedAt) return true;
  return false;
}

/** Pix direto (carta avulsa) cai na própria conta do vendedor — sem webhook pra confirmar
 * automaticamente, então ele mesmo marca como recebido assim que checar o extrato/notificação
 * do banco. Pagamento via Mercado Pago não aparece aqui pra confirmar (isso é automático). */
function SalesPanel({
  data,
  loading,
  statusFilter,
  onStatusFilterChange,
  onPageChange,
  onChanged,
  onClose,
}: {
  data: SellerOrdersResponse | null;
  loading: boolean;
  statusFilter: 'all' | OrderStatus;
  onStatusFilterChange: (next: 'all' | OrderStatus) => void;
  onPageChange: (page: number) => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [deliverTarget, setDeliverTarget] = useState<SellerOrder | null>(null);
  const [deliverError, setDeliverError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<SellerOrder | null>(null);
  const [cancelError, setCancelError] = useState('');
  const [statusTarget, setStatusTarget] = useState<SellerOrder | null>(null);
  const [statusChoice, setStatusChoice] = useState<'confirmado' | 'a_caminho' | 'entregue' | 'cancelado'>('confirmado');
  const [statusError, setStatusError] = useState('');

  const confirm = async (orderId: string) => {
    setBusyId(orderId);
    setError('');
    try {
      await api.confirmPixReceived(orderId);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível confirmar.');
    } finally {
      setBusyId('');
    }
  };

  const markPosted = async (orderId: string) => {
    setBusyId(orderId);
    setError('');
    try {
      const code = (trackingDrafts[orderId] ?? '').trim();
      await api.confirmPosted(orderId, code || undefined);
      setTrackingDrafts((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível marcar como enviado.');
    } finally {
      setBusyId('');
    }
  };

  const openDeliverModal = (order: SellerOrder) => {
    setDeliverError('');
    setDeliverTarget(order);
  };

  const closeDeliverModal = () => {
    if (deliverTarget && busyId === deliverTarget.id) return;
    setDeliverTarget(null);
    setDeliverError('');
  };

  const confirmDelivered = async () => {
    if (!deliverTarget) return;
    const orderId = deliverTarget.id;
    setBusyId(orderId);
    setDeliverError('');
    try {
      await api.confirmSellerDelivered(orderId);
      setDeliverTarget(null);
      onChanged();
    } catch (err) {
      setDeliverError(err instanceof ApiError ? err.message : 'Não foi possível marcar como entregue.');
    } finally {
      setBusyId('');
    }
  };

  const openCancelModal = (order: SellerOrder) => {
    setCancelError('');
    setCancelTarget(order);
  };

  const closeCancelModal = () => {
    if (cancelTarget && busyId === cancelTarget.id) return;
    setCancelTarget(null);
    setCancelError('');
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    const orderId = cancelTarget.id;
    setBusyId(orderId);
    setCancelError('');
    try {
      await api.confirmSellerCancel(orderId);
      setCancelTarget(null);
      onChanged();
    } catch (err) {
      setCancelError(err instanceof ApiError ? err.message : 'Não foi possível confirmar o cancelamento.');
    } finally {
      setBusyId('');
    }
  };

  const openStatusModal = (order: SellerOrder) => {
    setStatusError('');
    setStatusTarget(order);
    const initial: 'confirmado' | 'a_caminho' | 'entregue' | 'cancelado' =
      order.status === 'pendente' ? 'confirmado' : order.status;
    setStatusChoice(initial);
  };

  const closeStatusModal = () => {
    if (statusTarget && busyId === statusTarget.id) return;
    setStatusTarget(null);
    setStatusError('');
  };

  const saveSellerStatus = async () => {
    if (!statusTarget) return;
    const orderId = statusTarget.id;
    setBusyId(orderId);
    setStatusError('');
    try {
      await api.updateSellerOrderStatus(orderId, statusChoice);
      setStatusTarget(null);
      onChanged();
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : 'Não foi possível alterar o status do pedido.');
    } finally {
      setBusyId('');
    }
  };

  const downloadLabel = async (orderId: string) => {
    setBusyId(orderId);
    setError('');
    try {
      const { labelUrl } = await api.myLabelUrl(orderId);
      window.open(labelUrl, '_blank');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível baixar a etiqueta.');
    } finally {
      setBusyId('');
    }
  };

  const list = data?.orders ?? [];
  const pagination = data?.pagination;
  const stats = data?.stats;
  const activeFilterLabel = SALES_STATUS_FILTERS.find((f) => f.id === statusFilter)?.label ?? 'Todos';

  return (
    <div className="panel seller-my-products-panel seller-sales-panel">
      <div className="panel-head centered seller-sales-head">
        <div className="seller-sales-title-wrap">
          <span className="seller-sales-kicker">Gestão de pedidos</span>
          <h3>Vendas</h3>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm seller-panel-close"
          onClick={onClose}
          title="Voltar ao Dashboard"
          aria-label="Voltar ao Dashboard"
        >
          ✕ Fechar
        </button>
      </div>

      <div className="seller-sales-summary">
        <div className="seller-kpi-card">
          <span className="seller-kpi-label">Total em vendas</span>
          <strong className="seller-kpi-value">{brl(stats?.totalSalesValue ?? 0)}</strong>
        </div>
        <div className="seller-kpi-card is-ok">
          <span className="seller-kpi-label">Confirmado</span>
          <strong className="seller-kpi-value">{brl(stats?.paidSalesValue ?? 0)}</strong>
        </div>
        <div className="seller-kpi-card is-accent">
          <span className="seller-kpi-label">Aguardando pagamento</span>
          <strong className="seller-kpi-value">{brl(stats?.pendingSalesValue ?? 0)}</strong>
        </div>
        <div className="seller-kpi-card is-count">
          <span className="seller-kpi-label">
            {statusFilter === 'all' ? 'Pedidos' : `Pedidos · ${activeFilterLabel}`}
          </span>
          <strong className="seller-kpi-value">{pagination?.total ?? 0}</strong>
        </div>
      </div>

      <div className="seller-sales-filters" role="group" aria-label="Filtrar vendas por status">
        {SALES_STATUS_FILTERS.map((f) => {
          const isActive = statusFilter === f.id;
          const count =
            f.id === 'all'
              ? (stats?.totalOrders ?? pagination?.total ?? 0)
              : (stats?.byStatus?.[f.id] ?? 0);
          return (
            <button
              key={f.id}
              type="button"
              className={`seller-sales-filter-btn status-${f.id}${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              disabled={loading && isActive}
              onClick={() => {
                if (!isActive) onStatusFilterChange(f.id);
              }}
            >
              <span>{f.label}</span>
              <span className="seller-sales-filter-count">{count}</span>
            </button>
          );
        })}
      </div>

      {error && <p className="error small center">{error}</p>}

      {data === null || loading ? (
        <div className="seller-sales-skeleton-list" aria-busy="true" aria-label="Carregando vendas">
          {[0, 1, 2].map((i) => (
            <div key={i} className="seller-order-skeleton" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="empty seller-sales-empty">
          {statusFilter === 'all' ? (
            <>
              <p><strong>Nenhuma venda registrada ainda.</strong></p>
              <p className="muted small">Quando alguém comprar da sua loja, os pedidos e confirmações de Pix aparecem aqui.</p>
            </>
          ) : (
            <>
              <p><strong>Nenhuma venda com status &ldquo;{activeFilterLabel}&rdquo;.</strong></p>
              <p className="muted small">Selecione outro status acima ou limpe o filtro para ver todas as vendas.</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onStatusFilterChange('all')}
              >
                Ver todas as vendas
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="seller-order-list">
            {list.map((o) => {
              const action = needsSellerAction(o);
              const isExpanded = Boolean(expandedIds[o.id]);
              const totalQty = o.items.reduce((s, it) => s + it.qty, 0);
              const isCancelConfirmed = o.status === 'cancelado' && Boolean(o.group.cancelConfirmedAt);
              const canConfirmPix = o.group.method === 'pix_direto' && o.group.status !== 'pago' && !isCancelConfirmed;
              const isPaid = o.group.status === 'pago' && o.status !== 'cancelado';
              const isDelivered = o.status === 'entregue' || Boolean(o.group.deliveredAt);
              const canMarkPosted = isPaid && !o.group.postedAt && !isDelivered;
              const canMarkDelivered = isPaid && !isDelivered;
              const hasFooterActions =
                canConfirmPix ||
                Boolean(o.group.trackingCode) ||
                Boolean(o.group.melhorEnvioId) ||
                canMarkPosted ||
                canMarkDelivered;

              const addr = o.buyer?.address;
              const addrLine1 = addr
                ? [
                    [addr.street?.trim(), addr.number?.trim()].filter(Boolean).join(', '),
                    addr.complement?.trim(),
                  ]
                    .filter(Boolean)
                    .join(' – ')
                : '';
              const cityState = addr
                ? [addr.city?.trim(), addr.state?.trim()].filter(Boolean).join('/')
                : '';
              const addrLine2 = addr
                ? [addr.neighborhood?.trim(), cityState, addr.zip?.trim()].filter(Boolean).join(' · ')
                : '';

              return (
                <article
                  key={o.id}
                  className={`card seller-order-card status-${o.status}${action ? ' needs-action' : ''}`}
                >
                  <div className="seller-order-head">
                    <div className="seller-order-id-wrap">
                      <span className="seller-order-code">Pedido #{o.orderNumber}</span>
                      <span className="seller-order-date">
                        {new Date(o.createdAt).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    <div className="seller-order-badges">
                      {action && <span className="pill pendente">Precisa de ação</span>}
                      <span className={`pill order-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span>
                    </div>
                  </div>

                  <div className="seller-order-grid">
                    <div className="seller-order-cell">
                      <span className="seller-order-label">Comprador</span>
                      <p className="seller-order-primary">{o.buyer?.name ?? '—'}</p>
                      {o.buyer?.phone && <p className="muted small">{o.buyer.phone}</p>}
                    </div>

                    <div className="seller-order-cell seller-order-items-col">
                      <span className="seller-order-label">Itens a enviar ({totalQty})</span>
                      <div className="seller-order-items-bar">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm seller-items-toggle"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedIds((prev) => ({ ...prev, [o.id]: !prev[o.id] }))}
                        >
                          {isExpanded ? 'Ocultar produtos ▴' : `Ver produtos (${o.items.length}) ▾`}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm seller-status-edit-btn"
                          disabled={busyId === o.id}
                          onClick={() => openStatusModal(o)}
                        >
                          <EditIcon /> Alterar status
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="seller-order-items-list">
                          {o.items.map((item, idx) => (
                            <div key={idx} className="seller-order-item-chip">
                              {item.imageUrl && (
                                <div className="seller-item-thumb">
                                  <ImageZoom
                                    src={item.imageUrl}
                                    zoomSrc={item.imageZoomUrl || item.imageUrl}
                                    alt={item.name}
                                    className="order-card-img-small"
                                  />
                                </div>
                              )}
                              <div className="seller-item-details">
                                <span className="seller-item-name">
                                  <strong>{item.qty}×</strong> {item.name}
                                </span>
                                <div className="seller-item-meta">
                                  {item.cardNumber && <span className="pill pill-num" title="Número da carta">#{item.cardNumber}</span>}
                                  {item.setName && <span className="pill pill-set" title="Coleção">{item.setName}</span>}
                                  {item.condition && <span className="pill pill-cond">{item.condition}</span>}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="seller-order-cell">
                      <span className="seller-order-label">Entrega</span>
                      <p className="seller-order-primary">{o.deliveryRegion}</p>
                      {(addrLine1 || addrLine2) && (
                        <p className="muted small seller-order-addr">
                          {addrLine1}
                          {addrLine1 && addrLine2 && <br />}
                          {addrLine2}
                        </p>
                      )}
                    </div>

                    <div className="seller-order-cell seller-order-pay-col">
                      <span className="seller-order-label">Pagamento</span>
                      <p className="seller-order-primary">
                        {o.group.method === 'mercadopago' ? 'Mercado Pago' : 'Pix direto'} ·{' '}
                        <strong className="seller-order-amount">{brl(o.group.amount)}</strong>
                      </p>
                      <div className="seller-order-pay-pills">
                        <span className={`pill ${o.group.status === 'pago' ? 'ativo' : o.group.status === 'falhou' ? 'inativo' : 'pendente'}`}>
                          {PAYMENT_STATUS_LABEL_SELLER[o.group.status]}
                        </span>
                        {isDelivered && (
                          <span className="pill order-entregue seller-delivered-pill">
                            ✓ Entregue{o.group.deliveredAt ? ` em ${new Date(o.group.deliveredAt).toLocaleDateString('pt-BR')}` : ''}
                          </span>
                        )}
                        {o.group.postedAt && !isDelivered && (
                          <span className="pill order-a_caminho seller-delivered-pill">
                            Enviado em {new Date(o.group.postedAt).toLocaleDateString('pt-BR')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {o.notes && <p className="seller-order-notes"><strong>Observação do comprador:</strong> {o.notes}</p>}

                  {hasFooterActions && (
                    <div className="seller-order-actions">
                      {canConfirmPix && (
                        <>
                          {o.group.buyerMarkedPaidAt ? (
                            <span className="pill order-entregue">Comprador avisou que pagou</span>
                          ) : o.status === 'cancelado' ? (
                            <span className="pill inativo">Cancelado · Pix não confirmado</span>
                          ) : (
                            <span className="pill pendente">Aguardando Pix · reservado (30 min)</span>
                          )}
                          <button type="button" className="btn btn-blue btn-sm" disabled={busyId === o.id} onClick={() => confirm(o.id)}>
                            {busyId === o.id
                              ? 'Confirmando...'
                              : o.status === 'cancelado'
                                ? 'Confirmar Pix e reativar pedido'
                                : 'Marcar Pix como recebido'}
                          </button>
                          {o.status === 'cancelado' && (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              disabled={busyId === o.id}
                              onClick={() => openCancelModal(o)}
                            >
                              Confirmar cancelamento
                            </button>
                          )}
                        </>
                      )}
                      {o.group.trackingCode ? (
                        <>
                          <span className="muted small">Rastreio: {o.group.trackingCode}</span>
                          {o.group.melhorEnvioId && (
                            <button type="button" className="table-btn" disabled={busyId === o.id} onClick={() => downloadLabel(o.id)}>
                              {busyId === o.id ? 'Abrindo...' : 'Baixar etiqueta'}
                            </button>
                          )}
                        </>
                      ) : o.group.melhorEnvioId ? (
                        <span className="muted small">Etiqueta processando...</span>
                      ) : null}
                      {canMarkPosted && (
                        <>
                          {!o.group.trackingCode && !o.group.melhorEnvioId && (
                            <input
                              type="text"
                              className="seller-tracking-input"
                              placeholder="Cód. rastreio (opcional)"
                              aria-label="Código de rastreio opcional"
                              value={trackingDrafts[o.id] ?? ''}
                              onChange={(e) => setTrackingDrafts((prev) => ({ ...prev, [o.id]: e.target.value }))}
                            />
                          )}
                          <button type="button" className="table-btn ok" disabled={busyId === o.id} onClick={() => markPosted(o.id)}>
                            {busyId === o.id ? 'Marcando...' : o.group.trackingCode ? 'Marcar como postado' : 'Marcar como enviado'}
                          </button>
                        </>
                      )}
                      {canMarkDelivered && (
                        <button type="button" className="table-btn ok" disabled={busyId === o.id} onClick={() => openDeliverModal(o)}>
                          {busyId === o.id ? 'Salvando...' : 'Marcar como entregue'}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="myp-pagination">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={pagination.page <= 1 || loading}
                onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
              >
                Anterior
              </button>
              <span className="muted">
                Página {pagination.page} de {pagination.totalPages} ({pagination.total} {pagination.total === 1 ? 'pedido' : 'pedidos'})
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => onPageChange(pagination.page + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </>
      )}

      {deliverTarget && (
        <Modal
          labelledBy="confirm-delivery-title"
          onClose={closeDeliverModal}
          overlayClassName="review-modal-overlay"
          panelClassName="confirm-delivery-modal-panel"
        >
          {(() => {
            const targetQty = deliverTarget.items.reduce((s, it) => s + it.qty, 0);
            const submitting = busyId === deliverTarget.id;
            return (
              <div className="cdm-wrap">
                <header className="cdm-hero">
                  <span className="cdm-hero-glow" aria-hidden="true" />
                  <div className="cdm-hero-icon-wrap" aria-hidden="true">
                    <span className="cdm-hero-icon"><PackageIcon /></span>
                    <span className="cdm-hero-check"><CheckIcon /></span>
                  </div>
                  <span className="cdm-kicker">Pedido #{deliverTarget.orderNumber}</span>
                  <h2 id="confirm-delivery-title" className="cdm-title">Confirmar entrega do pedido?</h2>
                  <p className="cdm-lead">
                    Confirme que o pedido já foi entregue ao comprador.
                  </p>
                </header>

                <div className="cdm-body">
                  <div className="cdm-summary">
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Comprador</span>
                      <strong className="cdm-summary-value">{deliverTarget.buyer?.name ?? '—'}</strong>
                    </div>
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Itens</span>
                      <strong className="cdm-summary-value">
                        {targetQty} {targetQty === 1 ? 'unidade' : 'unidades'}
                      </strong>
                    </div>
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Valor</span>
                      <strong className="cdm-summary-value">{brl(deliverTarget.group.amount)}</strong>
                    </div>
                  </div>

                  <div className="cdm-notice">
                    <span className="cdm-notice-icon" aria-hidden="true"><StarIcon filled /></span>
                    <p>
                      Isso libera imediatamente a <strong>avaliação da sua loja</strong> para o comprador.
                    </p>
                  </div>

                  {deliverError && <p className="error small center cdm-error">{deliverError}</p>}

                  <div className="cdm-actions">
                    <button
                      type="button"
                      className="cdm-btn-cancel"
                      disabled={submitting}
                      onClick={closeDeliverModal}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="cdm-btn-confirm"
                      disabled={submitting}
                      onClick={confirmDelivered}
                    >
                      <CheckIcon />
                      <span>{submitting ? 'Confirmando...' : 'Confirmar entrega'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {cancelTarget && (
        <Modal
          labelledBy="confirm-cancel-sale-title"
          onClose={closeCancelModal}
          overlayClassName="review-modal-overlay"
          panelClassName="confirm-delivery-modal-panel"
        >
          {(() => {
            const targetQty = cancelTarget.items.reduce((s, it) => s + it.qty, 0);
            const submitting = busyId === cancelTarget.id;
            return (
              <div className="cdm-wrap cdm-danger">
                <header className="cdm-hero">
                  <span className="cdm-hero-glow" aria-hidden="true" />
                  <div className="cdm-hero-icon-wrap" aria-hidden="true">
                    <span className="cdm-hero-icon"><CloseIcon /></span>
                  </div>
                  <span className="cdm-kicker">Pedido #{cancelTarget.orderNumber}</span>
                  <h2 id="confirm-cancel-sale-title" className="cdm-title">Confirmar cancelamento definitivo?</h2>
                  <p className="cdm-lead">
                    Confirme que o Pix não foi recebido e que este pedido está encerrado.
                  </p>
                </header>

                <div className="cdm-body">
                  <div className="cdm-summary">
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Comprador</span>
                      <strong className="cdm-summary-value">{cancelTarget.buyer?.name ?? '—'}</strong>
                    </div>
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Itens</span>
                      <strong className="cdm-summary-value">
                        {targetQty} {targetQty === 1 ? 'unidade' : 'unidades'}
                      </strong>
                    </div>
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Valor</span>
                      <strong className="cdm-summary-value">{brl(cancelTarget.group.amount)}</strong>
                    </div>
                  </div>

                  <div className="cdm-notice">
                    <p>
                      Após confirmar, o botão <strong>Confirmar Pix e reativar pedido</strong> será removido definitivamente deste pedido.
                    </p>
                  </div>

                  {cancelError && <p className="error small center cdm-error">{cancelError}</p>}

                  <div className="cdm-actions">
                    <button
                      type="button"
                      className="cdm-btn-cancel"
                      disabled={submitting}
                      onClick={closeCancelModal}
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      className="cdm-btn-confirm"
                      disabled={submitting}
                      onClick={confirmCancel}
                    >
                      <CloseIcon />
                      <span>{submitting ? 'Confirmando...' : 'Confirmar cancelamento'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {statusTarget && (
        <Modal
          labelledBy="seller-status-modal-title"
          onClose={closeStatusModal}
          overlayClassName="review-modal-overlay"
          panelClassName="confirm-delivery-modal-panel"
        >
          {(() => {
            const targetQty = statusTarget.items.reduce((s, it) => s + it.qty, 0);
            const submitting = busyId === statusTarget.id;
            const statusOptions: {
              id: 'confirmado' | 'a_caminho' | 'entregue' | 'cancelado';
              title: string;
              desc: string;
            }[] = [
              { id: 'confirmado', title: 'Confirmado', desc: 'Pago e aguardando envio' },
              { id: 'a_caminho', title: 'A caminho', desc: 'Enviado ou em trânsito' },
              { id: 'entregue', title: 'Entregue', desc: 'Pago e entregue ao comprador' },
              { id: 'cancelado', title: 'Cancelado', desc: 'Cancelado e encerrado' },
            ];
            return (
              <div className="cdm-wrap cdm-danger">
                <header className="cdm-hero">
                  <span className="cdm-hero-glow" aria-hidden="true" />
                  <div className="cdm-hero-icon-wrap" aria-hidden="true">
                    <span className="cdm-hero-icon"><EditIcon /></span>
                  </div>
                  <span className="cdm-kicker">Pedido #{statusTarget.orderNumber}</span>
                  <h2 id="seller-status-modal-title" className="cdm-title">Alterar status da venda</h2>
                  <p className="cdm-lead">
                    Corrija o andamento real deste pedido. Status atual: <strong>{ORDER_STATUS_LABEL[statusTarget.status]}</strong>.
                  </p>
                </header>

                <div className="cdm-body">
                  <div className="cdm-summary">
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Comprador</span>
                      <strong className="cdm-summary-value">{statusTarget.buyer?.name ?? '—'}</strong>
                    </div>
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Itens</span>
                      <strong className="cdm-summary-value">
                        {targetQty} {targetQty === 1 ? 'unidade' : 'unidades'}
                      </strong>
                    </div>
                    <div className="cdm-summary-item">
                      <span className="cdm-summary-label">Valor</span>
                      <strong className="cdm-summary-value">{brl(statusTarget.group.amount)}</strong>
                    </div>
                  </div>

                  <div className="cdm-status-grid" role="radiogroup" aria-label="Novo status do pedido">
                    {statusOptions.map((opt) => {
                      const selected = statusChoice === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`cdm-status-option${selected ? ' is-selected' : ''}`}
                          onClick={() => setStatusChoice(opt.id)}
                        >
                          <strong>{opt.title}</strong>
                          <span>{opt.desc}</span>
                        </button>
                      );
                    })}
                  </div>

                  {statusError && <p className="error small center cdm-error">{statusError}</p>}

                  <div className="cdm-actions">
                    <button
                      type="button"
                      className="cdm-btn-cancel"
                      disabled={submitting}
                      onClick={closeStatusModal}
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      className="cdm-btn-confirm"
                      disabled={submitting}
                      onClick={saveSellerStatus}
                    >
                      <CheckIcon />
                      <span>{submitting ? 'Salvando...' : 'Salvar status'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}

/** Avaliações recebidas pela loja — exibe média, notas por critério e comentários dos compradores. */
function SellerReviewsPanel({ seller, onOpenSales }: { seller: Seller; onOpenSales: () => void }) {
  const [items, setItems] = useState<Review[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .sellerReviews(seller.id, page)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setPages(res.pages);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [seller.id, page]);

  const criteria = [
    { label: 'Eficiência no envio', value: seller.shippingRatingAvg },
    { label: 'Embalagem', value: seller.packagingRatingAvg },
    { label: 'Exatidão do envio', value: seller.accuracyRatingAvg },
  ];

  return (
    <section className="panel card seller-reviews-panel" aria-label="Avaliações da loja">
      <header className="srp-head">
        <span className="srp-kicker">
          <StarIcon filled /> Reputação da loja
        </span>
        <div className="srp-title-row">
          <h3>Avaliações da loja</h3>
          <span className="srp-count">{total}</span>
        </div>
        <p className="srp-subtitle">
          {seller.ratingCount > 0
            ? `Baseado em ${seller.ratingCount} avaliaç${seller.ratingCount === 1 ? 'ão verificada' : 'ões verificadas'} de compradores.`
            : 'Quando um pedido for marcado como entregue, o comprador recebe uma notificação para avaliar sua loja.'}
        </p>
      </header>

      {seller.ratingCount > 0 && (
        <div className="srp-score-banner">
          <div className="srp-score-main">
            <div className="srp-score-number">
              <strong>{seller.ratingAvg.toFixed(1)}</strong>
              <span>/ 5</span>
            </div>
            <StarDisplay value={seller.ratingAvg} size={18} />
          </div>

          {seller.detailedRatingCount > 0 && (
            <div className="srp-criteria-grid">
              {criteria.map((c) => (
                <div key={c.label} className="srp-criterion-card">
                  <span className="srp-criterion-label">{c.label}</span>
                  <div className="srp-criterion-stars">
                    <StarDisplay value={c.value} size={13} />
                    <strong>{c.value.toFixed(1)}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="srp-loading" role="status" aria-live="polite">
          <span className="srp-loading-dot" aria-hidden="true" />
          <span>Carregando avaliações…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="srp-empty">
          <div className="srp-empty-badge" aria-hidden="true">
            <span className="srp-empty-glow" />
            <span className="srp-empty-icon"><StarIcon filled /></span>
          </div>
          <h4>Sua reputação começa na primeira entrega</h4>
          <p>
            Nenhuma avaliação recebida ainda. Marque seus pedidos concluídos como entregues na aba{' '}
            <strong>Vendas</strong> para liberar a avaliação aos compradores.
          </p>
          <div className="srp-empty-pillars" aria-label="Critérios avaliados">
            {criteria.map((c) => (
              <span key={c.label} className="srp-pillar-pill">
                <CheckIcon /> {c.label}
              </span>
            ))}
          </div>
          <button type="button" className="btn btn-blue btn-sm srp-empty-cta" onClick={onOpenSales}>
            <BarChartIcon /> Ir para Vendas
          </button>
        </div>
      ) : (
        <>
          <div className="srp-list">
            {items.map((r) => (
              <article key={r.id} className="srp-review-card">
                <div className="srp-review-top">
                  <StarDisplay value={r.stars} size={14} />
                  <strong>{r.buyerName}</strong>
                  <span className="srp-review-date">{new Date(r.createdAt).toLocaleDateString('pt-BR')}</span>
                </div>
                {r.shippingStars && r.packagingStars && r.accuracyStars && (
                  <div className="srp-review-metrics">
                    <span className="srp-metric-chip">Envio <strong>{r.shippingStars}/5</strong></span>
                    <span className="srp-metric-chip">Embalagem <strong>{r.packagingStars}/5</strong></span>
                    <span className="srp-metric-chip">Exatidão <strong>{r.accuracyStars}/5</strong></span>
                  </div>
                )}
                {r.comment && <p className="srp-review-comment">&ldquo;{r.comment}&rdquo;</p>}
              </article>
            ))}
          </div>

          {pages > 1 && (
            <div className="myp-pagination srp-pagination">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </button>
              <span className="muted">Página {page} de {pages}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
              >
                Próxima
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Dados da loja: nome (nasce igual ao da conta) + WhatsApp de atendimento liberado ao comprador após o pagamento. */
function StoreNamePanel({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [name, setName] = useState(seller.name);
  const [whatsapp, setWhatsapp] = useState(seller.whatsapp ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<{ name: string; whatsapp: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const updated = await api.updateMySeller({ name: name.trim(), whatsapp: whatsapp.trim() });
      setName(updated.name);
      setWhatsapp(updated.whatsapp ?? '');
      onSaved(updated);
      setSavedSnapshot({ name: updated.name, whatsapp: updated.whatsapp ?? '' });
      setSavedModalOpen(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar os dados da loja.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel store-name-panel">
      <div className="panel-head centered"><h3>Dados da loja</h3></div>
      <p className="muted small">Nome exibido na vitrine e WhatsApp liberado ao comprador após o pagamento.</p>
      <form onSubmit={submit} className="form seller-form">
        <div className="form-grid">
          <label>
            Nome da loja
            <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            WhatsApp (com DDD)
            <input type="tel" maxLength={30} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(73) 99999-8888" />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-blue" disabled={busy || !name.trim()}>{busy ? 'Salvando...' : 'Salvar dados da loja'}</button>
      </form>

      <SaveSuccessModal
        open={savedModalOpen}
        onClose={() => setSavedModalOpen(false)}
        kicker="DADOS ATUALIZADOS"
        title="Dados da loja salvos!"
        subtitle="As informações da sua vitrine e o WhatsApp de atendimento já estão ativos."
        detail={
          savedSnapshot ? (
            <>
              <strong>{savedSnapshot.name}</strong>
              {savedSnapshot.whatsapp && (
                <span className="muted small">WhatsApp: {savedSnapshot.whatsapp}</span>
              )}
            </>
          ) : undefined
        }
      />
    </div>
  );
}

/** Ícone de "i" que mostra um texto de apoio num balão — no hover/foco (mouse/teclado) e no
 * toque (clique alterna, já que celular não tem hover). Pensado pra tirar texto explicativo
 * grande de dentro de um card pequeno sem perder a explicação. */
function InfoTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-tooltip">
      <button
        type="button"
        className="info-tooltip-btn"
        aria-label="Mais informações"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
      >
        <InfoIcon />
      </button>
      <span className={`info-tooltip-bubble${open ? ' open' : ''}`} role="tooltip">{text}</span>
    </span>
  );
}

const PIX_KEY_PLACEHOLDER: Record<PixKeyType, string> = {
  cpf: '000.000.000-00',
  cnpj: '00.000.000/0000-00',
  email: 'seuemail@exemplo.com',
  phone: '(73) 99999-8888 (com DDD)',
  random: 'Chave aleatória (UUID)',
};

/** Painel separado do resto do dashboard: é o que o checkout usa pra gerar o QR Pix do vendedor. */
function PixSettingsPanel({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [pixKey, setPixKey] = useState(seller.pixKey);
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>(seller.pixKeyType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateMySeller({ pixKey: pixKey.trim(), pixKeyType });
      setPixKey(updated.pixKey);
      setPixKeyType(updated.pixKeyType);
      onSaved(updated);
      setNotice('Chave Pix salva.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar a chave Pix.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel pix-settings-panel">
      <div className="panel-head centered">
        <h3>
          Recebimento via Pix
          <InfoTooltip text="Pra carta avulsa, usamos essa chave só pra gerar o QR Code de cobrança — o dinheiro cai direto na sua conta, a plataforma não participa. Já em produto lacrado e deck, é também pra essa chave que mandamos o Pix quando você solicita um saque do saldo liberado." />
        </h3>
      </div>
      <form onSubmit={submit} className="form seller-form">
        <div className="form-grid">
          <label>
            Tipo de chave
            <select value={pixKeyType} onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}>
              {(Object.keys(PIX_KEY_TYPE_LABEL) as PixKeyType[]).map((t) => <option key={t} value={t}>{PIX_KEY_TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          <label>
            Chave Pix
            <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} placeholder={PIX_KEY_PLACEHOLDER[pixKeyType]} />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-blue" disabled={busy}>{busy ? 'Salvando...' : 'Salvar chave Pix'}</button>
      </form>
      <SaveSuccessModal
        open={Boolean(notice)}
        onClose={() => setNotice('')}
        kicker="PIX ATUALIZADO"
        title="Chave Pix salva!"
        subtitle="Sua chave Pix já está ativa para os próximos pagamentos e saques."
        detail={
          pixKey ? (
            <>
              <strong>{PIX_KEY_TYPE_LABEL[pixKeyType]}</strong>
              <span className="muted small">{pixKey}</span>
            </>
          ) : undefined
        }
      />
    </div>
  );
}

/** Modal de criar/editar anúncio: busca a carta oficial (nome, coleção, raridade e imagem vêm
 * prontos, só falta preço/estoque/descrição) ou, pra produto lacrado, sobe uma foto própria. */
function SellerProductModal({
  product,
  seller,
  onSaved,
  onClose,
}: {
  product: Product | null;
  seller: Seller;
  onSaved: (p: Product) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<SellerProductInput>(() =>
    product
      ? {
          name: product.name, description: product.description, price: product.price, category: product.category,
          type: product.type, condition: product.condition, rarity: product.rarity, setName: product.setName,
          cardNumber: product.cardNumber, imageUrl: product.imageUrl, imageZoomUrl: product.imageZoomUrl,
          gallery: product.gallery ?? [],
          catalogRef: product.catalogRef, stock: product.stock,
          cardLanguage: product.cardLanguage, variant: product.variant || 'normal', game: product.game || 'pokemon',
          deckFormat: product.deckFormat || 'Standard',
          deckSourceUrl: product.deckSourceUrl || '',
          deckItems: product.deckItems ?? [],
        }
      : {
          name: '', description: '', price: 0, category: 'single', type: 'colorless', condition: 'NM', rarity: 'common',
          setName: '', cardNumber: '', imageUrl: '', imageZoomUrl: '', gallery: [], catalogRef: '', stock: 1,
          cardLanguage: '', variant: 'normal', game: 'pokemon',
          deckFormat: 'Standard', deckSourceUrl: '', deckItems: [],
        },
  );
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const kind = kindOf(form.category);
  const set = <K extends keyof SellerProductInput>(key: K, value: SellerProductInput[K]) => setForm((f) => ({ ...f, [key]: value }));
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

  // Nome do produto decide a categoria sozinho (o vendedor pode trocar depois): só se aplica
  // em "produto lacrado" — em "deck" a categoria já é fixa.
  const pickCatalog = (p: CatalogHit) => {
    setForm((f) => ({
      ...f,
      name: p.name,
      setName: p.setName,
      imageUrl: p.imageUrl,
      imageZoomUrl: p.imageZoomUrl || p.imageUrl,
      catalogRef: `sealed:${p.id}`,
      category: kind === 'produto' ? guessSealedCategory(p.name) : f.category,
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
      setError(err instanceof ApiError ? err.message : 'Não foi possível enviar a imagem.');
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
      const saved = product ? await api.updateProduct(product.id, form) : await api.createProduct(form);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar o anúncio.');
    } finally {
      setBusy(false);
    }
  };

  const heroTitle = product ? 'Editar anúncio' : 'Novo anúncio';
  const heroSub = {
    single: 'Carta avulsa: busque a carta oficial ou preencha à mão.',
    deck: 'Importe direto do MYP por link, cole sua decklist ou monte carta a carta.',
    set: 'Selecione a coleção oficial de Pokémon para vender o set completo.',
    produto: 'Busque o booster, box ou acessório pelo nome ou preencha à mão.',
  }[kind];

  return (
    <Modal labelledBy="seller-product-modal-title" onClose={onClose} wide panelClassName="modal-tone-blue seller-product-modal-panel">
      <form className="admin-form" onSubmit={submit}>
        <ModalHero titleId="seller-product-modal-title" tone="blue" title={heroTitle} subtitle={heroSub} icon={<TagIcon />} />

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
                    value={`${seller.name} (Sua loja)`}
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
              <label className="admin-field">Versão
                <select value={form.variant ?? 'normal'} onChange={(e) => set('variant', e.target.value)}>
                  {VARIANTS.map((v) => <option key={v} value={v}>{VARIANT_LABEL[v]}</option>)}
                </select>
              </label>
              <label className="admin-field">{GAME_CARD_ATTRIBUTES[form.game || 'pokemon']?.label ?? 'Tipo / Atributo'}
                <select value={form.type} onChange={(e) => set('type', e.target.value)}>
                  {(GAME_CARD_ATTRIBUTES[form.game || 'pokemon']?.values ?? GAME_CARD_ATTRIBUTES.pokemon.values).map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </label>
              <label className="admin-field">Vendedor
                <input
                  type="text"
                  readOnly
                  disabled
                  value={`${seller.name} (Sua loja)`}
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
                value={`${seller.name} (Sua loja)`}
                title="O vendedor do anúncio é a sua própria loja"
              />
            </label>
          )}

          <div className="admin-field wide seller-compact-trio">
            <div className="admin-field">
              <div className="price-label-row">
                <label htmlFor="seller-price">Preço (R$)</label>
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
              <input id="seller-price" type="number" required min={0.01} step="0.01" value={form.price || ''} onChange={(e) => set('price', Number(e.target.value))} />
            </div>
            <label className="admin-field">Estoque
              <input type="number" required min={1} max={9999} step={1} value={form.stock} onChange={(e) => set('stock', Number(e.target.value))} />
            </label>
            <label className="admin-field">Idioma
              <select value={form.cardLanguage ?? ''} onChange={(e) => set('cardLanguage', e.target.value)} aria-label="Idioma">
                {(['', ...LANGUAGES] as (Language | '')[]).map((l) => (
                  <option key={l} value={l} title={LANGUAGE_LABEL[l]}>
                    {l ? l.toUpperCase() : '—'}
                  </option>
                ))}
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
            <textarea rows={4} maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Descreva estado de conservação, sleeves/deck box inclusos, cartas foil ou observações do envio..." />
          </label>
        </div>

        {error && <p className="error seller-modal-error">{error}</p>}
        <div className="modal-actions seller-modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : product ? 'Salvar alterações' : 'Publicar anúncio'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ProductRow({ product, onEdit, onDelete }: { product: Product; onEdit: () => void; onDelete: () => void }) {
  const variantLabel =
    product.category === 'single' && product.variant && product.variant !== 'normal'
      ? VARIANT_LABEL[product.variant as CardVariant] || product.variant
      : '';
  const langLabel =
    product.category === 'single' && product.cardLanguage
      ? LANGUAGE_LABEL[product.cardLanguage as Language] || product.cardLanguage
      : '';

  return (
    <tr>
      <td>
        <span className="mini-thumb">{product.imageUrl ? <img src={product.imageUrl} alt="" /> : <ProductArt category={product.category} type={product.type} />}</span>
        <span style={{ display: 'inline-flex', flexDirection: 'column', gap: '3px', verticalAlign: 'middle' }}>
          <span>{product.name}</span>
          {product.category === 'single' && (
            <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', fontSize: '.76rem' }}>
              {product.setName && <span className="muted">{product.setName}</span>}
              {product.cardNumber && <span className="muted">#{product.cardNumber}</span>}
              {product.condition && <span className="myp-badge">{product.condition}</span>}
              {langLabel && <span className="myp-badge">{langLabel}</span>}
              {variantLabel && <span className="myp-badge myp-badge-variant">{variantLabel}</span>}
            </span>
          )}
        </span>
      </td>
      <td data-label="Preço">{brl(product.price)}</td>
      <td data-label="Estoque">{product.stock}</td>
      <td data-label="Vendidos">{product.soldCount}</td>
      <td data-label="Status"><span className={`pill ${product.status}`}>{product.status}</span></td>
      <td className="row-actions">
        <button type="button" className="icon-btn" onClick={onEdit} aria-label={`Editar ${product.name}`}><EditIcon /></button>
        <button type="button" className="icon-btn" onClick={onDelete} aria-label={`Excluir ${product.name}`}><TrashIcon /></button>
      </td>
    </tr>
  );
}

function MercadoPagoConnectPanel() {
  const [status, setStatus] = useState<{
    oauthAvailable: boolean;
    connected: boolean;
    mpUserId: string;
    connectedAt: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = () => {
    api.mpOAuthStatus()
      .then((res) => setStatus(res))
      .catch(() => setStatus({ oauthAvailable: false, connected: false, mpUserId: '', connectedAt: null }));
  };

  useEffect(() => {
    loadStatus();
    const params = new URLSearchParams(window.location.search);
    const mp = params.get('mp');
    if (mp) {
      if (mp === 'connected') {
        setFeedback({ type: 'ok', text: 'Conta Mercado Pago conectada! Seus pedidos agora recebem pagamento automático direto na sua conta.' });
      } else if (mp === 'cancelled') {
        setFeedback({ type: 'err', text: 'Conexão com o Mercado Pago cancelada. Você pode tentar novamente quando quiser.' });
      } else {
        setFeedback({ type: 'err', text: 'Não foi possível concluir a conexão com o Mercado Pago. Tente novamente.' });
      }
      params.delete('mp');
      const nextSearch = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
    }
  }, []);

  const connect = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const { url } = await api.mpOAuthStart();
      window.location.href = url;
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Não foi possível iniciar a conexão com o Mercado Pago.' });
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await api.mpOAuthDisconnect();
      setFeedback({ type: 'ok', text: 'Conta Mercado Pago desconectada. Suas vendas avulsas voltam para Pix direto.' });
      loadStatus();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Não foi possível desconectar.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="mp-connect-card" className="panel card seller-mp-panel" aria-label="Recebimento automático via Mercado Pago">
      <div className="seller-mp-head">
        <span className="seller-mp-kicker">Recebimento automático</span>
        <h3>Mercado Pago na sua conta</h3>
        <p className="muted small">
          Conecte sua conta Mercado Pago em 1 clique. O dinheiro cai <strong>direto na sua conta</strong> (sem retenção na plataforma) e o estoque baixa automaticamente assim que o comprador paga.
        </p>
      </div>

      {status === null ? (
        <p className="muted small center">Verificando conexão...</p>
      ) : status.connected ? (
        <div className="seller-mp-connected">
          <span className="pill ativo">✓ Mercado Pago conectado</span>
          {status.connectedAt && (
            <small className="muted">
              Conectado em {new Date(status.connectedAt).toLocaleDateString('pt-BR')}
              {status.mpUserId ? ` · Conta #${status.mpUserId}` : ''}
            </small>
          )}
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            disabled={busy}
            onClick={disconnect}
          >
            {busy ? 'Desconectando...' : 'Desconectar Mercado Pago'}
          </button>
        </div>
      ) : (
        <div className="seller-mp-actions">
          <button
            type="button"
            className="btn btn-blue seller-mp-connect-btn"
            disabled={busy || !status.oauthAvailable}
            onClick={connect}
          >
            {busy ? 'Redirecionando...' : 'Conectar minha conta Mercado Pago'}
          </button>
          <small className="muted seller-mp-note">
            {status.oauthAvailable
              ? 'Taxas padrão do Mercado Pago aplicáveis na sua conta (Pix ~0,99% / Cartão). Prefere 0% com confirmação manual? Basta manter desconectado.'
              : 'Conexão OAuth temporariamente indisponível no servidor.'}
          </small>
        </div>
      )}

      {feedback && (
        <p className={feedback.type === 'ok' ? 'seller-mp-feedback is-ok' : 'error small center'}>
          {feedback.text}
        </p>
      )}
    </section>
  );
}

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function SellerDashboard() {
  const [seller, setSeller] = useState<Seller | null | 'none'>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [setFullPageEditorOpen, setSetFullPageEditorOpen] = useState(false);
  const [editingSetProduct, setEditingSetProduct] = useState<Product | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'anuncios' | 'vendas' | 'myp'>('dashboard');
  const [salesData, setSalesData] = useState<SellerOrdersResponse | null>(null);
  const [salesPage, setSalesPage] = useState(1);
  const [salesStatusFilter, setSalesStatusFilter] = useState<'all' | OrderStatus>('all');
  const [salesLoading, setSalesLoading] = useState(false);
  const salesCacheRef = useRef<Map<string, SellerOrdersResponse>>(new Map());
  const salesReqSeqRef = useRef(0);
  const [mypSummary, setMypSummary] = useState<MypArchiveSummary | null>(null);
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Busca, filtros e paginação da aba "Meus anúncios"
  const [productSearch, setProductSearch] = useState('');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | Product['status']>('all');
  const [productVariantFilter, setProductVariantFilter] = useState<'' | CardVariant>('');
  const [productsPage, setProductsPage] = useState(1);
  const PRODUCTS_PER_PAGE = 25;

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productStatusFilter !== 'all' && p.status !== productStatusFilter) return false;
      if (productVariantFilter) {
        const pVar = (p.variant || 'normal') as CardVariant;
        if (p.category !== 'single' || pVar !== productVariantFilter) return false;
      }
      if (!q) return true;
      const varLabel = (VARIANT_LABEL[(p.variant || 'normal') as CardVariant] || '').toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.setName || '').toLowerCase().includes(q) ||
        (p.cardNumber || '').toLowerCase().includes(q) ||
        varLabel.includes(q)
      );
    });
  }, [products, productSearch, productStatusFilter, productVariantFilter]);

  const productsTotalPages = Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE));
  const safeProductsPage = Math.min(productsPage, productsTotalPages);
  const pagedProducts = useMemo(() => {
    const start = (safeProductsPage - 1) * PRODUCTS_PER_PAGE;
    return filteredProducts.slice(start, start + PRODUCTS_PER_PAGE);
  }, [filteredProducts, safeProductsPage]);

  const loadSales = (page = salesPage, status = salesStatusFilter, opts?: { force?: boolean }) => {
    const cacheKey = `${status}:${page}`;
    const seq = ++salesReqSeqRef.current;

    if (!opts?.force) {
      const cached = salesCacheRef.current.get(cacheKey);
      if (cached) {
        setSalesData(cached);
        setSalesPage(cached.pagination.page);
        setSalesLoading(false);
      } else if (status !== 'all' && page === 1) {
        const allCached = salesCacheRef.current.get('all:1');
        if (allCached && allCached.pagination.totalPages === 1) {
          const filtered = allCached.orders.filter((o) => o.status === status);
          const optimistic: SellerOrdersResponse = {
            orders: filtered,
            pagination: { page: 1, limit: allCached.pagination.limit, total: filtered.length, totalPages: 1 },
            stats: allCached.stats,
          };
          setSalesData(optimistic);
          setSalesPage(1);
          setSalesLoading(false);
        } else {
          setSalesLoading(true);
        }
      } else {
        setSalesLoading(true);
      }
    } else {
      salesCacheRef.current.clear();
      setSalesLoading(salesData === null);
    }

    api
      .mySales(page, 10, status)
      .then((res) => {
        salesCacheRef.current.set(`${status}:${res.pagination.page}`, res);
        if (seq !== salesReqSeqRef.current) return;
        setSalesData(res);
        setSalesPage(res.pagination.page);
      })
      .catch(() => {
        if (seq !== salesReqSeqRef.current) return;
        if (!salesCacheRef.current.has(cacheKey)) {
          setSalesData({
            orders: [],
            pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
            stats: {
              validCount: 0,
              totalSalesValue: 0,
              paidSalesValue: 0,
              pendingSalesValue: 0,
              pendingActionCount: 0,
              totalOrders: 0,
              byStatus: { pendente: 0, confirmado: 0, a_caminho: 0, entregue: 0, cancelado: 0 },
            },
          });
        }
      })
      .finally(() => {
        if (seq === salesReqSeqRef.current) setSalesLoading(false);
      });
  };

  const load = (forceSales = false) => {
    api.mySeller().then(setSeller).catch(() => setSeller('none'));
    api.myProducts().then(setProducts).catch(() => undefined);
    loadSales(salesPage, salesStatusFilter, { force: forceSales });
    api.mypImportArchive({ limit: 1 }).then((r) => setMypSummary(r.summary)).catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, []);

  if (seller === 'none') {
    return (
      <section className="section">
        <PageTitle icon={<ShopIcon />} title="Minha loja" subtitle="Abra sua loja pra começar a vender." backTo="/perfil" />
        <div className="center empty-state">
          <span className="empty-icon"><ShopIcon /></span>
          <h1>Você ainda não tem uma loja</h1>
          <p className="muted">Abra sua loja para começar a anunciar cartas, boosters e boxes.</p>
          <Link to="/vender" className="btn btn-gold">Abrir minha loja</Link>
        </div>
      </section>
    );
  }
  if (seller === null) return <p className="empty">Carregando...</p>;

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletingProduct(true);
    setDeleteError('');
    try {
      const res = await api.deleteProduct(target.id);
      setDeleteTarget(null);
      if (res.archived) {
        setNotice(`"${target.name}" possui histórico de vendas e foi desativado/arquivado.`);
        setProducts((prev) => prev.map((p) => (p.id === target.id ? { ...p, status: 'inativo' } : p)));
      } else {
        setNotice(`"${target.name}" foi excluído com sucesso.`);
        setProducts((prev) => prev.filter((p) => p.id !== target.id));
      }
      load();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Não foi possível excluir o anúncio.');
    } finally {
      setDeletingProduct(false);
    }
  };

  const active = products.filter((p) => p.status === 'ativo').length;
  const pending = products.filter((p) => p.status === 'pendente').length;
  const sold = products.reduce((n, p) => n + p.soldCount, 0);
  const salesStats = salesData?.stats;
  const validSalesCount = salesStats?.validCount ?? 0;
  const totalSalesValue = salesStats?.totalSalesValue ?? 0;
  const paidSalesValue = salesStats?.paidSalesValue ?? 0;
  const pendingSalesValue = salesStats?.pendingSalesValue ?? 0;
  const pendingSalesActionCount = salesStats?.pendingActionCount ?? 0;
  const salesCount = salesStats?.totalOrders ?? salesData?.pagination.total ?? 0;

  return (
    <section className="section">
      <PageTitle
        icon={<ShopIcon />}
        title="Painel de Vendedor"
        subtitle={`Loja: ${seller.name} · ${seller.city}`}
        backTo="/perfil"
        right={<SellerLogo seller={seller} onSaved={setSeller} />}
      />

      {!seller.isOfficial && !seller.mpConnected && (
        <button
          type="button"
          className="lugia-mp-callout is-interactive is-in-header"
          onClick={() => {
            setActiveTab('dashboard');
            window.setTimeout(() => {
              const el = document.getElementById('mp-connect-card');
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.classList.remove('is-highlighted');
                void el.offsetWidth;
                el.classList.add('is-highlighted');
              }
            }, 60);
          }}
        >
          <div className="lugia-mp-avatar-wrap" aria-hidden="true">
            <span className="lugia-mp-ring" />
            <img src="/logo.webp" alt="" className="lugia-mp-avatar" decoding="async" />
          </div>
          <div className="lugia-mp-bubble">
            <span className="lugia-mp-pill">✦ Novidade</span>
            <strong>Conecte seu Mercado Pago e receba direto na sua conta!</strong>
            <p>
              Clique aqui para ativar em 1 passo — dinheiro direto na sua conta e baixa automática do estoque.
            </p>
          </div>
          <span className="lugia-mp-cta" aria-hidden="true">Conectar MP →</span>
        </button>
      )}

      {/* Abas centralizadas do painel: Dashboard, páginas dedicadas e ações de criação */}
      <nav className="seller-dash-tabs" aria-label="Navegação do vendedor">
        <button
          type="button"
          className={`seller-dash-tab ${activeTab === 'dashboard' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('dashboard')}
          aria-current={activeTab === 'dashboard' ? 'page' : undefined}
        >
          <HomeIcon /> Dashboard
        </button>

        <button
          type="button"
          className={`seller-dash-tab ${activeTab === 'anuncios' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('anuncios')}
          aria-current={activeTab === 'anuncios' ? 'page' : undefined}
        >
          <CardsIcon /> Meus anúncios <span className="seller-tab-count">({products.length})</span>
        </button>

        <button
          type="button"
          className={`seller-dash-tab ${activeTab === 'vendas' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('vendas')}
          aria-current={activeTab === 'vendas' ? 'page' : undefined}
          title="Ver pedidos recebidos, confirmações de Pix e valor em vendas"
        >
          <BarChartIcon /> Vendas <span className="seller-tab-count">({salesCount})</span>
          {pendingSalesActionCount > 0 && (
            <span className="myp-nav-badge" title={`${pendingSalesActionCount} venda(s) precisando de ação`}>
              {pendingSalesActionCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`seller-dash-tab ${activeTab === 'myp' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('myp')}
          aria-current={activeTab === 'myp' ? 'page' : undefined}
          title="Importar e conferir cartas arquivadas da sua loja no MYP Cards antes de publicar"
        >
          <ShopIcon /> Importar do MYP
          {mypSummary && (mypSummary.arquivado + mypSummary.alterado + mypSummary.removido_myp) > 0 && (
            <span className="myp-nav-badge">
              {mypSummary.arquivado + mypSummary.alterado + mypSummary.removido_myp}
            </span>
          )}
        </button>

        <button
          type="button"
          className="seller-dash-tab"
          onClick={() => setEditing('new')}
        >
          <PlusIcon /> Novo anúncio
        </button>

        <button
          type="button"
          className="seller-dash-tab"
          onClick={() => {
            setEditingSetProduct(null);
            setSetFullPageEditorOpen(true);
          }}
          title="Cadastrar um set completo oficial como produto único para venda"
        >
          <TagIcon /> Vender set completo
        </button>
      </nav>

      {activeTab === 'dashboard' && (
        <>
          <div className="stats seller-stats">
            <div
              className="stat is-clickable"
              onClick={() => setActiveTab('anuncios')}
              title="Clique para ver seus produtos"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveTab('anuncios');
                }
              }}
            >
              <span className="stat-head">Produtos ativos</span>
              <strong>{active}</strong>
            </div>
            <div className="stat"><span className="stat-head">Aguardando aprovação</span><strong>{pending}</strong></div>
            <div
              className="stat stat-sales is-clickable"
              onClick={() => setActiveTab('vendas')}
              title="Clique para abrir a aba Vendas"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveTab('vendas');
                }
              }}
            >
              <span className="stat-head">Valor em vendas</span>
              <strong>{salesData === null ? '—' : brl(totalSalesValue)}</strong>
              {salesData !== null && (
                <small className="muted">
                  {validSalesCount === 0
                    ? 'Nenhuma venda ainda'
                    : paidSalesValue > 0 && pendingSalesValue > 0
                      ? `${brl(paidSalesValue)} pago · ${brl(pendingSalesValue)} pendente`
                      : pendingSalesValue > 0
                        ? `${brl(pendingSalesValue)} aguardando Pix`
                        : `${validSalesCount} ${validSalesCount === 1 ? 'venda paga' : 'vendas pagas'}`}
                </small>
              )}
            </div>
            <div className="stat"><span className="stat-head">Unidades vendidas</span><strong>{sold}</strong></div>
            <div className="stat">
              <span className="stat-head">Sua nota</span>
              <strong>{seller.ratingCount > 0 ? seller.ratingAvg.toFixed(1) : '—'}</strong>
              {seller.ratingCount > 0 && <small className="muted">{seller.ratingCount} avaliaç{seller.ratingCount === 1 ? 'ão' : 'ões'}</small>}
            </div>
          </div>

          <div className="seller-dash">
            <div className="seller-dash-row">
              {!seller.isOfficial && (
                <div className="seller-dash-col">
                  <CommissionPanel seller={seller} />
                  <MercadoPagoConnectPanel />
                </div>
              )}
              <div className="seller-dash-col">
                <StoreNamePanel seller={seller} onSaved={setSeller} />
                <PixSettingsPanel seller={seller} onSaved={setSeller} />
                <MypStoreConfigCard
                  seller={seller}
                  summary={mypSummary}
                  onOpenPanel={() => {
                    setActiveTab('myp');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </div>
            </div>
            <SellerReviewsPanel
              seller={seller}
              onOpenSales={() => {
                setActiveTab('vendas');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        </>
      )}

      {activeTab === 'myp' && (
        <div className="seller-dash">
          <MypStoreImportPanel
            seller={seller}
            onProductsChanged={load}
            onSummaryChanged={(summary, mypUsername) => {
              setMypSummary(summary);
              setSeller((prev) =>
                prev && prev !== 'none' && (prev.mypUsername ?? null) !== mypUsername
                  ? { ...prev, mypUsername }
                  : prev,
              );
            }}
            onClose={() => setActiveTab('dashboard')}
          />
        </div>
      )}

      {activeTab === 'anuncios' && (
        <div className="seller-dash">
          <div className="panel seller-my-products-panel">
            <div className="panel-head centered seller-sales-head">
              <h3>
                Meus anúncios ({filteredProducts.length}
                {filteredProducts.length !== products.length ? ` de ${products.length}` : ''})
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm seller-panel-close"
                onClick={() => setActiveTab('dashboard')}
                title="Voltar ao Dashboard"
                aria-label="Voltar ao Dashboard"
              >
                ✕ Fechar
              </button>
            </div>
            <SaveSuccessModal
              open={Boolean(notice)}
              onClose={() => setNotice('')}
              kicker="ALTERAÇÃO SALVA"
              title="Tudo certo!"
              subtitle={notice}
            />

            <div
              className="myp-toolbar-filters"
              style={{ justifyContent: 'center', margin: '0 0 14px', flexWrap: 'wrap' }}
            >
              <input
                type="search"
                className="myp-search-input"
                value={productSearch}
                onChange={(e) => {
                  setProductSearch(e.target.value);
                  setProductsPage(1);
                }}
                placeholder="Buscar carta, coleção, número ou versão (ex: foil, reverse)..."
                aria-label="Buscar em Meus anúncios"
              />
              <select
                className="myp-game-select"
                value={productStatusFilter}
                onChange={(e) => {
                  setProductStatusFilter(e.target.value as 'all' | Product['status']);
                  setProductsPage(1);
                }}
                aria-label="Filtrar por status"
              >
                <option value="all">Todos os status ({products.length})</option>
                <option value="ativo">Ativos ({active})</option>
                <option value="inativo">Inativos ({products.filter((p) => p.status === 'inativo').length})</option>
                <option value="pendente">Pendentes ({pending})</option>
              </select>
              <select
                className="myp-game-select"
                value={productVariantFilter}
                onChange={(e) => {
                  setProductVariantFilter(e.target.value as '' | CardVariant);
                  setProductsPage(1);
                }}
                aria-label="Filtrar por versão da carta"
              >
                <option value="">Todas as versões</option>
                {VARIANTS.map((v) => (
                  <option key={v} value={v}>
                    {VARIANT_LABEL[v]}
                  </option>
                ))}
              </select>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Produto</th><th>Preço</th><th>Estoque</th><th>Vendidos</th><th>Status</th><th>Ação</th></tr>
                </thead>
                <tbody>
                  {pagedProducts.map((p) => (
                    <ProductRow
                      key={p.id}
                      product={p}
                      onEdit={() => {
                        if (p.category === 'set') {
                          setEditingSetProduct(p);
                          setSetFullPageEditorOpen(true);
                        } else {
                          setEditing(p);
                        }
                      }}
                      onDelete={() => {
                        setDeleteError('');
                        setDeleteTarget(p);
                      }}
                    />
                  ))}
                  {pagedProducts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty">
                        {products.length === 0
                          ? 'Nenhum anúncio ainda.'
                          : 'Nenhum anúncio encontrado com os filtros atuais.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {productsTotalPages > 1 && (
              <div className="myp-pagination">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={safeProductsPage <= 1}
                  onClick={() => {
                    setProductsPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  Anterior
                </button>
                <span className="muted">
                  Página {safeProductsPage} de {productsTotalPages} ({filteredProducts.length} anúncios)
                </span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={safeProductsPage >= productsTotalPages}
                  onClick={() => {
                    setProductsPage((p) => Math.min(productsTotalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  Próxima
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'vendas' && (
        <div className="seller-dash">
          <SalesPanel
            data={salesData}
            loading={salesLoading}
            statusFilter={salesStatusFilter}
            onStatusFilterChange={(nextStatus) => {
              setSalesStatusFilter(nextStatus);
              setSalesPage(1);
              loadSales(1, nextStatus);
            }}
            onPageChange={(nextPage) => {
              loadSales(nextPage, salesStatusFilter);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onChanged={() => load(true)}
            onClose={() => setActiveTab('dashboard')}
          />
        </div>
      )}

      {deleteTarget && (
        <Modal
          labelledBy="confirm-delete-product-title"
          onClose={() => {
            if (!deletingProduct) {
              setDeleteTarget(null);
              setDeleteError('');
            }
          }}
          panelClassName="modal-tone-violet"
        >
          <div className="admin-form">
            <ModalHero
              titleId="confirm-delete-product-title"
              tone="violet"
              title="Excluir anúncio?"
              subtitle={`"${deleteTarget.name}" será removido da sua loja. Se já tiver histórico de vendas, ele será apenas desativado.`}
              icon={<TrashIcon />}
            />
            {deleteError && <p className="error">{deleteError}</p>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                disabled={deletingProduct}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingProduct}
                onClick={confirmDelete}
              >
                {deletingProduct ? 'Excluindo…' : 'Excluir anúncio'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {editing && (
        <SellerProductModal
          product={editing === 'new' ? null : editing}
          seller={seller}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            const isNew = editing === 'new';
            setEditing(null);
            load();
            setActiveTab('anuncios');
            if (!isNew) setNotice(`"${saved.name}" atualizado.`);
            else setNotice(saved.status === 'pendente' ? `"${saved.name}" enviado para aprovação.` : `"${saved.name}" publicado.`);
          }}
        />
      )}

      {setFullPageEditorOpen && (
        <SetFullPageEditor
          initialProduct={editingSetProduct}
          isAdmin={false}
          onClose={() => {
            setSetFullPageEditorOpen(false);
            setEditingSetProduct(null);
          }}
          onSaved={(saved, extraCount, skippedNoPhotoCount) => {
            setSetFullPageEditorOpen(false);
            setEditingSetProduct(null);
            load();
            setActiveTab('anuncios');
            if (saved === null) {
              const skippedMsg = skippedNoPhotoCount && skippedNoPhotoCount > 0
                ? ` ${skippedNoPhotoCount} carta(s) não foram publicadas (sem foto confirmada no catálogo oficial ou erro ao publicar).`
                : '';
              setNotice(`${extraCount ?? 0} carta(s) avulsa(s) publicada(s) com sucesso!${skippedMsg}`);
              return;
            }
            const extraMsg = extraCount && extraCount > 0 ? ` E ${extraCount} carta(s) repetida(s) foram anunciadas como avulsa(s) na sua loja.` : '';
            const skippedMsg =
              skippedNoPhotoCount && skippedNoPhotoCount > 0
                ? ` ${skippedNoPhotoCount} carta(s) excedente(s) não foram anunciadas automaticamente por falta de foto confirmada no catálogo oficial — cadastre-as à mão (busca de carta) se quiser vendê-las avulsas.`
                : '';
            setNotice(
              extraMsg || skippedMsg
                ? `"${saved.name}" publicado com sucesso!${extraMsg}${skippedMsg}`
                : saved.status === 'pendente'
                ? `"${saved.name}" enviado para aprovação.`
                : `"${saved.name}" publicado com sucesso.`
            );
          }}
        />
      )}
    </section>
  );
}
