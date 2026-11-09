import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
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
  type BulkCreateResult,
  type CardHit,
  type CardType,
  type CardVariant,
  type Category,
  type CatalogHit,
  type Condition,
  type Language,
  type PaymentStatus,
  type PixKeyType,
  type Product,
  type Rarity,
  RARITY_CLASS,
  type Seller,
  type SellerCommission,
  type SellerOrder,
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
import SetPicker from '../components/SetPicker';
import SetItemsEditor from '../components/SetItemsEditor';
import SetFullPageEditor from '../components/SetFullPageEditor';
import ImageZoom from '../components/ImageZoom';
import Modal from '../components/Modal';
import ModalHero from '../components/ModalHero';
import { CloseIcon, EditIcon, GridIcon, InfoIcon, PlusIcon, ShopIcon, TagIcon, TrashIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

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
type ProductKind = 'single' | 'deck' | 'set' | 'produto';
const KIND_TABS: { id: ProductKind; label: string }[] = [
  { id: 'single', label: 'Carta avulsa' },
  { id: 'deck', label: 'Deck' },
  { id: 'set', label: 'Set Completo' },
  { id: 'produto', label: 'Produto lacrado' },
];
const SEALED_CATEGORIES: { id: Category; label: string }[] = [
  { id: 'booster', label: 'Booster' },
  { id: 'box', label: 'TCG Box' },
  { id: 'acessorio', label: 'Acessório' },
];
const kindOf = (c: Category): ProductKind => (c === 'single' || c === 'deck' || c === 'set' ? c : 'produto');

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

  return (
    <div className="panel">
      <div className="panel-head centered"><h3>Comissão e saldo</h3></div>
      <p className="muted small">Taxa só em produto lacrado e deck — carta avulsa nunca paga comissão.</p>
      <div className="stats">
        <div className="stat"><span className="stat-head">Sua taxa atual</span><strong>{(info.ratePercent * 100).toFixed(0)}%</strong></div>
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
          {notice && <p className="success">{notice}</p>}
          <button className="btn btn-blue" disabled={busy || info.balanceAvailable <= 0}>{busy ? 'Enviando...' : 'Solicitar saque'}</button>
        </form>
      ) : (
        <div className="empty" style={{ marginTop: 14 }}>
          <p>⚠️ <strong>Você ainda não cadastrou uma chave Pix para receber seus saques.</strong></p>
          <p className="muted small">Cadastre sua chave no painel "Recebimento via Pix" logo abaixo para liberar o botão de saque.</p>
        </div>
      )}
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

/** Uma venda precisa da atenção do vendedor em dois casos: Pix direto ainda não confirmado (não
 * tem webhook — só ele mesmo, olhando o extrato, sabe se caiu) ou etiqueta dos Correios pronta
 * mas ainda não levada na agência. Vira um selo "Precisa de ação" no card, sem mudar a ordem (mais
 * recente primeiro continua previsível). */
function needsSellerAction(o: SellerOrder) {
  if (o.group.method === 'pix_direto' && o.group.status === 'pendente') return true;
  if (o.group.trackingCode && !o.group.postedAt) return true;
  return false;
}

/** Pix direto (carta avulsa) cai na própria conta do vendedor — sem webhook pra confirmar
 * automaticamente, então ele mesmo marca como recebido assim que checar o extrato/notificação
 * do banco. Pagamento via Mercado Pago não aparece aqui pra confirmar (isso é automático). */
