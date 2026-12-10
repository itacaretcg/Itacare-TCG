import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError, brl, ORDER_STATUS_LABEL, type Order, type OrderItem, type PaymentGroup, type Review } from '../lib/api';
import { useSite } from '../lib/site';
import { ArrowLeftIcon, CardPayIcon, CardsIcon, CheckIcon, ClockIcon, CopyIcon, ShopIcon, TruckIcon, WhatsAppIcon } from '../components/Icons';
import { waLink } from '../lib/whatsapp';
import { StarDisplay } from '../components/StarRating';
import Modal from '../components/Modal';
import ImageZoom from '../components/ImageZoom';

const ITEMS_PER_PAGE = 8;
const GROUP_ITEMS_PER_PAGE = 6;
const STAR_LABELS = ['', 'Muito ruim', 'Regular', 'Bom', 'Muito bom', 'Excelente!'];
const QUICK_TAGS = ['Envio rápido', 'Muito bem embalado', 'Cartas impecáveis', 'Ótimo atendimento', 'Recomendo!'];

const STEPS: { id: Order['status']; label: string }[] = [
  { id: 'pendente', label: 'Pedido recebido' },
  { id: 'confirmado', label: 'Confirmado pelo vendedor' },
  { id: 'a_caminho', label: 'A caminho' },
  { id: 'entregue', label: 'Entregue' },
];

const PAYMENT_STATUS_LABEL = { pendente: 'Aguardando pagamento', pago: 'Pago', falhou: 'Falhou' } as const;

function OrderSectionHeader({
  icon,
  title,
  count,
  subtitle,
  tone = 'ocean',
}: {
  icon: ReactNode;
  title: string;
  count?: number;
  subtitle?: string;
  tone?: 'ocean' | 'sun';
}) {
  return (
    <header className={`order-section-head tone-${tone}`}>
      <div className="order-section-head-ornament" aria-hidden="true">
        <span className="order-section-line" />
        <span className="order-section-emblem">{icon}</span>
        <span className="order-section-line" />
      </div>
      <h3 className="order-section-title">
        <span className="order-section-title-text">{title}</span>
        {typeof count === 'number' && (
          <span className="order-section-count" aria-label={`${count} itens`}>
            {count}
          </span>
        )}
      </h3>
      {subtitle && <p className="order-section-subtitle">{subtitle}</p>}
    </header>
  );
}

function buildSellerWaUrl(opts: {
  phone?: string;
  orderId: string;
  sellerName: string;
  amount: number;
  items: OrderItem[];
}): string {
  if (!opts.phone) return '';
  const orderNumber = opts.orderId.slice(-6).toUpperCase();
  const itemSummary = opts.items.map((i) => `${i.qty}x ${i.name}`).join(', ');
  const cardsLabel = opts.items.length === 1 ? 'do card' : 'dos cards';
  const text =
    `Olá ${opts.sellerName}! Acabei de pagar o pedido #${orderNumber} no Itacaré TCG` +
    `${itemSummary ? ` (${itemSummary} — ${brl(opts.amount)})` : ` (${brl(opts.amount)})`}. ` +
    `Gostaria de confirmar o pedido, combinar a entrega e pedir fotos reais ${cardsLabel}.`;
  return waLink(opts.phone, text);
}

/** Aparece uma vez, no momento em que um grupo vira "pago" — seja voltando do Mercado Pago
 * (cartão) ou o Pix sendo confirmado em segundo plano enquanto o comprador está na própria tela.
 * Sem isso, a única pista de que o pagamento passou era a pilulazinha "Pago" mudando sozinha. */
function PaymentSuccessModal({
  sellerName,
  amount,
  waUrl,
  onClose,
}: {
  sellerName: string;
  amount: number;
  waUrl?: string;
  onClose: () => void;
}) {
  return (
    <Modal labelledBy="payment-success-title" onClose={onClose}>
      <div className="payment-success">
        <span className="payment-success-icon"><CheckIcon /></span>
        <h2 id="payment-success-title">Pagamento confirmado!</h2>
        <p className="muted">Recebemos {brl(amount)} para <strong>{sellerName}</strong>.</p>
        <ol className="payment-success-steps">
          <li><span>1</span>O vendedor foi avisado e vai confirmar seu pedido.</li>
          <li><span>2</span>Acompanhe por aqui mesmo — pagamento, envio e entrega aparecem nesta tela.</li>
          <li><span>3</span>Quando o produto chegar, confirme o recebimento aqui pra liberar o pagamento a ele.</li>
        </ol>
        <div className="payment-success-actions">
          {waUrl && (
            <a href={waUrl} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
              <WhatsAppIcon /> Falar com o vendedor no WhatsApp
            </a>
          )}
          <button type="button" className="btn btn-blue" onClick={onClose}>Entendi</button>
        </div>
      </div>
    </Modal>
  );
}

