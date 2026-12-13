import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import SaveSuccessModal from './SaveSuccessModal';
import {
  api,
  brl,
  CONDITION_LABEL,
  EXTENDED_GAMES,
  LANGUAGE_LABEL,
  TOP_GAMES,
  VARIANT_LABEL,
  type GameId,
  type MypArchivedItem,
  type MypArchiveResponse,
  type MypArchiveSummary,
  type MypSyncEvent,
  type MypSyncState,
  type MypSyncSummary,
  type Seller,
} from '../lib/api';
import ImageZoom from './ImageZoom';
import Modal from './Modal';
import ModalHero from './ModalHero';
import { CloseIcon, InfoIcon, ShopIcon, TrashIcon } from './Icons';

const ALL_GAME_LABELS: Record<string, string> = Object.fromEntries([
  ...TOP_GAMES.map((g) => [g.id, g.label]),
  ...EXTENDED_GAMES.map((g) => [g.id, g.label]),
]);

const gameLabel = (id: string) => ALL_GAME_LABELS[id] || id.toUpperCase();

const SYNC_STATE_META: Record<MypSyncState, { label: string; badgeClass: string }> = {
  arquivado: { label: 'Nova (a publicar)', badgeClass: 'myp-pill-archived' },
  alterado: { label: 'Alterada no MYP', badgeClass: 'myp-pill-changed' },
  removido_myp: { label: 'Sumiu do MYP', badgeClass: 'myp-pill-removed' },
  publicado: { label: 'Já na loja', badgeClass: 'myp-pill-published' },
};

function CloudDownloadSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 13v8" />
      <path d="m8 17 4 4 4-4" />
      <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" />
    </svg>
  );
}

function RefreshSvg({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={spinning ? 'myp-spin' : ''}
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function CheckCircleSvg() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

function ArchiveSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="20" height="5" x="2" y="3" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </svg>
  );
}

function PauseSvg() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  );
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Card compacto dentro da coluna de Configurações da Loja no SellerDashboard */
export function MypStoreConfigCard({
  seller,
  summary,
  onOpenPanel,
}: {
  seller: Seller;
  summary: MypArchiveSummary | null;
  onOpenPanel: () => void;
}) {
  const pendingCount = (summary?.arquivado ?? 0) + (summary?.alterado ?? 0) + (summary?.removido_myp ?? 0);

  return (
    <div className="panel myp-config-card">
      <div className="myp-config-head">
        <div className="myp-config-icon">
          <ArchiveSvg />
        </div>
        <div>
          <h3>Loja MYP Arquivada</h3>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: '.86rem' }}>
            {seller.mypUsername
              ? `Vinculada a mypcards.com/${seller.mypUsername}`
              : 'Traga suas singles do MYP para revisar antes de publicar.'}
          </p>
        </div>
      </div>

      {seller.mypUsername && summary ? (
        <div className="myp-config-stats">
          <span className="myp-mini-stat">
            <strong>{summary.totalOnMyp ?? (summary.arquivado + summary.publicado + summary.alterado)}</strong> no MYP
          </span>
          <span className="myp-mini-stat myp-mini-stat-ok">
            <strong>{summary.inStore ?? (summary.publicado + summary.alterado)}</strong> ativas no Itacaré
          </span>
          <span className="myp-mini-stat myp-mini-stat-accent">
            <strong>{pendingCount}</strong> para revisar
          </span>
          {(summary.baixarMyp ?? 0) > 0 && (
            <span className="myp-mini-stat myp-mini-stat-accent">
              <strong>{summary.baixarMyp}</strong> baixar no MYP
            </span>
          )}
        </div>
      ) : (
        <p className="muted" style={{ margin: '10px 0 0', fontSize: '.84rem', lineHeight: 1.45 }}>
          Suas cartas ficam arquivadas aqui para conferência. Nada vai para a vitrine sem seu clique manual. Singles têm <strong>taxa 0%</strong>.
        </p>
      )}

      <div className="myp-config-actions">
        <button type="button" className="btn btn-blue btn-sm" onClick={onOpenPanel}>
          <CloudDownloadSvg />
          {seller.mypUsername ? 'Abrir estoque arquivado' : 'Importar minha loja do MYP'}
        </button>
      </div>
    </div>
  );
}