function SalesPanel() {
  const [orders, setOrders] = useState<SellerOrder[] | null>(null);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const load = () => { api.mySales().then(setOrders).catch(() => undefined); };
  useEffect(load, []);

  const confirm = async (orderId: string) => {
    setBusyId(orderId);
    setError('');
    try {
      await api.confirmPixReceived(orderId);
      load();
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
      await api.confirmPosted(orderId);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível marcar como postado.');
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

  if (!orders || orders.length === 0) return null;

  return (
    <div className="panel">
      <div className="panel-head centered"><h3>Vendas</h3></div>
      {error && <p className="error small">{error}</p>}
      <div className="seller-order-list">
        {orders.map((o) => {
          const action = needsSellerAction(o);
          return (
            <div key={o.id} className={`card seller-order-card${action ? ' needs-action' : ''}`}>
              <div className="seller-order-head">
                <div>
                  <strong>Pedido #{o.orderNumber}</strong>
                  <span className="muted small"> · {new Date(o.createdAt).toLocaleDateString('pt-BR')}</span>
                </div>
                <div className="seller-order-badges">
                  {action && <span className="pill pendente">Precisa de ação</span>}
                  <span className={`pill order-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span>
                </div>
              </div>

              <div className="seller-order-grid">
                <div>
                  <span className="seller-order-label">Comprador</span>
                  <p>{o.buyer?.name ?? '—'}</p>
                  {o.buyer?.phone && <p className="muted small">{o.buyer.phone}</p>}
                </div>
                <div className="seller-order-items-col">
                  <span className="seller-order-label">Itens a enviar ({o.items.reduce((s, it) => s + it.qty, 0)})</span>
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
                </div>
                <div>
                  <span className="seller-order-label">Entrega</span>
                  <p>{o.deliveryRegion}</p>
                  {o.buyer?.address && (
                    <p className="muted small">
                      {o.buyer.address.street}, {o.buyer.address.number}
                      {o.buyer.address.complement && ` – ${o.buyer.address.complement}`}<br />
                      {o.buyer.address.neighborhood} · {o.buyer.address.city}/{o.buyer.address.state} · {o.buyer.address.zip}
                    </p>
                  )}
                </div>
                <div>
                  <span className="seller-order-label">Pagamento</span>
                  <p>{o.group.method === 'mercadopago' ? 'Mercado Pago' : 'Pix direto'} · {brl(o.group.amount)}</p>
                  <span className={`pill ${o.group.status === 'pago' ? 'ativo' : o.group.status === 'falhou' ? 'inativo' : 'pendente'}`}>
                    {PAYMENT_STATUS_LABEL_SELLER[o.group.status]}
                  </span>
                </div>
              </div>

              {o.notes && <p className="seller-order-notes"><strong>Observação do comprador:</strong> {o.notes}</p>}

              {(o.group.method === 'pix_direto' || o.group.trackingCode || o.group.melhorEnvioId) && (
                <div className="seller-order-actions">
                  {o.group.method === 'pix_direto' && o.group.status === 'pendente' && (
                    <>
                      {o.group.buyerMarkedPaidAt && <span className="pill order-entregue">Comprador avisou que pagou</span>}
                      <button type="button" className="btn btn-blue btn-sm" disabled={busyId === o.id} onClick={() => confirm(o.id)}>
                        {busyId === o.id ? 'Confirmando...' : 'Marcar Pix como recebido'}
                      </button>
                    </>
                  )}
                  {o.group.trackingCode ? (
                    <>
                      <span className="muted small">Rastreio: {o.group.trackingCode}</span>
                      <button type="button" className="table-btn" disabled={busyId === o.id} onClick={() => downloadLabel(o.id)}>
                        {busyId === o.id ? 'Abrindo...' : 'Baixar etiqueta'}
                      </button>
                      {o.group.postedAt ? (
                        <span className="muted small">Postado em {new Date(o.group.postedAt).toLocaleDateString('pt-BR')}</span>
                      ) : (
                        <button type="button" className="table-btn ok" disabled={busyId === o.id} onClick={() => markPosted(o.id)}>
                          {busyId === o.id ? 'Marcando...' : 'Marcar como postado'}
                        </button>
                      )}
                    </>
                  ) : o.group.melhorEnvioId ? (
                    <span className="muted small">Etiqueta processando...</span>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Nome da loja: nasce igual ao nome da conta (ver POST /api/sellers) — sem isso, vira o nome
 * pessoal do vendedor exposto em todo anúncio/catálogo em vez de um nome de loja de verdade. */
function StoreNamePanel({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [name, setName] = useState(seller.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateMySeller({ name: name.trim() });
      onSaved(updated);
      setNotice('Nome da loja salvo.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar o nome da loja.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel store-name-panel">
      <div className="panel-head centered"><h3>Nome da loja</h3></div>
      <p className="muted small">Aparece nos seus anúncios e na vitrine da loja.</p>
      <form onSubmit={submit} className="form seller-form">
        <div className="form-grid">
          <label>
            Nome da loja
            <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        {notice && <p className="success">{notice}</p>}
        <button className="btn btn-blue" disabled={busy || !name.trim()}>{busy ? 'Salvando...' : 'Salvar nome da loja'}</button>
      </form>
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
            <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} placeholder="CPF, e-mail, telefone ou chave aleatória" />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        {notice && <p className="success">{notice}</p>}
        <button className="btn btn-blue" disabled={busy}>{busy ? 'Salvando...' : 'Salvar chave Pix'}</button>
      </form>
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
  onOpenFullSetEditor,
}: {
  product: Product | null;
  seller: Seller;
  onSaved: (p: Product) => void;
  onClose: () => void;
  onOpenFullSetEditor?: (p: Product) => void;
}) {
  const [form, setForm] = useState<SellerProductInput>(() =>
    product
      ? {
          name: product.name, description: product.description, price: product.price, category: product.category,
          type: product.type, condition: product.condition, rarity: product.rarity, setName: product.setName,
          cardNumber: product.cardNumber, imageUrl: product.imageUrl, imageZoomUrl: product.imageZoomUrl,
          catalogRef: product.catalogRef, stock: product.stock,
          cardLanguage: product.cardLanguage, variant: product.variant || 'normal', game: product.game || 'pokemon',
        }
      : {
          name: '', description: '', price: 0, category: 'single', type: 'colorless', condition: 'NM', rarity: 'common',
          setName: '', cardNumber: '', imageUrl: '', imageZoomUrl: '', catalogRef: '', stock: 1,
          cardLanguage: '', variant: 'normal', game: 'pokemon',
        },
  );
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const kind = kindOf(form.category);
  const set = <K extends keyof SellerProductInput>(key: K, value: SellerProductInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const [isPickingCard, setIsPickingCard] = useState<boolean>(!product);
  const hasSelectedCard = Boolean(form.imageUrl && form.name);
  const hasSelectedSet = Boolean(form.setName && form.category === 'set');
  const [marketPriceSuggestion, setMarketPriceSuggestion] = useState<CardHit['marketPrice'] | null>(null);
  const [setEstimate, setSetEstimate] = useState<EditionPriceEstimate | null>(null);

  const switchKind = (next: ProductKind) => {
    if (next === 'single' || next === 'deck' || next === 'set') set('category', next);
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

  const pickSet = async (s: PokemonEditionSummary & { game?: string }) => {
    const defaultName = `Set Completo: ${s.name}${s.totalCards ? ` (${s.totalCards} Cartas)` : ''}`;
    const setImageUrl = s.logoUrl || s.symbolUrl || '';
    const setGame = s.game || form.game || 'pokemon';
    const setRef = s.setRef || s.id || `set:${s.editionId}`;
    setForm((f) => ({
      ...f,
      name: defaultName,
      game: setGame,
      category: 'set',
      setName: s.name,
      imageUrl: setImageUrl,
      imageZoomUrl: setImageUrl,
      cardNumber: s.totalCards ? `${s.totalCards} cartas` : '',
      catalogRef: setRef,
      description: f.description || `Coleção oficial de ${s.name}${s.totalCards ? ` contendo as cartas do set` : ''}.`,
    }));
    setIsPickingCard(false);

    try {
      const estimate = await api.getSetEstimate(s.editionId);
      if (estimate && typeof estimate.setValue === 'number') {
        setSetEstimate(estimate);
        setForm((f) => ({
          ...f,
          price: f.price > 0 ? f.price : estimate.setValue,
        }));
      }
    } catch {
      // Cotação opcional
    }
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
    deck: 'Busque o deck pelo nome ou preencha à mão.',
    set: 'Selecione a coleção oficial de Pokémon para vender o set completo.',
    produto: 'Busque o booster, box ou acessório pelo nome ou preencha à mão.',
  }[kind];

  return (
    <Modal labelledBy="seller-product-modal-title" onClose={onClose} wide panelClassName="modal-tone-blue">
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

        {kind === 'set' && (
          hasSelectedSet && !isPickingCard ? (
            <div className="selected-card-banner">
              <div className="selected-card-content">
                <span className="selected-card-thumb product">
                  {form.imageUrl ? <img src={form.imageUrl} alt="" /> : <TagIcon />}
                </span>
                <div className="selected-card-info">
                  <div className="selected-card-tag-row">
                    <span className="selected-card-tag">✓ Coleção selecionada</span>
                    <span className="rarity-tag rarity-holo">Set Completo</span>
                  </div>
                  <strong className="selected-card-name">{form.name}</strong>
                  <p className="selected-card-meta">
                    {form.setName && <span>Coleção: {form.setName}</span>}
                    {form.cardNumber && <span> · {form.cardNumber}</span>}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="selected-card-change-btn"
                onClick={() => setIsPickingCard(true)}
                aria-label="Trocar coleção selecionada"
              >
                <CloseIcon />
                <span>Trocar coleção</span>
              </button>
            </div>
          ) : (
            <div className="admin-field wide card-finder-box">
              <div className="card-finder-head-row">
                <span>Buscar coleção oficial para venda do Set</span>
                {hasSelectedSet && (
                  <button
                    type="button"
                    className="table-btn"
                    onClick={() => setIsPickingCard(false)}
                  >
                    Voltar para coleção selecionada
                  </button>
                )}
              </div>
              <SetPicker
                selectedId={form.catalogRef}
                initialGame={form.game || 'pokemon'}
                onGameChange={(g) => set('game', g)}
                onPick={pickSet}
              />
            </div>
          )
        )}

        {(kind === 'deck' || kind === 'produto') && (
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

        <div className="admin-form-grid">
          {kind !== 'single' && kind !== 'set' && (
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
          )}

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
          <label className="admin-field">Idioma
            <select value={form.cardLanguage ?? ''} onChange={(e) => set('cardLanguage', e.target.value)}>
              {(['', ...LANGUAGES] as (Language | '')[]).map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
            </select>
          </label>
          {kind === 'set' && (
            <>
              <label className="admin-field">Quantidade de cartas
                <input maxLength={30} placeholder="ex.: 161 cartas" value={form.cardNumber} onChange={(e) => set('cardNumber', e.target.value)} />
              </label>
              <label className="admin-field">Condição geral do set
                <select value={form.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
                  {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
                </select>
              </label>
              <label className="admin-field wide">Cartas faltantes / Observações do set (opcional)
                <input
                  maxLength={500}
                  placeholder="Ex: Faltam as cartas 025/165 e 110/165. Demais 163 cartas inclusas."
                  value={form.missingCards || ''}
                  onChange={(e) => set('missingCards', e.target.value)}
                />
                <p className="muted small">Preencha caso o set esteja incompleto para deixar claro para o comprador.</p>
              </label>

              {onOpenFullSetEditor && (
                <div className="admin-field wide" style={{ marginTop: 4, marginBottom: 8 }}>
                  <button
                    type="button"
                    className="btn btn-gold btn-block"
                    onClick={() => {
                      onOpenFullSetEditor({
                        ...(product || {}),
                        ...form,
                        category: 'set',
                      } as Product);
                    }}
                  >
                    ✨ Abrir no Editor Completo em Tela Cheia (com checklist e cotações)
                  </button>
                </div>
              )}

              {hasSelectedSet && !isPickingCard && (
                <div className="admin-field wide" style={{ marginTop: 8 }}>
                  <SetItemsEditor
                    setRef={form.catalogRef || ''}
                    setName={form.setName || ''}
                    totalCards={parseInt(form.cardNumber?.split(' ')[0] || '0', 10) || null}
                    missingCards={form.missingCards || ''}
                    onMissingCardsChange={(text) => set('missingCards', text)}
                    onUpdateTitleAndCount={(incCount, totalCount, missingText) => {
                      const isFull = incCount === totalCount;
                      const newName = isFull
                        ? `Set Completo: ${form.setName}${totalCount ? ` (${totalCount} Cartas)` : ''}`
                        : `Set Incompleto: ${form.setName} (${incCount}/${totalCount} Cartas)`;
                      setForm((f) => ({
                        ...f,
                        name: newName,
                        cardNumber: `${incCount}/${totalCount} cartas`,
                        missingCards: missingText,
                      }));
                    }}
                    onApplySuggestedPrice={(price) => set('price', price)}
                  />
                </div>
              )}
            </>
          )}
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
            </>
          )}
          {kind === 'single' && (
            <label className="admin-field">{GAME_CARD_ATTRIBUTES[form.game || 'pokemon']?.label ?? 'Tipo / Atributo'}
              <select value={form.type} onChange={(e) => set('type', e.target.value)}>
                {(GAME_CARD_ATTRIBUTES[form.game || 'pokemon']?.values ?? GAME_CARD_ATTRIBUTES.pokemon.values).map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </label>
          )}
          <div className="admin-field">
            <div className="price-label-row">
              <label htmlFor="seller-price">Preço (R$)</label>
              {kind === 'set' && setEstimate && (
                <button
                  type="button"
                  className="apply-market-price-pill"
                  title="Aplicar valor de mercado estimado do Set Completo (MYP Cards)"
                  onClick={() => set('price', setEstimate.setValue)}
                >
                  ✨ Valor do Set: R$ {setEstimate.setValue.toFixed(2).replace('.', ',')}
                </button>
              )}
              {kind === 'single' && marketPriceSuggestion && (
                <button
                  type="button"
                  className="apply-market-price-pill"
                  title="Aplicar preço sugerido pelo mercado nacional (1 clique)"
                  onClick={() => set('price', marketPriceSuggestion.avg)}
                >
                  ✨ Preço Sugerido: R$ {marketPriceSuggestion.avg.toFixed(2).replace('.', ',')}
                </button>
              )}
            </div>
            <input id="seller-price" type="number" required min={0.01} step="0.01" value={form.price || ''} onChange={(e) => set('price', Number(e.target.value))} />
          </div>
          <label className="admin-field">Estoque
            <input type="number" required min={1} max={9999} step={1} value={form.stock} onChange={(e) => set('stock', Number(e.target.value))} />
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
          <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Salvando…' : product ? 'Salvar alterações' : 'Publicar anúncio'}</button>
        </div>
      </form>
    </Modal>
  );
}

type BulkRow = { uid: string; hit: CardHit; price: number; stock: number; condition: Condition };

/** Cadastro em lote: só carta avulsa (nasce "ativa" direto, sem aprovação — ver backend).
 * Busca uma carta por vez no mesmo CardPicker do anúncio normal, mas em vez de preencher um
 * formulário só, cada escolha entra numa lista; o preço padrão só serve pra pré-preencher
 * linhas novas, cada linha continua editável. Publica tudo de uma vez num POST só. */
function BulkSingleModal({ onClose, onDone }: { onClose: () => void; onDone: (result: BulkCreateResult) => void }) {
  const [defaultPrice, setDefaultPrice] = useState(0);
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const addCard = (hit: CardHit) => {
    const price = hit.marketPrice ? hit.marketPrice.avg : (defaultPrice > 0 ? defaultPrice : 0);
    setRows((list) => [...list, { uid: `${hit.id}-${Date.now()}-${Math.random()}`, hit: { ...hit, game: hit.game || 'pokemon' }, price, stock: 1, condition: 'NM' }]);
  };

  const updateRow = <K extends keyof BulkRow>(uid: string, key: K, value: BulkRow[K]) =>
    setRows((list) => list.map((r) => (r.uid === uid ? { ...r, [key]: value } : r)));

  const removeRow = (uid: string) => setRows((list) => list.filter((r) => r.uid !== uid));

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const items = rows.map((r) => ({
        name: r.hit.name, description: '', price: r.price, type: 'colorless' as CardType, condition: r.condition,
        rarity: r.hit.rarity, setName: r.hit.set, cardNumber: r.hit.number, stock: r.stock,
        imageUrl: r.hit.imageUrl, imageZoomUrl: r.hit.imageLarge, catalogRef: `card:${r.hit.id}`,
        game: (r.hit.game as any) || 'pokemon',
      }));
      const result = await api.bulkCreateProducts(items);
      const failedUids = new Set(result.errors.map((e) => rows[e.index]?.uid));
      setRows((list) => list.filter((r) => failedUids.has(r.uid)));
      onDone(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível publicar o lote.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal labelledBy="bulk-single-modal-title" onClose={onClose} wide panelClassName="modal-tone-blue">
      <ModalHero titleId="bulk-single-modal-title" tone="blue" title="Cadastro em lote" subtitle="Carta avulsa: busque, ajuste preço/estoque e publique tudo de uma vez." icon={<GridIcon />} />

      <div className="bulk-toolbar">
        <label className="admin-field">
          <span>Preço padrão (R$)</span>
          <input type="number" min={0.01} step="0.01" value={defaultPrice} onChange={(e) => setDefaultPrice(Number(e.target.value))} />
        </label>
        <p className="muted small">Aplicado só às próximas cartas que você adicionar — cada uma continua editável depois de entrar na lista.</p>
      </div>

      <div className="admin-field wide card-finder-box">
        <span>Buscar carta oficial</span>
        <CardPicker onPick={addCard} />
      </div>

      <div className="bulk-list-section">
        <h4 className="bulk-list-head">{rows.length > 0 ? `${rows.length} carta${rows.length === 1 ? '' : 's'} no lote` : 'Lote vazio'}</h4>
        {rows.length === 0 ? (
          <p className="muted small bulk-empty">Busque uma carta acima e clique nela pra começar a montar o lote.</p>
        ) : (
          <ul className="bulk-list">
            {rows.map((r) => (
              <li key={r.uid} className="bulk-row">
                <span className="bulk-thumb"><img src={r.hit.imageUrl} alt="" /></span>
                <div className="bulk-row-info">
                  <strong>{r.hit.name}</strong>
                  <span className="muted small">{r.hit.set} · {r.hit.number}</span>
                </div>
                <div className="bulk-row-fields">
                  <label className="bulk-row-field">
                    <span>Condição</span>
                    <select value={r.condition} onChange={(e) => updateRow(r.uid, 'condition', e.target.value as Condition)}>
                      {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
                    </select>
                  </label>
                  <label className="bulk-row-field narrow">
                    <span>Preço</span>
                    <input type="number" min={0.01} step="0.01" value={r.price} onChange={(e) => updateRow(r.uid, 'price', Number(e.target.value))} />
                  </label>
                  <label className="bulk-row-field narrow">
                    <span>Qtd</span>
                    <input type="number" min={1} max={9999} step={1} value={r.stock} onChange={(e) => updateRow(r.uid, 'stock', Number(e.target.value))} />
                  </label>
                </div>
                <button type="button" className="icon-btn" onClick={() => removeRow(r.uid)} aria-label={`Remover ${r.hit.name}`}><TrashIcon /></button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn btn-outline" onClick={onClose}>Fechar</button>
        <button type="button" className="btn btn-blue" disabled={busy || rows.length === 0} onClick={submit}>
          {busy ? 'Publicando…' : `Publicar ${rows.length || ''} anúncio${rows.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </Modal>
  );
}

function ProductRow({ product, onEdit, onDelete }: { product: Product; onEdit: () => void; onDelete: () => void }) {
  return (
    <tr>
      <td>
        <span className="mini-thumb">{product.imageUrl ? <img src={product.imageUrl} alt="" /> : <ProductArt category={product.category} type={product.type} />}</span>
        {product.name}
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

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function SellerDashboard() {
  const [seller, setSeller] = useState<Seller | null | 'none'>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [setFullPageEditorOpen, setSetFullPageEditorOpen] = useState(false);
  const [editingSetProduct, setEditingSetProduct] = useState<Product | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = () => {
    api.mySeller().then(setSeller).catch(() => setSeller('none'));
    api.myProducts().then(setProducts).catch(() => undefined);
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

  return (
    <section className="section">
      <PageTitle
        icon={<ShopIcon />}
        title="Painel de Vendedor"
        subtitle={`Loja: ${seller.name} · ${seller.city}`}
        backTo="/perfil"
        right={<SellerLogo seller={seller} onSaved={setSeller} />}
      />

      <div className="stats seller-stats">
        <div className="stat"><span className="stat-head">Produtos ativos</span><strong>{active}</strong></div>
        <div className="stat"><span className="stat-head">Aguardando aprovação</span><strong>{pending}</strong></div>
        <div className="stat"><span className="stat-head">Unidades vendidas</span><strong>{sold}</strong></div>
        <div className="stat">
          <span className="stat-head">Sua nota</span>
          <strong>{seller.ratingCount > 0 ? seller.ratingAvg.toFixed(1) : '—'}</strong>
          {seller.ratingCount > 0 && <small className="muted">{seller.ratingCount} avaliaç{seller.ratingCount === 1 ? 'ão' : 'ões'}</small>}
        </div>
      </div>

      <div className="seller-dash">
        <SalesPanel />

        <div className="seller-dash-row">
          {!seller.isOfficial && <CommissionPanel seller={seller} />}
          <div className="seller-dash-col">
            <StoreNamePanel seller={seller} onSaved={setSeller} />
            <PixSettingsPanel seller={seller} onSaved={setSeller} />
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>Meus anúncios</h3>
            <div className="panel-head-actions">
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
              <button type="button" className="btn btn-outline admin-add" onClick={() => setBulkOpen(true)}>
                <GridIcon /> Cadastrar em lote
              </button>
              <button type="button" className="btn btn-blue admin-add" onClick={() => setEditing('new')}>
                <PlusIcon /> Novo anúncio
              </button>
            </div>
          </div>
          {notice && <p className="success">{notice}</p>}
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Produto</th><th>Preço</th><th>Estoque</th><th>Vendidos</th><th>Status</th><th>Ação</th></tr>
              </thead>
              <tbody>
                {products.map((p) => (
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
                {products.length === 0 && <tr><td colSpan={6} className="empty">Nenhum anúncio ainda.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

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
          onOpenFullSetEditor={(p) => {
            setEditing(null);
            setEditingSetProduct(p);
            setSetFullPageEditorOpen(true);
          }}
          onSaved={(saved) => {
            const isNew = editing === 'new';
            setEditing(null);
            load();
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
          onSaved={(saved) => {
            setSetFullPageEditorOpen(false);
            setEditingSetProduct(null);
            load();
            setNotice(
              saved.status === 'pendente'
                ? `"${saved.name}" enviado para aprovação.`
                : `"${saved.name}" publicado com sucesso.`
            );
          }}
        />
      )}

      {bulkOpen && (
        <BulkSingleModal
          onClose={() => setBulkOpen(false)}
          onDone={(result) => {
            load();
            if (result.errors.length === 0) setBulkOpen(false);
            setNotice(
              result.created.length === 0
                ? 'Nenhuma carta foi publicada — confira os erros no lote.'
                : result.errors.length === 0
                  ? `${result.created.length} carta${result.created.length === 1 ? '' : 's'} publicada${result.created.length === 1 ? '' : 's'}.`
                  : `${result.created.length} publicada${result.created.length === 1 ? '' : 's'}, ${result.errors.length} com erro — corrija e envie de novo.`,
            );
          }}
        />
      )}
    </section>
  );
}