/** Seletor de estrelas tátil e interativo com legenda dinâmica para o modal de avaliação. */
function CraftedStarRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (n: number) => void;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <div className={`rm-criterion${value > 0 ? ' is-rated' : ''}`}>
      <div className="rm-criterion-info">
        <strong>{label}</strong>
        <span className="rm-criterion-hint">{shown ? STAR_LABELS[shown] : hint}</span>
      </div>
      <div
        className="rm-stars"
        role="radiogroup"
        aria-label={label}
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((n) => {
          const active = n <= shown;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'} em ${label}`}
              className={`rm-star-btn${active ? ' active' : ''}${value === n ? ' selected' : ''}`}
              onMouseEnter={() => setHover(n)}
              onClick={() => onChange(n)}
            >
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                <path d="M12 2.4l2.92 5.92 6.53.95-4.73 4.6 1.12 6.5L12 17.3l-5.84 3.07 1.12-6.5-4.73-4.6 6.53-.95L12 2.4z" />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Modal premium de avaliação de pedido — suporta uma ou múltiplas lojas no mesmo pedido,
 * com nota geral ao vivo, tags rápidas de elogio e tela de agradecimento animada. */
function OrderReviewModal({
  orderId,
  sellers,
  reviews,
  initialSellerId,
  onReviewed,
  onClose,
}: {
  orderId: string;
  sellers: PaymentGroup[];
  reviews: Review[];
  initialSellerId?: string;
  onReviewed: (review: Review) => void;
  onClose: () => void;
}) {
  const defaultSeller =
    sellers.find((s) => s.seller === initialSellerId)?.seller ??
    sellers.find((s) => !reviews.some((r) => r.seller === s.seller))?.seller ??
    sellers[0]?.seller ??
    '';
  const [activeSellerId, setActiveSellerId] = useState(defaultSeller);
  const [shippingStars, setShippingStars] = useState(0);
  const [packagingStars, setPackagingStars] = useState(0);
  const [accuracyStars, setAccuracyStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const activeGroup = sellers.find((s) => s.seller === activeSellerId) ?? sellers[0];
  const existing = reviews.find((r) => r.seller === activeGroup?.seller);

  const selectSeller = (sellerId: string) => {
    setActiveSellerId(sellerId);
    setShippingStars(0);
    setPackagingStars(0);
    setAccuracyStars(0);
    setComment('');
    setError('');
  };

  if (!activeGroup) return null;

  const ratedCount = [shippingStars, packagingStars, accuracyStars].filter((n) => n > 0).length;
  const liveAvg =
    ratedCount === 3 ? Math.round(((shippingStars + packagingStars + accuracyStars) / 3) * 10) / 10 : 0;

  const toggleTag = (tag: string) => {
    setComment((prev) => {
      if (prev.includes(tag)) {
        return prev
          .replace(new RegExp(`(?:^|\\s*·\\s*)${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s*·\\s*)?`), (m) =>
            m.startsWith(' · ') && m.endsWith(' · ') ? ' · ' : '',
          )
          .trim();
      }
      const next = prev.trim() ? `${prev.trim()} · ${tag}` : tag;
      return next.slice(0, 500);
    });
  };

  const submit = async () => {
    if (!shippingStars || !packagingStars || !accuracyStars) {
      return setError('Selecione as estrelas nos 3 critérios antes de enviar.');
    }
    setBusy(true);
    setError('');
    try {
      const created = await api.submitReview(orderId, {
        seller: activeGroup.seller,
        shippingStars,
        packagingStars,
        accuracyStars,
        comment: comment.trim(),
      });
      onReviewed(created);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível enviar a avaliação.');
    } finally {
      setBusy(false);
    }
  };

  const nextUnreviewed = sellers.find((s) => s.seller !== activeGroup.seller && !reviews.some((r) => r.seller === s.seller));

  return (
    <Modal
      onClose={onClose}
      labelledBy="review-modal-title"
      panelClassName="review-modal-panel"
      overlayClassName="review-modal-overlay"
    >
      <div className="rm-hero">
        <div className="rm-hero-glow" aria-hidden="true" />
        <div className="rm-hero-top">
          <span className="rm-store-avatar">
            {activeGroup.sellerLogoUrl ? <img src={activeGroup.sellerLogoUrl} alt={activeGroup.sellerName} /> : <ShopIcon />}
          </span>
          <div className="rm-hero-meta">
            <span className="rm-kicker">Pedido #{orderId.slice(-6).toUpperCase()}</span>
            <h2 id="review-modal-title">{activeGroup.sellerName}</h2>
            <p className="rm-subtitle">
              {existing ? 'Obrigado por compartilhar sua experiência!' : 'Conte para a comunidade como foi sua compra.'}
            </p>
          </div>
          {(existing || liveAvg > 0) && (
            <div className="rm-score-badge" aria-live="polite">
              <span className="rm-score-star">★</span>
              <strong>{(existing ? existing.stars : liveAvg).toFixed(1)}</strong>
            </div>
          )}
        </div>

        {sellers.length > 1 && (
          <div className="rm-seller-tabs" role="tablist" aria-label="Lojas do pedido">
            {sellers.map((s) => {
              const done = reviews.some((r) => r.seller === s.seller);
              const isCurrent = s.seller === activeGroup.seller;
              return (
                <button
                  key={s.seller}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  className={`rm-seller-tab${isCurrent ? ' active' : ''}${done ? ' done' : ''}`}
                  onClick={() => selectSeller(s.seller)}
                >
                  {done && <CheckIcon />}
                  <span>{s.sellerName}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="rm-body">
        {existing ? (
          <div className="rm-success">
            <div className="rm-success-icon">
              <CheckIcon />
            </div>
            <h3>Avaliação registrada!</h3>
            <p className="muted">Sua opinião ajuda outros colecionadores a comprarem com mais confiança.</p>
            <div className="rm-success-summary">
              <div className="rm-success-overall">
                <StarDisplay value={existing.stars} size={22} />
                <strong>{existing.stars.toFixed(1)} / 5.0</strong>
              </div>
              {existing.shippingStars && existing.packagingStars && existing.accuracyStars && (
                <div className="rm-success-pills">
                  <span>Envio: <strong>{existing.shippingStars}/5</strong></span>
                  <span>Embalagem: <strong>{existing.packagingStars}/5</strong></span>
                  <span>Exatidão: <strong>{existing.accuracyStars}/5</strong></span>
                </div>
              )}
              {existing.comment && <blockquote className="rm-success-comment">“{existing.comment}”</blockquote>}
            </div>
            <div className="rm-actions">
              {nextUnreviewed ? (
                <button type="button" className="btn btn-blue" onClick={() => selectSeller(nextUnreviewed.seller)}>
                  Avaliar {nextUnreviewed.sellerName} →
                </button>
              ) : (
                <button type="button" className="btn btn-blue" onClick={onClose}>
                  Concluir
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="rm-criteria-list">
              <CraftedStarRow
                label="Eficiência no envio"
                hint="Agilidade no despacho ou entrega"
                value={shippingStars}
                onChange={setShippingStars}
              />
              <CraftedStarRow
                label="Embalagem e cuidado"
                hint="Proteção das cartas e produtos"
                value={packagingStars}
                onChange={setPackagingStars}
              />
              <CraftedStarRow
                label="Exatidão dos itens"
                hint="Condição, idioma e versão conforme anúncio"
                value={accuracyStars}
                onChange={setAccuracyStars}
              />
            </div>

            <div className="rm-quick-tags" aria-label="Elogios rápidos">
              {QUICK_TAGS.map((tag) => {
                const selected = comment.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`rm-tag-chip${selected ? ' active' : ''}`}
                    onClick={() => toggleTag(tag)}
                  >
                    {selected ? '✓ ' : '+ '}{tag}
                  </button>
                );
              })}
            </div>

            <div className="rm-comment-wrap">
              <textarea
                rows={3}
                maxLength={500}
                className="rm-textarea"
                placeholder={`Conte como foi comprar com ${activeGroup.sellerName}... (opcional)`}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <span className="rm-char-count">{comment.length}/500</span>
            </div>

            {error && <p className="error small rm-error" role="alert">{error}</p>}

            <div className="rm-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
                Agora não
              </button>
              <button
                type="button"
                className="btn rm-submit-btn"
                disabled={busy || ratedCount < 3}
                onClick={submit}
              >
                {busy ? 'Enviando avaliação...' : 'Enviar avaliação ★'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function formatCountdown(targetIso?: string): string | null {
  if (!targetIso) return null;
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return '00:00';
  const mins = Math.floor(diff / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function daysUntilAutoRelease(sellerDeliveredAt?: string): number | null {
  if (!sellerDeliveredAt) return null;
  const deadline = new Date(sellerDeliveredAt).getTime() + 5 * 24 * 60 * 60 * 1000;
  const diffDays = Math.ceil((deadline - Date.now()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

/** Bloco único de pagamento no topo do pedido (Checkout Único): 1 Pix dinâmico (30 min no banco)
 * ou 1 Checkout Pro cobrindo todas as lojas do carrinho de uma vez. */
function UnifiedPaymentCard({
  order,
  onOrderUpdated,
  onRequestCancel,
}: {
  order: Order;
  onOrderUpdated: (next: Order) => void;
  onRequestCancel: () => void;
}) {
  const [busyPix, setBusyPix] = useState(false);
  const [busyCard, setBusyCard] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState<string | null>(() => formatCountdown(order.expiresAt));

  useEffect(() => {
    if (!order.expiresAt) return;
    setCountdown(formatCountdown(order.expiresAt));
    const timer = setInterval(() => setCountdown(formatCountdown(order.expiresAt)), 1000);
    return () => clearInterval(timer);
  }, [order.expiresAt]);

  const payment = order.payment;
  if (!payment || order.status !== 'pendente' || payment.status === 'pago') return null;

  const payPix = async () => {
    setBusyPix(true);
    setError('');
    try {
      await api.createUnifiedPix(order.id);
      onOrderUpdated(await api.order(order.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível gerar o Pix.');
    } finally {
      setBusyPix(false);
    }
  };

  const payCard = async () => {
    setBusyCard(true);
    setError('');
    try {
      const { initPoint } = await api.createUnifiedCheckout(order.id);
      window.location.href = initPoint;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível abrir o Mercado Pago.');
    } finally {
      setBusyCard(false);
    }
  };

  const copyPix = async () => {
    if (!payment.pixQrCode) return;
    await navigator.clipboard.writeText(payment.pixQrCode).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="card order-detail order-section-card" style={{ textAlign: 'center' }}>
      <OrderSectionHeader
        icon={<CardPayIcon />}
        title="Pagamento Único"
        subtitle={
          order.paymentGroups.length === 1
            ? `Valor total de ${brl(order.total)} · aprovação automática`
            : `1 pagamento único de ${brl(order.total)} cobrindo ${order.paymentGroups.length} lojas · aprovação automática`
        }
        tone="sun"
      />

      {countdown && (
        <p className="muted small" style={{ margin: '0 auto 14px', textAlign: 'center' }}>
          <ClockIcon /> Reserva de estoque ativa · tempo restante: <strong>{countdown}</strong>
        </p>
      )}

      {payment.pixQrDataUrl && payment.pixQrCode ? (
        <div className="pix-block" style={{ justifyContent: 'center' }}>
          <img src={payment.pixQrDataUrl} alt="QR Code Pix" width={176} height={176} />
          <div className="pix-copy-col" style={{ alignItems: 'center' }}>
            <textarea readOnly rows={3} className="pix-payload" value={payment.pixQrCode} onFocus={(e) => e.target.select()} />
            <button type="button" className={`btn btn-sm pix-copy-btn ${copied ? 'btn-mint' : 'btn-blue'}`} onClick={copyPix}>
              {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copiado!' : 'Copiar código Pix'}
            </button>
            {payment.pixExpiresAt && (
              <p className="muted small">
                Válido até {new Date(payment.pixExpiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · confirmação automática no banco.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="payment-method-row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-blue" onClick={payPix} disabled={busyPix || busyCard}>
            {busyPix ? 'Gerando Pix...' : `Pagar com Pix (${brl(order.total)})`}
          </button>
          <button type="button" className="btn btn-ghost" onClick={payCard} disabled={busyPix || busyCard}>
            <CardPayIcon /> {busyCard ? 'Abrindo...' : 'Cartão / Mercado Pago'}
          </button>
        </div>
      )}

      {error && <p className="error small" style={{ textAlign: 'center', marginTop: 10 }}>{error}</p>}

      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRequestCancel}>
          Cancelar / Desistir do pedido
        </button>
      </div>
    </div>
  );
}

/** Um bloco por vendedor: no Checkout Único mostra o resumo/rastreio/escrow independente por loja;
 * em pedidos legados (sem `order.payment`), mantém os controles antigos por grupo. */
function PaymentGroupCard({
  group,
  orderStatus,
  isUnifiedOrder,
  onPay,
  onPayPix,
  onConfirmReceipt,
  onOpenDispute,
  canReview,
  orderId,
  existingReview,
  onOpenReview,
  items,
}: {
  group: PaymentGroup;
  orderStatus: Order['status'];
  isUnifiedOrder: boolean;
  onPay: () => Promise<void>;
  onPayPix: () => Promise<void>;
  onConfirmReceipt: (sellerId: string) => Promise<void>;
  onOpenDispute: (group: PaymentGroup) => void;
  canReview: boolean;
  orderId: string;
  existingReview?: Review;
  onOpenReview: (sellerId: string) => void;
  items: OrderItem[];
}) {
  const [busy, setBusy] = useState(false);
  const [busyPix, setBusyPix] = useState(false);
  const [busyReceipt, setBusyReceipt] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedMp, setCopiedMp] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [buyerMarkedPaidAt, setBuyerMarkedPaidAt] = useState(group.buyerMarkedPaidAt ?? null);
  const [sellerWhatsapp, setSellerWhatsapp] = useState(group.sellerWhatsapp ?? '');
  const [groupPage, setGroupPage] = useState(1);

  const isOrderDelivered = orderStatus === 'entregue';
  const hasOpenDispute = Boolean(group.disputedAt && !group.disputeResolvedAt);
  const autoReleaseDays = daysUntilAutoRelease(group.sellerDeliveredAt);
  const groupTotalPages = Math.max(1, Math.ceil(items.length / GROUP_ITEMS_PER_PAGE));
  const safeGroupPage = Math.min(groupPage, groupTotalPages);
  const visibleGroupItems = items.slice(
    (safeGroupPage - 1) * GROUP_ITEMS_PER_PAGE,
    safeGroupPage * GROUP_ITEMS_PER_PAGE,
  );

  useEffect(() => {
    if (group.buyerMarkedPaidAt) setBuyerMarkedPaidAt(group.buyerMarkedPaidAt);
    if (group.sellerWhatsapp) setSellerWhatsapp(group.sellerWhatsapp);
  }, [group.buyerMarkedPaidAt, group.sellerWhatsapp]);

  const markPaid = async () => {
    setMarkingPaid(true);
    try {
      const res = await api.markPaidByBuyer(orderId, group.seller);
      setBuyerMarkedPaidAt(new Date().toISOString());
      if (res.sellerWhatsapp) setSellerWhatsapp(res.sellerWhatsapp);
    } catch {
      /* se falhar, o botão continua ali pra tentar de novo */
    } finally {
      setMarkingPaid(false);
    }
  };

  const sellerWaUrl =
    group.status === 'pago' || Boolean(buyerMarkedPaidAt)
      ? buildSellerWaUrl({
          phone: sellerWhatsapp || group.sellerWhatsapp,
          orderId,
          sellerName: group.sellerName,
          amount: group.amount,
          items,
        })
      : '';

  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      await onPay();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 503 ? 'Pagamento online indisponível no momento.' : 'Não foi possível iniciar o pagamento.');
    } finally {
      setBusy(false);
    }
  };

  const payPix = async () => {
    setBusyPix(true);
    setError('');
    try {
      await onPayPix();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível gerar o Pix.');
    } finally {
      setBusyPix(false);
    }
  };

  const copy = async () => {
    if (!group.pixPayload) return;
    await navigator.clipboard.writeText(group.pixPayload).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyMp = async () => {
    if (!group.mpPixQrCode) return;
    await navigator.clipboard.writeText(group.mpPixQrCode).catch(() => undefined);
    setCopiedMp(true);
    setTimeout(() => setCopiedMp(false), 2000);
  };

  return (
    <div className="card payment-group">
      <div className="payment-group-head">
        <span className="payment-group-seller">
          <span className="store-icon">{group.sellerLogoUrl ? <img src={group.sellerLogoUrl} alt="" /> : <ShopIcon />}</span>
          <strong>{group.sellerName}</strong>
        </span>
        <span
          className={`pill order-${
            isOrderDelivered || group.status === 'pago'
              ? 'entregue'
              : group.status === 'falhou'
                ? 'cancelado'
                : 'pendente'
          }`}
        >
          {isOrderDelivered && group.status !== 'pago' ? 'Concluído' : PAYMENT_STATUS_LABEL[group.status]}
        </span>
      </div>
      <p className="muted small">
        {isOrderDelivered && group.status !== 'pago'
          ? 'Pedido finalizado'
          : group.method === 'mercadopago'
            ? 'Pagamento via Mercado Pago'
            : 'Pix direto com o vendedor'}{' '}
        · {brl(group.amount)}
      </p>

      <ul className="payment-group-items">
        {visibleGroupItems.map((i, idx) => (
          <li key={`${i.product}-${idx}`} className="payment-group-item-row">
            <span className="payment-group-item-main">
              <span className="payment-group-qty">{i.qty}×</span>
              <span className="payment-group-name">{i.name}</span>
            </span>
            <strong className="payment-group-price">{brl(i.price * i.qty)}</strong>
          </li>
        ))}
      </ul>

      {groupTotalPages > 1 && (
        <div className="order-list-pager compact">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={safeGroupPage <= 1}
            onClick={() => setGroupPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </button>
          <span className="muted small">
            Página {safeGroupPage} de {groupTotalPages} ({items.length} itens)
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={safeGroupPage >= groupTotalPages}
            onClick={() => setGroupPage((p) => Math.min(groupTotalPages, p + 1))}
          >
            Próxima
          </button>
        </div>
      )}

      {isOrderDelivered || group.status === 'pago' ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          {group.trackingCode && (
            <p className="tracking-line">
              <TruckIcon /> Código de rastreio: <strong>{group.trackingCode}</strong>{' '}
              <a href={`https://rastreamento.correios.com.br/app/index.php?objetos=${group.trackingCode}`} target="_blank" rel="noreferrer" className="link small">
                acompanhar nos Correios →
              </a>
            </p>
          )}
          {hasOpenDispute ? (
            <p className="error small" style={{ textAlign: 'center', margin: 0 }}>
              Disputa aberta em análise pelo suporte — liberação automática pausada.
            </p>
          ) : group.released || group.buyerConfirmedAt ? (
            <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>
              <CheckIcon /> Recebimento confirmado · pagamento liberado ao vendedor.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: '100%' }}>
              {group.sellerDeliveredAt && (
                <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>
                  O vendedor informou a entrega.{' '}
                  {autoReleaseDays !== null && (
                    <>Liberação automática em <strong>{autoReleaseDays} {autoReleaseDays === 1 ? 'dia' : 'dias'}</strong> sem contestação.</>
                  )}
                </p>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-mint btn-sm"
                  disabled={busyReceipt}
                  onClick={async () => {
                    setBusyReceipt(true);
                    setError('');
                    try {
                      await onConfirmReceipt(group.seller);
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Não foi possível confirmar o recebimento.');
                    } finally {
                      setBusyReceipt(false);
                    }
                  }}
                >
                  <CheckIcon /> {busyReceipt ? 'Confirmando...' : 'Confirmar recebimento'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busyReceipt}
                  onClick={() => onOpenDispute(group)}
                >
                  Relatar problema
                </button>
              </div>
              {error && <p className="error small">{error}</p>}
            </div>
          )}
        </div>
      ) : isUnifiedOrder ? (
        <p className="muted small" style={{ textAlign: 'center', margin: '4px 0 0' }}>
          Incluído no pagamento único acima ({brl(group.amount)}).
        </p>
      ) : group.method === 'mercadopago' ? (
        <>
          {group.mpPixQrDataUrl ? (
            <div className="pix-block">
              <img src={group.mpPixQrDataUrl} alt="QR Code Pix" width={160} height={160} />
              <div className="pix-copy-col">
                <textarea readOnly rows={3} className="pix-payload" value={group.mpPixQrCode} onFocus={(e) => e.target.select()} />
                <button type="button" className={`btn btn-sm pix-copy-btn ${copiedMp ? 'btn-mint' : 'btn-blue'}`} onClick={copyMp}>
                  {copiedMp ? <CheckIcon /> : <CopyIcon />} {copiedMp ? 'Copiado!' : 'Copiar código Pix'}
                </button>
                {group.mpPixExpiresAt && (
                  <p className="muted small">Expira às {new Date(group.mpPixExpiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
                )}
              </div>
            </div>
          ) : (
            <div className="payment-method-row">
              <button type="button" className="btn btn-blue" onClick={pay} disabled={busy || busyPix}>
                <CardPayIcon /> {busy ? 'Abrindo...' : 'Pagar com Mercado Pago'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={payPix} disabled={busy || busyPix}>
                {busyPix ? 'Gerando...' : 'Pagar com Pix'}
              </button>
            </div>
          )}
          {error && <p className="error small">{error}</p>}
        </>
      ) : group.pixPayload ? (
        <div className="pix-block">
          {group.pixQrDataUrl && <img src={group.pixQrDataUrl} alt="QR Code Pix" width={160} height={160} />}
          <div className="pix-copy-col">
            <textarea readOnly rows={3} className="pix-payload" value={group.pixPayload} onFocus={(e) => e.target.select()} />
            <button type="button" className={`btn btn-sm pix-copy-btn ${copied ? 'btn-mint' : 'btn-blue'}`} onClick={copy}>
              {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copiado!' : 'Copiar código Pix'}
            </button>
          </div>
          {buyerMarkedPaidAt ? (
            <p className="paid-wait"><ClockIcon /> Avisamos o vendedor que você pagou — seus itens estão reservados aguardando a confirmação dele.</p>
          ) : (
            <>
              <button type="button" className="btn btn-ghost btn-sm mark-paid-btn" disabled={markingPaid} onClick={markPaid}>
                {markingPaid ? 'Avisando...' : 'Já paguei, avisar vendedor'}
              </button>
              <p className="muted small" style={{ width: '100%', textAlign: 'center', margin: '4px 0 0' }}>
                Itens reservados por 30 minutos. Após pagar o Pix, clique em &ldquo;Já paguei, avisar vendedor&rdquo; para manter a reserva.
              </p>
            </>
          )}
        </div>
      ) : (
        <p className="muted small">Vendedor ainda não configurou uma chave Pix — combine o pagamento diretamente com ele.</p>
      )}

      {sellerWaUrl && (
        <div className="seller-whatsapp-box">
          <a href={sellerWaUrl} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm">
            <WhatsAppIcon /> Falar com {group.sellerName} no WhatsApp
          </a>
          <p className="muted small">Confirme o pedido, combine a entrega ou peça fotos reais dos cards.</p>
        </div>
      )}

      {canReview && (
        <div className="payment-group-review-foot">
          {existingReview ? (
            <div className="review-done">
              <CheckIcon /> Você avaliou: <StarDisplay value={existingReview.stars} size={15} />
            </div>
          ) : (
            <button type="button" className="order-review-inline-btn" onClick={() => onOpenReview(group.seller)}>
              ★ Avaliar {group.sellerName}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function OrderDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [order, setOrder] = useState<Order | null>(null);
  const siteSettings = useSite();
  const [error, setError] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [justPaid, setJustPaid] = useState<{ sellerName: string; amount: number; waUrl?: string } | null>(null);
  const [itemsPage, setItemsPage] = useState(1);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewModalSellerId, setReviewModalSellerId] = useState<string | undefined>(undefined);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [disputeTarget, setDisputeTarget] = useState<PaymentGroup | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [disputeError, setDisputeError] = useState('');
  const prevOrderRef = useRef<Order | null>(null);

  // Troca o pedido guardando o anterior pra comparar — se algum grupo virou "pago" que não
  // estava antes (confirmação do Pix chegando em segundo plano, ou o polling pegando o webhook
  // do Mercado Pago), dispara o modal de sucesso. Usado em todo lugar que troca `order`, menos
  // no redirect de volta do cartão (aí não existe "antes" — ver o useEffect de carga abaixo).
  const applyOrder = (next: Order) => {
    const prev = prevOrderRef.current;
    if (prev) {
      for (const g of next.paymentGroups) {
        const before = prev.paymentGroups.find((p) => p.seller === g.seller);
        if (before && before.status !== 'pago' && g.status === 'pago') {
          setJustPaid({
            sellerName: g.sellerName,
            amount: g.amount,
            waUrl: buildSellerWaUrl({
              phone: g.sellerWhatsapp,
              orderId: next.id,
              sellerName: g.sellerName,
              amount: g.amount,
              items: next.items.filter((i) => i.seller === g.seller),
            }),
          });
          break;
        }
      }
    }
    prevOrderRef.current = next;
    setOrder(next);
  };

  const confirmDelivery = async () => {
    setConfirming(true);
    try {
      const updated = await api.confirmDelivery(id);
      applyOrder(updated);
      const hasPending = updated.paymentGroups.some((g) => !reviews.some((r) => r.seller === g.seller));
      if (hasPending) {
        setReviewModalSellerId(undefined);
        setReviewModalOpen(true);
      }
    } catch {
      /* se falhar, o botão continua ali pra tentar de novo */
    } finally {
      setConfirming(false);
    }
  };

  useEffect(() => {
    api.order(id).then((o) => {
      applyOrder(o);
      // Voltando do Checkout Pro (cartão), a 1ª busca já chega com o grupo pago — sem "antes" no
      // front pra comparar. `external_reference` vem nos parâmetros do redirect (ver
      // back_urls/auto_return em mercadopago.ts) no formato "<orderId>:<sellerId>".
      const status = searchParams.get('status') ?? searchParams.get('collection_status');
      const extRef = searchParams.get('external_reference') ?? '';
      const sellerId = extRef.includes(':') ? extRef.split(':')[1] : undefined;
      if (status === 'approved') {
        const g = sellerId ? o.paymentGroups.find((x) => x.seller === sellerId) : o.paymentGroups[0];
        if (g) {
          setJustPaid({
            sellerName: o.paymentGroups.length > 1 && !sellerId ? `${o.paymentGroups.length} lojas` : g.sellerName,
            amount: !sellerId ? o.total : g.amount,
            waUrl:
              o.paymentGroups.length === 1 || sellerId
                ? buildSellerWaUrl({
                    phone: g.sellerWhatsapp,
                    orderId: o.id,
                    sellerName: g.sellerName,
                    amount: g.amount,
                    items: o.items.filter((i) => i.seller === g.seller),
                  })
                : undefined,
          });
        }
        setSearchParams({}, { replace: true });
      }
    }).catch((e: Error) => setError(e.message));
    api.orderReviews(id).then(setReviews).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Depois do redirect de sucesso do Mercado Pago a gente já recarrega o pedido (useEffect acima),
  // mas o webhook pode demorar alguns segundos a mais pra confirmar — insiste um pouco sozinho.
  // Pix precisa de mais tempo que cartão (a pessoa ainda vai abrir o banco e escanear), por isso
  // 5 minutos, não 30s. A dependência é só esse booleano (não o `order` inteiro): assim o
  // intervalo não reinicia a cada poll, e some de verdade quando o grupo deixa de estar pendente.
  const hasPendingMp = order?.paymentGroups.some((g) => g.method === 'mercadopago' && g.status === 'pendente') ?? false;
  useEffect(() => {
    if (!hasPendingMp) return;
    const deadline = Date.now() + 5 * 60_000;
    const timer = setInterval(() => {
      if (Date.now() > deadline) return clearInterval(timer);
      api.order(id).then(applyOrder).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hasPendingMp]);

  if (error) return <p className="error">{error}</p>;
  if (!order) return <p className="empty">Carregando...</p>;

  const stepIndex = order.status === 'cancelado' ? -1 : STEPS.findIndex((s) => s.id === order.status);
  const reviewableSellers =
    order.status === 'cancelado'
      ? []
      : order.paymentGroups.filter((g) => order.status === 'entregue' || Boolean(g.deliveredAt));
  const pendingReviewSellers = reviewableSellers.filter((g) => !reviews.some((r) => r.seller === g.seller));
  const allReviewed = reviewableSellers.length > 0 && pendingReviewSellers.length === 0;
  const hasSellerMarkedDelivered = order.paymentGroups.some((g) => Boolean(g.deliveredAt));

  const itemsTotalPages = Math.max(1, Math.ceil(order.items.length / ITEMS_PER_PAGE));
  const safeItemsPage = Math.min(itemsPage, itemsTotalPages);
  const visibleItems = order.items.slice((safeItemsPage - 1) * ITEMS_PER_PAGE, safeItemsPage * ITEMS_PER_PAGE);

  const openReviewModal = (sellerId?: string) => {
    setReviewModalSellerId(sellerId);
    setReviewModalOpen(true);
  };

  return (
    <section className="section">
      <div className="order-top-bar">
        <Link to="/pedidos" className="btn btn-ghost btn-sm order-back"><ArrowLeftIcon /> Meus pedidos</Link>
        {reviewableSellers.length > 0 && (
          <button
            type="button"
            className={`order-review-trigger${allReviewed ? ' is-done' : ''}`}
            onClick={() => openReviewModal()}
          >
            <span className="order-review-trigger-star" aria-hidden="true">★</span>
            <span>
              {allReviewed
                ? 'Ver avaliação enviada'
                : pendingReviewSellers.length > 1
                  ? `Avaliar pedido (${pendingReviewSellers.length} lojas)`
                  : 'Avaliar pedido'}
            </span>
            {!allReviewed && <span className="order-review-trigger-dot" aria-hidden="true" />}
          </button>
        )}
      </div>

      <div className="order-detail-stack">
        <div className="card order-detail">
          <header className="order-detail-head centered">
          <div>
            <p className="kicker">Pedido</p>
            <h1>#{order.id.slice(-6).toUpperCase()}</h1>
            <p className="muted">{new Date(order.createdAt).toLocaleString('pt-BR')}</p>
          </div>
          <span className={`pill order-${order.status}`}>{ORDER_STATUS_LABEL[order.status]}</span>
        </header>

        {order.status === 'cancelado' ? (
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <p className="error center" style={{ margin: 0 }}>
              {order.cancelledBy === 'expired'
                ? 'Este pedido expirou após 30 minutos sem pagamento e os itens voltaram à vitrine.'
                : order.cancelledBy === 'buyer'
                  ? 'Você cancelou este pedido. Os itens voltaram à vitrine.'
                  : 'Este pedido foi cancelado.'}
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={removing}
              onClick={async () => {
                setRemoving(true);
                try {
                  await api.deleteOrder(order.id);
                  navigate('/pedidos');
                } catch {
                  setRemoving(false);
                }
              }}
            >
              {removing ? 'Removendo...' : 'Remover da minha lista'}
            </button>
          </div>
        ) : (
          <ol className="tracker">
            {STEPS.map((s, i) => (
              <li key={s.id} className={i <= stepIndex ? 'done' : ''}>
                <span className="tracker-dot">{i < stepIndex ? <CheckIcon /> : i === stepIndex ? (order.deliveryId === 'retirada' ? <ShopIcon /> : <TruckIcon />) : <ClockIcon />}</span>
                <span>{order.deliveryId === 'retirada' && s.id === 'a_caminho' ? 'Pronto para retirada' : s.label}</span>
              </li>
            ))}
          </ol>
        )}

        {order.deliveryId === 'retirada' && (
          <div className="pickup-info-box centered">
            <div className="pickup-header"><ShopIcon /> <strong>Retirada no Balcão da Loja</strong></div>
            <p className="pickup-address"><strong>Endereço:</strong> {siteSettings?.pickupAddress || 'Rua Athaide Setúbal, 51 - Centro, Itacaré - BA, CEP 45530-000'}</p>
            {siteSettings?.pickupInstructions && (
              <p className="pickup-instructions muted small">{siteSettings.pickupInstructions}</p>
            )}
          </div>
        )}

        {(order.status === 'confirmado' || order.status === 'a_caminho') && (
          <div className="confirm-delivery-box">
            <p className="muted small">
              {hasSellerMarkedDelivered
                ? 'O vendedor informou a entrega! Confirme o recebimento para liberar o pagamento ao vendedor e avaliar a loja.'
                : 'Recebeu seu pedido? Confirme para liberar o pagamento ao(s) vendedor(es) e avaliar sua compra.'}
            </p>
            <button type="button" className="btn btn-mint btn-sm" disabled={confirming} onClick={confirmDelivery}>
              <CheckIcon /> {confirming ? 'Confirmando...' : 'Recebi o pedido, sem problemas'}
            </button>
          </div>
        )}
        </div>

        <div className="card order-detail order-section-card">
          <OrderSectionHeader
            icon={<CardsIcon />}
            title="Itens"
            count={order.items.reduce((n, i) => n + i.qty, 0)}
            subtitle="Cartas e produtos incluídos neste pedido"
            tone="ocean"
          />
          <div className="rows">
          {visibleItems.map((i, idx) => (
            <div key={`${i.product}-${idx}`} className="row-card order-item-row">
              {i.imageUrl ? (
                <div className="order-item-thumb">
                  <ImageZoom
                    src={i.imageUrl}
                    zoomSrc={i.imageZoomUrl || i.imageUrl}
                    alt={i.name}
                    className="order-card-img"
                  />
                </div>
              ) : null}
              <div className="row-info">
                <div className="order-item-title-row">
                  <strong>{i.name}</strong>
                  {i.cardNumber && (
                    <span className="pill pill-num" title="Número da carta">
                      #{i.cardNumber}
                    </span>
                  )}
                  {i.setName && (
                    <span className="pill pill-set" title="Coleção / Expansão">
                      {i.setName}
                    </span>
                  )}
                </div>
                <span className="muted">
                  Vendido por {i.sellerName} · {i.qty} × {brl(i.price)}
                  {i.condition ? ` · ${i.condition}` : ''}
                </span>
              </div>
              <span className="price">{brl(i.price * i.qty)}</span>
            </div>
          ))}
        </div>

        {itemsTotalPages > 1 && (
          <div className="order-list-pager">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={safeItemsPage <= 1}
              onClick={() => setItemsPage((p) => Math.max(1, p - 1))}
            >
              Anterior
            </button>
            <span className="muted small">
              Página {safeItemsPage} de {itemsTotalPages} ({order.items.length} itens)
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={safeItemsPage >= itemsTotalPages}
              onClick={() => setItemsPage((p) => Math.min(itemsTotalPages, p + 1))}
            >
              Próxima
            </button>
          </div>
        )}

        {order.notes && (
          <p className="muted"><strong>Observações:</strong> {order.notes}</p>
        )}

        <dl className="totals">
          <div><dt>Subtotal</dt><dd>{brl(order.subtotal)}</dd></div>
          <div><dt>Entrega ({order.deliveryRegion})</dt><dd>{order.deliveryFee === 0 ? 'Grátis' : brl(order.deliveryFee)}</dd></div>
          {!!order.couponDiscount && (
            <div className="totals-discount"><dt>Cupom {order.couponCode}</dt><dd>- {brl(order.couponDiscount)}</dd></div>
          )}
          <div className="grand"><dt>Total</dt><dd>{brl(order.total)}</dd></div>
        </dl>
        </div>

        {order.status === 'pendente' && order.payment && (
          <UnifiedPaymentCard
            order={order}
            onOrderUpdated={applyOrder}
            onRequestCancel={() => {
              setCancelError('');
              setCancelModalOpen(true);
            }}
          />
        )}

        {order.status !== 'cancelado' && order.paymentGroups.length > 0 && (
          <div className="card order-detail order-section-card">
            <OrderSectionHeader
              icon={order.status === 'entregue' || order.payment ? <ShopIcon /> : <CardPayIcon />}
              title={order.status === 'entregue' || order.payment ? 'Lojas e Entrega' : 'Pagamento'}
              subtitle={
                order.paymentGroups.length === 1
                  ? '1 loja participante neste pedido'
                  : `${order.paymentGroups.length} lojas participantes neste pedido`
              }
              tone="sun"
            />
            <div className="payment-groups" style={{ marginTop: 0 }}>
            {order.paymentGroups.map((group) => (
              <PaymentGroupCard
                key={group.seller}
                group={group}
                orderStatus={order.status}
                isUnifiedOrder={Boolean(order.payment)}
                items={order.items.filter((i) => i.seller === group.seller)}
                orderId={order.id}
                canReview={order.status === 'entregue' || Boolean(group.deliveredAt)}
                existingReview={reviews.find((r) => r.seller === group.seller)}
                onOpenReview={(sellerId) => openReviewModal(sellerId)}
                onConfirmReceipt={async (sellerId) => {
                  const updated = await api.confirmGroupReceipt(order.id, sellerId);
                  applyOrder(updated);
                  if (!reviews.some((r) => r.seller === sellerId)) {
                    setReviewModalSellerId(sellerId);
                    setReviewModalOpen(true);
                  }
                }}
                onOpenDispute={(g) => {
                  setDisputeTarget(g);
                  setDisputeReason('');
                  setDisputeError('');
                }}
                onPay={async () => {
                  const { initPoint } = await api.createMpPreference(order.id, group.seller);
                  window.location.href = initPoint;
                }}
                onPayPix={async () => {
                  await api.createMpPix(order.id, group.seller);
                  applyOrder(await api.order(order.id));
                }}
              />
            ))}
          </div>
          </div>
        )}
      </div>

      {reviewModalOpen && reviewableSellers.length > 0 && (
        <OrderReviewModal
          orderId={order.id}
          sellers={reviewableSellers}
          reviews={reviews}
          initialSellerId={reviewModalSellerId}
          onReviewed={(review) => setReviews((rs) => [...rs.filter((x) => x.seller !== review.seller), review])}
          onClose={() => setReviewModalOpen(false)}
        />
      )}

      {justPaid && (
        <PaymentSuccessModal
          sellerName={justPaid.sellerName}
          amount={justPaid.amount}
          waUrl={justPaid.waUrl}
          onClose={() => setJustPaid(null)}
        />
      )}

      {cancelModalOpen && (
        <Modal labelledBy="cancel-order-title" onClose={() => !cancelling && setCancelModalOpen(false)}>
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <h2 id="cancel-order-title" style={{ margin: 0 }}>Cancelar pedido?</h2>
            <p className="muted" style={{ margin: 0 }}>
              O QR Code Pix será invalidado no banco imediatamente e as cartas voltarão para a vitrine.
            </p>
            {cancelError && <p className="error small" role="alert">{cancelError}</p>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 6 }}>
              <button type="button" className="btn btn-ghost" disabled={cancelling} onClick={() => setCancelModalOpen(false)}>
                Voltar
              </button>
              <button
                type="button"
                className="btn btn-blue"
                disabled={cancelling}
                onClick={async () => {
                  setCancelling(true);
                  setCancelError('');
                  try {
                    const updated = await api.cancelOrder(order.id);
                    applyOrder(updated);
                    setCancelModalOpen(false);
                  } catch (err) {
                    setCancelError(err instanceof ApiError ? err.message : 'Não foi possível cancelar o pedido.');
                  } finally {
                    setCancelling(false);
                  }
                }}
              >
                {cancelling ? 'Cancelando...' : 'Sim, cancelar pedido'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {disputeTarget && (
        <Modal labelledBy="dispute-modal-title" onClose={() => !disputeBusy && setDisputeTarget(null)}>
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <h2 id="dispute-modal-title" style={{ margin: 0 }}>Relatar problema — {disputeTarget.sellerName}</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Ao abrir uma disputa, a liberação automática de 5 dias fica pausada até a equipe analisar.
            </p>
            <textarea
              rows={4}
              maxLength={500}
              className="rm-textarea"
              style={{ width: '100%' }}
              placeholder="Descreva o que aconteceu (ex.: carta não chegou, condição divergente, embalagem violada)..."
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
            />
            {disputeError && <p className="error small" role="alert">{disputeError}</p>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" disabled={disputeBusy} onClick={() => setDisputeTarget(null)}>
                Voltar
              </button>
              <button
                type="button"
                className="btn btn-blue"
                disabled={disputeBusy || disputeReason.trim().length < 5}
                onClick={async () => {
                  setDisputeBusy(true);
                  setDisputeError('');
                  try {
                    const updated = await api.disputeGroup(order.id, disputeTarget.seller, disputeReason.trim());
                    applyOrder(updated);
                    setDisputeTarget(null);
                  } catch (err) {
                    setDisputeError(err instanceof ApiError ? err.message : 'Não foi possível registrar a disputa.');
                  } finally {
                    setDisputeBusy(false);
                  }
                }}
              >
                {disputeBusy ? 'Enviando...' : 'Abrir disputa'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