interface MypItemRowProps {
  item: MypArchivedItem;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onSaveEdit: (id: string, price: number, stock: number) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function MypArchiveRow({ item, selected, onToggleSelect, onSaveEdit, onRemove }: MypItemRowProps) {
  const [priceStr, setPriceStr] = useState(String(item.customPrice));
  const [stockStr, setStockStr] = useState(String(item.customStock));
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setPriceStr(String(item.customPrice));
    setStockStr(String(item.customStock));
  }, [item.customPrice, item.customStock]);

  const commitEdit = async () => {
    const parsedPrice = Number.parseFloat(priceStr.replace(',', '.'));
    const parsedStock = Number.parseInt(stockStr, 10);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0.1 || !Number.isFinite(parsedStock) || parsedStock < 0) {
      setPriceStr(String(item.customPrice));
      setStockStr(String(item.customStock));
      return;
    }
    const roundedPrice = Math.round(parsedPrice * 100) / 100;
    if (Math.abs(roundedPrice - item.customPrice) < 0.005 && parsedStock === item.customStock) return;
    setSaving(true);
    try {
      await onSaveEdit(item.id, roundedPrice, parsedStock);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1200);
    } finally {
      setSaving(false);
    }
  };

  const stateMeta = SYNC_STATE_META[item.syncState];
  const priceDiffersFromPublished =
    item.syncState === 'alterado' && item.publishedPrice !== null && Math.abs(item.publishedPrice - item.customPrice) >= 0.005;
  const stockDiffersFromPublished =
    item.syncState === 'alterado' && item.publishedStock !== null && item.publishedStock !== item.customStock;

  return (
    <div className={`myp-item-card ${selected ? 'is-selected' : ''} ${item.syncState === 'removido_myp' ? 'is-removed' : ''}`}>
      <div className="myp-item-check">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect(item.id)}
          aria-label={`Selecionar ${item.name}`}
        />
      </div>

      <div className="myp-item-thumb-btn">
        <ImageZoom src={item.imageUrl} zoomSrc={item.imageZoomUrl || item.imageUrl} alt={item.name} />
      </div>

      <div className="myp-item-info">
        <div className="myp-item-title-row">
          <strong className="myp-item-name">{item.name}</strong>
          <span className={`myp-pill ${stateMeta.badgeClass}`}>{stateMeta.label}</span>
          {item.syncState === 'publicado' && item.soldOutInStore ? (
            <span className="myp-pill myp-pill-changed">Vendida no Itacaré</span>
          ) : item.syncState === 'publicado' && item.inactiveInStore ? (
            <span className="myp-pill myp-pill-changed">Pausada no Itacaré</span>
          ) : item.syncState === 'publicado' && (item.soldPendingMypQty ?? 0) > 0 ? (
            <span className="myp-pill myp-pill-changed">
              Vendeu {item.soldPendingMypQty} un. no Itacaré
            </span>
          ) : null}
        </div>
        <div className="myp-item-meta">
          <span className="myp-tag-game">{gameLabel(item.game)}</span>
          {item.setName && <span>{item.setName}</span>}
          {item.cardNumber && <span className="myp-tag-num">#{item.cardNumber}</span>}
        </div>
        <div className="myp-item-badges">
          <span className="myp-badge">{CONDITION_LABEL[item.condition] || item.condition}</span>
          {item.cardLanguage && <span className="myp-badge">{LANGUAGE_LABEL[item.cardLanguage] || item.cardLanguage}</span>}
          {item.variant !== 'normal' && <span className="myp-badge myp-badge-variant">{VARIANT_LABEL[item.variant] || item.variant}</span>}
          <span className="myp-badge myp-badge-ref">MYP: {brl(item.mypPrice)} · {item.mypStock} un</span>
        </div>
        {item.syncState === 'alterado' && (priceDiffersFromPublished || stockDiffersFromPublished) && (
          <div className="myp-diff-callout">
            {priceDiffersFromPublished && (
              <span>Vitrine: <s>{brl(item.publishedPrice!)}</s> → <strong>{brl(item.customPrice)}</strong></span>
            )}
            {stockDiffersFromPublished && (
              <span>
                Estoque: <s>{item.publishedStock}</s> → <strong>{item.customStock} un</strong>
                {item.publishedStock !== null && item.customStock > item.publishedStock && (
                  <span className="myp-qty-delta">
                    +{item.customStock - item.publishedStock} nova{item.customStock - item.publishedStock === 1 ? '' : 's'}
                  </span>
                )}
              </span>
            )}
          </div>
        )}
        {item.syncState === 'publicado' && item.soldOutInStore ? (
          <div className="myp-diff-callout">
            <span>
              Esta carta já esgotou na sua loja do Itacaré (0 un.), mas ainda aparece com <strong>{item.mypStock} un.</strong> no MYP — lembre de remover lá.
              {item.mypUrl && (
                <>
                  {' '}
                  <a href={`https://mypcards.com${item.mypUrl}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', fontWeight: 700 }}>
                    Abrir no MYP ↗
                  </a>
                </>
              )}
            </span>
          </div>
        ) : item.syncState === 'publicado' && item.inactiveInStore ? (
          <div className="myp-diff-callout">
            <span>
              Esta carta está pausada/zerada na sua loja do Itacaré, mas ainda aparece com <strong>{item.mypStock} un.</strong> no MYP — remova lá se não estiver mais disponível.
              {item.mypUrl && (
                <>
                  {' '}
                  <a href={`https://mypcards.com${item.mypUrl}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', fontWeight: 700 }}>
                    Abrir no MYP ↗
                  </a>
                </>
              )}
            </span>
          </div>
        ) : item.syncState === 'publicado' && (item.soldPendingMypQty ?? 0) > 0 ? (
          <div className="myp-diff-callout">
            <span>
              Você vendeu <strong>{item.soldPendingMypQty} un.</strong> desta carta no Itacaré (restam <strong>{item.publishedStock ?? 0} un.</strong> aqui), mas o MYP ainda mostra <strong>{item.mypStock} un.</strong> — lembre de dar baixa lá.
              {item.mypUrl && (
                <>
                  {' '}
                  <a href={`https://mypcards.com${item.mypUrl}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', fontWeight: 700 }}>
                    Abrir no MYP ↗
                  </a>
                </>
              )}
            </span>
          </div>
        ) : null}
        {item.syncState === 'removido_myp' && (
          <div className="myp-removed-callout">
            Esta carta sumiu da sua loja no MYP (provavelmente vendida lá). O estoque aqui não é baixado sozinho — clique em Pausar para tirar da vitrine.
          </div>
        )}
      </div>

      <div className="myp-item-controls">
        {item.syncState === 'publicado' ? (
          <div className="myp-published-readonly">
            <strong>{brl(item.publishedPrice ?? item.customPrice)}</strong>
            <small className="muted">{item.publishedStock ?? item.customStock} un · Edite em Meus anúncios</small>
          </div>
        ) : item.syncState !== 'removido_myp' ? (
          <>
            <label className="myp-inline-field">
              <span>Preço (R$)</span>
              <input
                type="number"
                step="0.01"
                min="0.10"
                value={priceStr}
                disabled={saving}
                onChange={(e) => setPriceStr(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === 'Enter') void commitEdit(); }}
              />
            </label>
            <label className="myp-inline-field myp-inline-stock">
              <span>Qtd</span>
              <input
                type="number"
                step="1"
                min="0"
                value={stockStr}
                disabled={saving}
                onChange={(e) => setStockStr(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === 'Enter') void commitEdit(); }}
              />
            </label>
          </>
        ) : null}
        <div className="myp-item-row-actions">
          {savedFlash && <span className="myp-saved-ok">Salvo</span>}
          <button
            type="button"
            className="table-btn danger"
            onClick={() => void onRemove(item.id)}
            title="Remover do arquivo (não exclui anúncios já publicados)"
            aria-label={`Remover ${item.name} do arquivo`}
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MypStoreImportPanel({
  seller,
  onProductsChanged,
  onSummaryChanged,
  onClose,
}: {
  seller: Seller;
  onProductsChanged: () => void;
  onSummaryChanged?: (summary: MypArchiveSummary | null, mypUsername: string | null) => void;
  onClose?: () => void;
}) {
  const [archive, setArchive] = useState<MypArchiveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filtros
  const [filterState, setFilterState] = useState<MypSyncState | 'baixar_myp' | 'all'>('arquivado');
  const [filterGame, setFilterGame] = useState<GameId | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  // Seleção em lote
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Conectar / Sync SSE
  const [mypInput, setMypInput] = useState(seller.mypUsername || '');
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ game?: string; page?: number; foundCount: number; message: string }>({
    foundCount: 0,
    message: '',
  });
  const [lastSyncSummary, setLastSyncSummary] = useState<MypSyncSummary | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Ajuste de preço em lote
  const [customPercent, setCustomPercent] = useState('-5');
  const [applyingPrice, setApplyingPrice] = useState(false);
  const [appliedPercent, setAppliedPercent] = useState<number | null>(null);

  // Publicação manual / Pausa / Desvínculo
  const [publishConfirm, setPublishConfirm] = useState<{
    mode: 'selected' | 'all_arquivado' | 'all_alterado';
    count: number;
    label: string;
  } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState('');
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const onSummaryChangedRef = useRef(onSummaryChanged);
  onSummaryChangedRef.current = onSummaryChanged;

  const loadArchive = useCallback(
    async (opts?: { resetSelection?: boolean; overrideState?: MypSyncState | 'baixar_myp' | 'all'; overridePage?: number }) => {
      const targetState = opts?.overrideState ?? filterState;
      const targetPage = opts?.overridePage ?? page;
      setLoading(true);
      try {
        const res = await api.mypImportArchive({
          syncState: targetState === 'all' ? undefined : targetState,
          game: filterGame || undefined,
          q: searchQuery || undefined,
          page: targetPage,
          limit: 50,
        });
        setArchive(res);
        onSummaryChangedRef.current?.(res.summary, res.mypUsername);
        if (opts?.resetSelection) setSelectedIds(new Set());
      } catch (err: any) {
        setError(err?.message || 'Não foi possível carregar o arquivo do MYP.');
      } finally {
        setLoading(false);
      }
    },
    [filterState, filterGame, searchQuery, page],
  );

  useEffect(() => {
    void loadArchive({ resetSelection: true });
  }, [loadArchive]);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const startSync = async (overrideInput?: string) => {
    const raw = (overrideInput ?? mypInput).trim();
    if (!raw && !archive?.mypUsername) {
      setError('Cole o link ou usuário da sua loja no MYP Cards (ex: https://mypcards.com/SuaLoja).');
      return;
    }

    setError('');
    setNotice('');
    setLastSyncSummary(null);
    setSyncing(true);
    setSyncStatus({ foundCount: 0, message: 'Conectando na vitrine pública do MYP Cards...' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await api.mypImportSyncStream(
        raw || undefined,
        (ev: MypSyncEvent) => {
          if (ev.type === 'start') {
            setSyncStatus({
              foundCount: 0,
              message: `Loja ${ev.mypUsername} encontrada (${ev.games.map(gameLabel).join(', ')}). Lendo cartas...`,
            });
          } else if (ev.type === 'progress') {
            setSyncStatus({
              game: gameLabel(ev.game),
              page: ev.page,
              foundCount: ev.foundCount,
              message: `Lendo ${gameLabel(ev.game)} — página ${ev.page} (${ev.foundCount} single${ev.foundCount === 1 ? '' : 's'} encontrada${ev.foundCount === 1 ? '' : 's'})...`,
            });
          } else if (ev.type === 'done') {
            setLastSyncSummary(ev.summary);
            const inStore = ev.summary.jaNaLoja ?? (ev.summary.iguais + ev.summary.alteradas);
            const parts: string[] = [`${ev.summary.totalFound} carta(s) agora no MYP`];
            if (inStore > 0) parts.push(`${inStore} já na sua loja Itacaré`);
            if (ev.summary.novas > 0) parts.push(`${ev.summary.novas} nova(s) para publicar`);
            if (ev.summary.alteradas > 0) {
              const qtyHint =
                ev.summary.newStockUnits && ev.summary.newStockUnits > 0
                  ? ` (+${ev.summary.newStockUnits} un. nova${ev.summary.newStockUnits === 1 ? '' : 's'})`
                  : '';
              parts.push(`${ev.summary.alteradas} alterada(s) no MYP${qtyHint}`);
            }
            if (ev.summary.removidas > 0) parts.push(`${ev.summary.removidas} sumiram do MYP`);
            setNotice(`Sincronização concluída: ${parts.join(' · ')}. Cartas que já estão na sua loja foram reconhecidas automaticamente e não serão duplicadas.`);
          } else if (ev.type === 'error') {
            setError(ev.message);
          }
        },
        controller.signal,
      );

      onProductsChanged();
      setPage(1);
      // Seleciona automaticamente a aba mais útil após o sync
      const fresh = await api.mypImportArchive({ page: 1, limit: 50 });
      const nextTab: MypSyncState | 'all' =
        fresh.summary.arquivado > 0
          ? 'arquivado'
          : fresh.summary.alterado > 0
            ? 'alterado'
            : fresh.summary.removido_myp > 0
              ? 'removido_myp'
              : 'all';
      setFilterState(nextTab);
      await loadArchive({ resetSelection: true, overrideState: nextTab, overridePage: 1 });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setNotice('Sincronização cancelada.');
      } else {
        setError(err?.message || 'Erro ao buscar loja no MYP Cards.');
      }
    } finally {
      setSyncing(false);
      abortRef.current = null;
    }
  };

  const handleConnectSubmit = (e: FormEvent) => {
    e.preventDefault();
    void startSync(mypInput);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOnPageSelected = useMemo(() => {
    if (!archive || archive.items.length === 0) return false;
    return archive.items.every((it) => selectedIds.has(it.id));
  }, [archive, selectedIds]);

  const toggleSelectPage = () => {
    if (!archive) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        for (const it of archive.items) next.delete(it.id);
      } else {
        for (const it of archive.items) next.add(it.id);
      }
      return next;
    });
  };

  const handleSaveItem = async (id: string, customPrice: number, customStock: number) => {
    setError('');
    setAppliedPercent(null);
    const updated = await api.mypImportUpdateItem(id, { customPrice, customStock });
    setArchive((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) => (it.id === id ? updated : it)),
          }
        : prev,
    );
  };

  const handleRemoveItem = async (id: string) => {
    setError('');
    await api.mypImportDeleteItems([id]);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    await loadArchive();
  };

  const handleBulkPrice = async (percent: number) => {
    if (!Number.isFinite(percent) || percent < -90 || percent > 200) {
      setError('Informe um percentual entre -90% e +200%.');
      return;
    }
    setApplyingPrice(true);
    setError('');
    setNotice('');
    try {
      const payload =
        selectedIds.size > 0
          ? { percent, itemIds: [...selectedIds] }
          : {
              percent,
              scope: (filterState === 'alterado' ? 'all_alterado' : filterState === 'arquivado' ? 'all_arquivado' : 'all') as
                | 'all_arquivado'
                | 'all_alterado'
                | 'all',
              game: filterGame || undefined,
            };
      const res = await api.mypImportBulkPrice(payload);
      setAppliedPercent(percent);
      setNotice(
        percent === 0
          ? `Preço original do MYP restaurado em ${res.updatedCount} carta(s) do arquivo.`
          : `Ajuste de ${percent > 0 ? `+${percent}%` : `${percent}%`} aplicado em ${res.updatedCount} carta(s) do arquivo (ainda não publicado).`,
      );
      await loadArchive();
    } catch (err: any) {
      setError(err?.message || 'Erro ao ajustar preços em lote.');
    } finally {
      setApplyingPrice(false);
    }
  };

  const eligibleSelectedIds = useMemo(() => {
    if (!archive) return [];
    return archive.items
      .filter((it) => selectedIds.has(it.id) && (it.syncState === 'arquivado' || it.syncState === 'alterado'))
      .map((it) => it.id);
  }, [archive, selectedIds]);

  const executePublish = async () => {
    if (!publishConfirm) return;
    setPublishing(true);
    setError('');
    setNotice('');
    setPublishProgress('Publicando na vitrine...');

    let totalPublished = 0;
    let totalUpdated = 0;
    let totalErrors = 0;

    try {
      let keepGoing = true;
      let loops = 0;
      while (keepGoing && loops < 20) {
        loops++;
        const res = await api.mypImportPublish({
          mode: publishConfirm.mode,
          itemIds: publishConfirm.mode === 'selected' ? eligibleSelectedIds : undefined,
          game: publishConfirm.mode !== 'selected' && filterGame ? filterGame : undefined,
        });
        totalPublished += res.publishedCount;
        totalUpdated += res.updatedCount;
        totalErrors += res.errors.length;

        if (publishConfirm.mode === 'selected' || res.remainingCount <= 0 || (res.publishedCount === 0 && res.updatedCount === 0)) {
          keepGoing = false;
        } else {
          setPublishProgress(`Publicadas ${totalPublished + totalUpdated}... restam ${res.remainingCount} carta(s)...`);
        }
      }

      setPublishConfirm(null);
      setSelectedIds(new Set());
      const msgs: string[] = [];
      if (totalPublished > 0) msgs.push(`${totalPublished} carta(s) publicada(s) na vitrine`);
      if (totalUpdated > 0) msgs.push(`${totalUpdated} anúncio(s) atualizado(s)`);
      if (totalErrors > 0) msgs.push(`${totalErrors} com erro`);
      setNotice(msgs.length > 0 ? `${msgs.join(' · ')}.` : 'Nenhuma carta precisou ser publicada.');
      onProductsChanged();
      await loadArchive({ resetSelection: true });
    } catch (err: any) {
      setError(err?.message || 'Erro ao publicar cartas na vitrine.');
    } finally {
      setPublishing(false);
      setPublishProgress('');
    }
  };

  const handlePauseRemoved = async (mode: 'selected' | 'all_removido') => {
    setError('');
    setNotice('');
    try {
      const res = await api.mypImportPauseRemoved({
        mode,
        itemIds: mode === 'selected' ? [...selectedIds] : undefined,
      });
      setNotice(`${res.pausedCount} anúncio(s) pausado(s) na vitrine (estoque zerado).`);
      onProductsChanged();
      await loadArchive({ resetSelection: true });
    } catch (err: any) {
      setError(err?.message || 'Erro ao pausar cartas na vitrine.');
    }
  };

  const handleUnlink = async () => {
    setUnlinking(true);
    setError('');
    try {
      await api.mypImportUnlink();
      setUnlinkOpen(false);
      setMypInput('');
      setLastSyncSummary(null);
      setNotice('Loja MYP desvinculada e arquivo limpo. Seus anúncios já publicados na vitrine foram mantidos.');
      onProductsChanged();
      await loadArchive({ resetSelection: true });
    } catch (err: any) {
      setError(err?.message || 'Erro ao desvincular loja MYP.');
    } finally {
      setUnlinking(false);
    }
  };

  const isLinked = Boolean(archive?.mypUsername);
  const summary = archive?.summary;

  useEffect(() => {
    setAppliedPercent(null);
  }, [filterState, filterGame]);

  const activePricePercent = useMemo<number | null>(() => {
    if (appliedPercent !== null) return appliedPercent;
    const editable = (archive?.items ?? []).filter(
      (it) => it.syncState === 'arquivado' || it.syncState === 'alterado',
    );
    if (editable.length === 0) return null;
    const matchesPreset = (pct: number) =>
      editable.every((it) => {
        const expected = Math.max(0.1, Math.round(it.mypPrice * (1 + pct / 100) * 100) / 100);
        return Math.abs(it.customPrice - expected) < 0.01;
      });
    if (matchesPreset(0)) return 0;
    if (matchesPreset(-5)) return -5;
    if (matchesPreset(-10)) return -10;
    return null;
  }, [appliedPercent, archive]);

  const isCustomPercentActive =
    activePricePercent !== null &&
    activePricePercent !== 0 &&
    activePricePercent !== -5 &&
    activePricePercent !== -10;

  return (
    <div className="panel myp-import-panel">
      <div className="panel-head">
        <div className="seller-products-head-title">
          <ArchiveSvg />
          <h3>Importar Loja do MYP Cards</h3>
          {archive?.mypUsername && (
            <span className="myp-linked-badge">mypcards.com/{archive.mypUsername}</span>
          )}
        </div>
        {onClose && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Fechar painel MYP">
            <CloseIcon /> Fechar
          </button>
        )}
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      <SaveSuccessModal
        open={Boolean(notice)}
        onClose={() => setNotice('')}
        kicker="MYP CARDS"
        title="Operação concluída!"
        subtitle={notice}
      />

      {/* Estado de progresso SSE ao vivo */}
      {syncing && (
        <div className="myp-sync-progress" role="status" aria-live="polite">
          <div className="myp-sync-progress-head">
            <div className="myp-sync-progress-title">
              <RefreshSvg spinning />
              <strong>Escaneando sua loja no MYP Cards...</strong>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => abortRef.current?.abort()}
            >
              Cancelar
            </button>
          </div>
          <p className="muted" style={{ margin: '6px 0 10px', fontSize: '.9rem' }}>{syncStatus.message}</p>
          <div className="myp-progress-track">
            <div className="myp-progress-bar" />
          </div>
          <small className="muted">
            As cartas estão sendo arquivadas aqui para conferência — nada será publicado na vitrine automaticamente.
          </small>
        </div>
      )}

      {/* Estado 1: Não vinculado (Empty State rico) */}
      {!syncing && !loading && !isLinked && (
        <div className="myp-empty-state">
          <div className="myp-empty-hero">
            <div className="myp-empty-icon">
              <CloudDownloadSvg />
            </div>
            <div>
              <h4>Traga todo o seu estoque de singles do MYP em segundos</h4>
              <p className="muted">
                Cole o link ou nome de usuário da sua vitrine pública no MYP Cards. Nós lemos todas as suas cartas avulsas
                (multi-TCG) e guardamos <strong>arquivadas aqui</strong> para você revisar preços e estoque antes de publicar.
              </p>
            </div>
          </div>

          <form className="myp-connect-form" onSubmit={handleConnectSubmit}>
            <input
              type="text"
              value={mypInput}
              onChange={(e) => setMypInput(e.target.value)}
              placeholder="Ex: https://mypcards.com/SuaLoja ou SuaLoja"
              aria-label="Link ou usuário da loja no MYP Cards"
              required
            />
            <button type="submit" className="btn btn-blue">
              <CloudDownloadSvg /> Buscar minha loja no MYP
            </button>
          </form>

          <div className="myp-empty-guarantees">
            <div className="myp-guarantee">
              <CheckCircleSvg />
              <span><strong>Publicação 100% manual:</strong> nada vai para a vitrine sem sua conferência.</span>
            </div>
            <div className="myp-guarantee">
              <CheckCircleSvg />
              <span><strong>Singles taxa 0%:</strong> aproveite para ajustar preços em lote e vender mais rápido.</span>
            </div>
            <div className="myp-guarantee">
              <CheckCircleSvg />
              <span><strong>Re-sync inteligente:</strong> detecta cartas novas, preços alterados e cartas vendidas no MYP.</span>
            </div>
          </div>
        </div>
      )}

      {/* Skeleton inicial */}
      {loading && !archive && !syncing && (
        <div className="myp-skeleton-list" aria-busy="true">
          <div className="myp-skeleton-bar" />
          <div className="myp-skeleton-row" />
          <div className="myp-skeleton-row" />
          <div className="myp-skeleton-row" />
        </div>
      )}

      {/* Estado 2: Loja Vinculada e Arquivada */}
      {!syncing && isLinked && archive && summary && (
        <div className="myp-archive-body">
          <div className="myp-archive-topbar">
            <div className="myp-archive-origin">
              <a
                href={`https://mypcards.com/${archive.mypUsername}`}
                target="_blank"
                rel="noopener noreferrer"
                className="myp-origin-link"
              >
                <ShopIcon /> mypcards.com/{archive.mypUsername}
              </a>
              <span className="muted" style={{ fontSize: '.84rem' }}>
                No MYP agora: <strong>{summary.totalOnMyp ?? (summary.arquivado + summary.publicado + summary.alterado)}</strong> · Ativas no Itacaré: <strong>{summary.inStore ?? (summary.publicado + summary.alterado)}</strong>{(summary.baixarMyp ?? 0) > 0 ? <> · Baixar no MYP: <strong>{summary.baixarMyp}</strong></> : null} · Novas p/ publicar: <strong>{summary.arquivado}</strong> · Última leitura: {formatDateTime(archive.lastSyncedAt)}
              </span>
            </div>
            <div className="myp-archive-top-actions">
              <button type="button" className="btn btn-blue btn-sm" onClick={() => void startSync(archive.mypUsername || '')}>
                <RefreshSvg /> Sincronizar novamente
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setUnlinkOpen(true)}>
                Desvincular
              </button>
            </div>
          </div>

          {lastSyncSummary && (lastSyncSummary.skippedNonSingles > 0 || lastSyncSummary.skippedNoImage > 0) && (
            <div className="myp-info-strip">
              <InfoIcon />
              <span>
                {lastSyncSummary.skippedNonSingles > 0 && `${lastSyncSummary.skippedNonSingles} item(ns) não-avulso(s) (selados/acessórios) ignorado(s). `}
                {lastSyncSummary.skippedNoImage > 0 && `${lastSyncSummary.skippedNoImage} carta(s) sem foto oficial no MYP ignorada(s).`}
              </span>
            </div>
          )}

          {(filterState === 'alterado' || filterState === 'removido_myp' || filterState === 'baixar_myp') && (
            <div className="myp-info-strip">
              <InfoIcon />
              <span>
                {filterState === 'removido_myp'
                  ? 'Vendas no MYP não removem estoque da sua loja Itacaré automaticamente. Use "Pausar" abaixo para tirar da vitrine as cartas que já vendeu lá.'
                  : filterState === 'baixar_myp'
                    ? 'Estas cartas já venderam ou foram pausadas na sua loja do Itacaré, mas ainda aparecem com estoque no MYP. Remova/baixe lá no MYP e depois clique em "Sincronizar novamente".'
                    : 'Alterações de preço ou estoque no MYP não sobrescrevem sua loja Itacaré automaticamente. Revise abaixo e clique em "Aplicar" só no que quiser atualizar.'}
              </span>
            </div>
          )}

          {/* Pills clicáveis por estado */}
          <div className="myp-state-tabs" role="tablist" aria-label="Filtrar arquivo por status">
            {(
              [
                { id: 'arquivado', label: 'Novas (a publicar)', count: summary.arquivado, styleId: 'arquivado' },
                { id: 'alterado', label: 'Alteradas no MYP', count: summary.alterado, styleId: 'alterado' },
                { id: 'removido_myp', label: 'Sumiram do MYP', count: summary.removido_myp, styleId: 'removido_myp' },
                { id: 'baixar_myp', label: 'Baixar no MYP', count: summary.baixarMyp ?? 0, styleId: 'alterado' },
                { id: 'publicado', label: 'Ativas no Itacaré', count: summary.publicado, styleId: 'publicado' },
                { id: 'all', label: 'Todas', count: summary.total, styleId: 'all' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filterState === tab.id}
                className={`myp-state-tab ${filterState === tab.id ? 'is-active' : ''} myp-state-tab-${tab.styleId}`}
                onClick={() => {
                  setFilterState(tab.id);
                  setPage(1);
                }}
              >
                <span>{tab.label}</span>
                <strong>{tab.count}</strong>
              </button>
            ))}
          </div>

          {/* Filtros + Ajuste de preço em lote */}
          <div className="myp-toolbar">
            <div className="myp-toolbar-filters">
              <input
                type="search"
                className="myp-search-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar carta, coleção ou número..."
                aria-label="Buscar no arquivo MYP"
              />
              {summary.games.length > 1 && (
                <select
                  className="myp-game-select"
                  value={filterGame}
                  onChange={(e) => {
                    setFilterGame(e.target.value as GameId | '');
                    setPage(1);
                  }}
                  aria-label="Filtrar por jogo"
                >
                  <option value="">Todos os jogos ({summary.total})</option>
                  {summary.games.map((g) => (
                    <option key={g.game} value={g.game}>
                      {gameLabel(g.game)} ({g.count})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {filterState !== 'removido_myp' && filterState !== 'publicado' && filterState !== 'baixar_myp' && (
              <div className="myp-price-tools">
                <div className="myp-price-label-row">
                  <span className="myp-price-label">
                    Ajuste em lote {selectedIds.size > 0 ? `(${selectedIds.size} sel.)` : '(aba atual)'}:
                  </span>
                  {activePricePercent !== null && (
                    <span className="myp-price-active-pill">
                      <CheckCircleSvg />
                      {activePricePercent === 0
                        ? 'Ativo: Preço MYP'
                        : `Ativo: ${activePricePercent > 0 ? `+${activePricePercent}%` : `${activePricePercent}%`} sobre o MYP`}
                    </span>
                  )}
                </div>
                <div className="myp-price-chips" role="group" aria-label="Ajuste percentual de preço em lote">
                  <button
                    type="button"
                    aria-pressed={activePricePercent === 0}
                    className={`myp-chip-btn ${activePricePercent === 0 ? 'is-active' : ''}`}
                    disabled={applyingPrice}
                    onClick={() => void handleBulkPrice(0)}
                  >
                    {activePricePercent === 0 && <CheckCircleSvg />}
                    Preço MYP
                  </button>
                  <button
                    type="button"
                    aria-pressed={activePricePercent === -5}
                    className={`myp-chip-btn myp-chip-highlight ${activePricePercent === -5 ? 'is-active' : ''}`}
                    disabled={applyingPrice}
                    onClick={() => void handleBulkPrice(-5)}
                  >
                    {activePricePercent === -5 && <CheckCircleSvg />}
                    -5%
                  </button>
                  <button
                    type="button"
                    aria-pressed={activePricePercent === -10}
                    className={`myp-chip-btn myp-chip-highlight ${activePricePercent === -10 ? 'is-active' : ''}`}
                    disabled={applyingPrice}
                    onClick={() => void handleBulkPrice(-10)}
                  >
                    {activePricePercent === -10 && <CheckCircleSvg />}
                    -10%
                  </button>
                  <div className="myp-custom-pct">
                    <input
                      type="number"
                      min="-90"
                      max="200"
                      step="1"
                      value={customPercent}
                      onChange={(e) => setCustomPercent(e.target.value)}
                      aria-label="Percentual personalizado"
                    />
                    <span>%</span>
                    <button
                      type="button"
                      aria-pressed={isCustomPercentActive}
                      className={`myp-chip-btn ${isCustomPercentActive ? 'is-active' : ''}`}
                      disabled={applyingPrice}
                      onClick={() => void handleBulkPrice(Number.parseFloat(customPercent))}
                    >
                      {isCustomPercentActive && <CheckCircleSvg />}
                      Aplicar
                    </button>
                  </div>
                </div>
                <small className="muted">Dica: singles aqui têm taxa 0% — repassar 5% a 10% ajuda a vender mais rápido.</small>
              </div>
            )}
          </div>

          {/* Barra de seleção + Ação manual principal */}
          <div className="myp-action-bar">
            <label className="myp-select-all">
              <input
                type="checkbox"
                checked={allOnPageSelected}
                onChange={toggleSelectPage}
                disabled={archive.items.length === 0}
              />
              <span>
                {selectedIds.size > 0
                  ? `${selectedIds.size} selecionada${selectedIds.size === 1 ? '' : 's'}`
                  : 'Selecionar página'}
              </span>
            </label>

            <div className="myp-action-buttons">
              {eligibleSelectedIds.length > 0 && filterState !== 'removido_myp' && filterState !== 'publicado' && filterState !== 'baixar_myp' && (
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  onClick={() =>
                    setPublishConfirm({
                      mode: 'selected',
                      count: eligibleSelectedIds.length,
                      label:
                        filterState === 'alterado'
                          ? `Aplicar alterações de ${eligibleSelectedIds.length} carta(s) na vitrine`
                          : `Publicar ${eligibleSelectedIds.length} carta(s) selecionada(s) na vitrine`,
                    })
                  }
                >
                  <CheckCircleSvg />
                  {filterState === 'alterado'
                    ? `Aplicar selecionadas (${eligibleSelectedIds.length})`
                    : `Publicar selecionadas (${eligibleSelectedIds.length})`}
                </button>
              )}

              {(filterState === 'arquivado' || filterState === 'all') && summary.arquivado > 0 && (
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  onClick={() =>
                    setPublishConfirm({
                      mode: 'all_arquivado',
                      count: summary.arquivado,
                      label: `Publicar apenas as ${summary.arquivado} carta(s) nova(s) na vitrine (cartas que já estão na sua loja não serão duplicadas)`,
                    })
                  }
                >
                  <CheckCircleSvg /> Publicar só as novas ({summary.arquivado})
                </button>
              )}

              {filterState === 'alterado' && summary.alterado > 0 && (
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  onClick={() =>
                    setPublishConfirm({
                      mode: 'all_alterado',
                      count: summary.alterado,
                      label: `Atualizar todas as ${summary.alterado} carta(s) alterada(s) na vitrine`,
                    })
                  }
                >
                  <RefreshSvg /> Aplicar todas alterações ({summary.alterado})
                </button>
              )}

              {filterState === 'removido_myp' && summary.removido_myp > 0 && (
                <>
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void handlePauseRemoved('selected')}
                    >
                      <PauseSvg /> Pausar selecionadas ({selectedIds.size})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handlePauseRemoved('all_removido')}
                  >
                    <PauseSvg /> Pausar todas na vitrine ({summary.removido_myp})
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Lista de cartas */}
          {archive.items.length === 0 ? (
            <div className="myp-list-empty">
              <p className="muted">
                {searchQuery
                  ? `Nenhuma carta encontrada para "${searchQuery}" nesta aba.`
                  : filterState === 'arquivado'
                    ? 'Nenhuma carta pendente de publicação. Tudo que estava arquivado já foi conferido!'
                    : filterState === 'alterado'
                      ? 'Nenhuma alteração de preço ou estoque detectada no último sync.'
                      : filterState === 'removido_myp'
                        ? 'Nenhuma carta publicada sumiu do MYP.'
                        : filterState === 'baixar_myp'
                          ? 'Tudo em dia! Nenhuma carta vendida/pausada no Itacaré está sobrando no MYP.'
                          : 'Nenhuma carta nesta aba.'}
              </p>
            </div>
          ) : (
            <div className="myp-items-list">
              {archive.items.map((item) => (
                <MypArchiveRow
                  key={item.id}
                  item={item}
                  selected={selectedIds.has(item.id)}
                  onToggleSelect={toggleSelect}
                  onSaveEdit={handleSaveItem}
                  onRemove={handleRemoveItem}
                />
              ))}
            </div>
          )}

          {/* Paginação */}
          {archive.pagination.totalPages > 1 && (
            <div className="myp-pagination">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </button>
              <span className="muted">
                Página {archive.pagination.page} de {archive.pagination.totalPages} ({archive.pagination.total} cartas)
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page >= archive.pagination.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </div>
      )}

      {/* Modal de confirmação de publicação manual */}
      {publishConfirm && (
        <Modal
          labelledBy="myp-confirm-publish-title"
          onClose={() => { if (!publishing) setPublishConfirm(null); }}
          panelClassName="modal-tone-blue"
        >
          <div className="admin-form">
            <ModalHero
              titleId="myp-confirm-publish-title"
              tone="blue"
              title="Confirmar publicação na vitrine?"
              subtitle={`${publishConfirm.label}. Cartas avulsas entram direto na vitrine com taxa 0%.`}
              icon={<CheckCircleSvg />}
            />
            {publishProgress && <p className="muted" style={{ textAlign: 'center' }}>{publishProgress}</p>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={publishing}
                onClick={() => setPublishConfirm(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-blue"
                disabled={publishing}
                onClick={() => void executePublish()}
              >
                {publishing ? 'Publicando...' : 'Confirmar e publicar'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal de confirmação de desvínculo */}
      {unlinkOpen && (
        <Modal
          labelledBy="myp-confirm-unlink-title"
          onClose={() => { if (!unlinking) setUnlinkOpen(false); }}
          panelClassName="modal-tone-violet"
        >
          <div className="admin-form">
            <ModalHero
              titleId="myp-confirm-unlink-title"
              tone="violet"
              title="Desvincular loja do MYP?"
              subtitle="O arquivo de revisão será limpo e você poderá vincular outra conta depois. Os anúncios que já foram publicados na sua vitrine NÃO serão apagados."
              icon={<TrashIcon />}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={unlinking}
                onClick={() => setUnlinkOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={unlinking}
                onClick={() => void handleUnlink()}
              >
                {unlinking ? 'Desvinculando...' : 'Desvincular loja'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
