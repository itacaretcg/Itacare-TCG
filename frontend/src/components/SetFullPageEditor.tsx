import { useEffect, useState, useMemo } from 'react';
import {
  api,
  type Product,
  type PokemonEditionSummary,
  type CardHit,
  type Condition,
  type Language,
  CONDITION_LABEL,
  LANGUAGE_LABEL,
} from '../lib/api';
import { ArrowLeftIcon, SearchIcon, CloseIcon, TagIcon } from './Icons';
import ImageZoom from './ImageZoom';

interface SetFullPageEditorProps {
  initialProduct?: Product | null;
  isAdmin?: boolean;
  onClose: () => void;
  onSaved: (p: Product) => void;
}

const SET_GAMES = [
  { id: 'pokemon', label: 'Pokémon TCG', icon: '⚡' },
  { id: 'onepiece', label: 'One Piece Card Game', icon: '🏴‍☠️' },
  { id: 'lorcana', label: 'Disney Lorcana', icon: '✨' },
  { id: 'dbsfusion', label: 'DBS Fusion World', icon: '🐉' },
  { id: 'gundam', label: 'Gundam Card Game', icon: '🤖' },
];

const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const LANGUAGES: Language[] = ['pt', 'en', 'jp'];

const brl = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);

function getCardReferencePrice(c: CardHit, setEstValue?: number, totalCards?: number): number {
  if (c.marketPrice?.avg && c.marketPrice.avg > 0) return c.marketPrice.avg;
  if (c.marketPrice?.min && c.marketPrice.min > 0) return c.marketPrice.min;
  const r = (c.rarity || '').toLowerCase();
  if (r.includes('secret') || r.includes('sec') || r.includes('special')) return 120.0;
  if (r.includes('ultra') || r.includes('super') || r.includes('sr') || r.includes('ex')) return 35.0;
  if (r.includes('holo') || r.includes('rare') || r.includes('r')) return 8.5;
  if (r.includes('uncommon') || r.includes('uc')) return 2.0;
  if (setEstValue && totalCards && totalCards > 0) {
    return Math.max(0.5, Math.round((setEstValue / totalCards) * 100) / 100);
  }
  return 1.0;
}

export default function SetFullPageEditor({
  initialProduct,
  isAdmin = false,
  onClose,
  onSaved,
}: SetFullPageEditorProps) {
  const [game, setGame] = useState(initialProduct?.game || 'pokemon');
  const [selectedSet, setSelectedSet] = useState<PokemonEditionSummary | null>(null);
  const [isChangingSet, setIsChangingSet] = useState(!initialProduct);

  // Sets list for search
  const [setSearchQuery, setSetSearchQuery] = useState('');
  const [setsList, setSetsList] = useState<PokemonEditionSummary[]>([]);
  const [loadingSets, setLoadingSets] = useState(false);

  // Cards in selected set
  const [cards, setCards] = useState<CardHit[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [unselectedCardIds, setUnselectedCardIds] = useState<Set<string>>(new Set());
  const [cardFilter, setCardFilter] = useState('');

  // Form values
  const [name, setName] = useState(initialProduct?.name || '');
  const [price, setPrice] = useState(initialProduct?.price || 0);
  const [stock, setStock] = useState(initialProduct?.stock ?? 1);
  const [condition, setCondition] = useState<Condition>(initialProduct?.condition || 'NM');
  const [language, setLanguage] = useState<Language>((initialProduct?.cardLanguage as Language) || 'pt');
  const [missingCards, setMissingCards] = useState(initialProduct?.missingCards || '');
  const [description, setDescription] = useState(initialProduct?.description || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Load sets when game or query changes
  useEffect(() => {
    let cancelled = false;
    setLoadingSets(true);
    const timer = setTimeout(() => {
      api
        .searchSets(setSearchQuery, game)
        .then((res) => {
          if (!cancelled) setSetsList(res.items || []);
        })
        .catch(() => {
          if (!cancelled) setSetsList([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingSets(false);
        });
    }, setSearchQuery ? 250 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [game, setSearchQuery]);

  // Load cards when selected set changes
  useEffect(() => {
    const targetRef = selectedSet?.setRef || selectedSet?.id || initialProduct?.catalogRef;
    const targetName = selectedSet?.name || initialProduct?.setName;
    if (!targetRef && !targetName) return;

    let cancelled = false;
    setLoadingCards(true);
    setError('');

    const queryRef = targetRef || `set:${targetName}`;
    api
      .cardsBySet(queryRef, 1, 500)
      .then((res) => {
        if (cancelled) return;
        const fetched = res.items || [];
        setCards(fetched);

        // Se estiver editando e já tiver missingCards, identifica as faltantes
        if (initialProduct?.missingCards && fetched.length > 0) {
          const lower = initialProduct.missingCards.toLowerCase();
          const missingSet = new Set<string>();
          for (const c of fetched) {
            const num = c.number.split('/')[0]?.replace(/^0+/, '') || '';
            if (num && lower.includes(num)) missingSet.add(c.id);
            else if (lower.includes(c.name.toLowerCase())) missingSet.add(c.id);
          }
          if (missingSet.size > 0) {
            setUnselectedCardIds(missingSet);
          }
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || 'Erro ao carregar cartas da coleção');
      })
      .finally(() => {
        if (!cancelled) setLoadingCards(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSet, initialProduct]);

  // Pick set handler
  const handlePickSet = async (s: PokemonEditionSummary) => {
    setSelectedSet(s);
    setIsChangingSet(false);
    const defaultName = `Set Completo: ${s.name}${s.totalCards ? ` (${s.totalCards} Cartas)` : ''}`;
    setName(defaultName);
    setDescription(`Coleção oficial de ${s.name}${s.totalCards ? ` contendo as cartas da edição` : ''}.`);
    setUnselectedCardIds(new Set());
    setMissingCards('');

    if (typeof s.editionId === 'number' && s.editionId > 0) {
      try {
        const est = await api.getSetEstimate(s.editionId);
        if (est?.setValue && est.setValue > 0) {
          setPrice(est.setValue);
        }
      } catch {
        // Opcional
      }
    }
  };

  const totalCardsCount = cards.length || selectedSet?.totalCards || 0;
  const includedCardsCount = Math.max(0, totalCardsCount - unselectedCardIds.size);
  const isComplete = totalCardsCount > 0 && unselectedCardIds.size === 0;

  // Total reference price calculated from included cards
  const totalMarketPrice = useMemo(() => {
    let sum = 0;
    for (const c of cards) {
      if (!unselectedCardIds.has(c.id)) {
        sum += getCardReferencePrice(c, selectedSet?.totalCards ? 500 : undefined, cards.length);
      }
    }
    return Math.round(sum * 100) / 100;
  }, [cards, unselectedCardIds, selectedSet]);

  const toggleCard = (cardId: string) => {
    setUnselectedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }

      const newIncluded = Math.max(0, cards.length - next.size);
      const missingList = cards.filter((c) => next.has(c.id));
      const autoMissing =
        missingList.length === 0
          ? ''
          : `Faltam ${missingList.length} carta(s): ${missingList.map((c) => `#${c.number} ${c.name}`).join(', ')}. Demais ${newIncluded} cartas inclusas.`;

      setMissingCards(autoMissing);
      const setNameLabel = selectedSet?.name || initialProduct?.setName || '';
      if (next.size === 0) {
        setName(`Set Completo: ${setNameLabel}${cards.length ? ` (${cards.length} Cartas)` : ''}`);
      } else {
        setName(`Set Incompleto: ${setNameLabel} (${newIncluded}/${cards.length} Cartas)`);
      }
      return next;
    });
  };

  const selectAll = () => {
    setUnselectedCardIds(new Set());
    setMissingCards('');
    const setNameLabel = selectedSet?.name || initialProduct?.setName || '';
    setName(`Set Completo: ${setNameLabel}${cards.length ? ` (${cards.length} Cartas)` : ''}`);
  };

  const deselectAll = () => {
    const all = new Set(cards.map((c) => c.id));
    setUnselectedCardIds(all);
    setMissingCards('Set vazio / Todas as cartas marcadas como faltantes.');
    const setNameLabel = selectedSet?.name || initialProduct?.setName || '';
    setName(`Set Incompleto: ${setNameLabel} (0/${cards.length} Cartas)`);
  };

  const filteredCards = useMemo(() => {
    if (!cardFilter.trim()) return cards;
    const term = cardFilter.trim().toLowerCase();
    return cards.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        c.number.toLowerCase().includes(term) ||
        c.rarity.toLowerCase().includes(term)
    );
  }, [cards, cardFilter]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) {
      setError('Informe o título do anúncio');
      return;
    }
    if (price <= 0) {
      setError('Informe um preço válido para o set');
      return;
    }

    setSaving(true);
    setError('');

    const targetSetRef = selectedSet?.setRef || selectedSet?.id || initialProduct?.catalogRef || '';
    const targetSetName = selectedSet?.name || initialProduct?.setName || '';
    const targetImg = selectedSet?.logoUrl || selectedSet?.symbolUrl || initialProduct?.imageUrl || '';

    const payload: any = {
      name: name.trim(),
      game,
      category: 'set',
      setName: targetSetName,
      cardNumber: `${includedCardsCount}/${totalCardsCount || cards.length} cartas`,
      catalogRef: targetSetRef,
      imageUrl: targetImg,
      imageZoomUrl: targetImg,
      price,
      stock: Math.max(1, stock),
      condition,
      cardLanguage: language,
      missingCards: missingCards.trim(),
      description: description.trim(),
    };

    try {
      let saved: Product;
      if (initialProduct?.id) {
        saved = isAdmin
          ? await api.adminUpdateProduct(initialProduct.id, payload)
          : await api.updateProduct(initialProduct.id, payload);
      } else {
        saved = isAdmin
          ? await api.adminCreateProduct(payload)
          : await api.createProduct(payload);
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Falha ao salvar anúncio do set');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="set-fullscreen-editor">
      {/* Top Header Bar */}
      <header className="set-fullscreen-header">
        <div className="set-fullscreen-header-left">
          <button type="button" className="btn btn-outline btn-sm set-back-btn" onClick={onClose}>
            <ArrowLeftIcon /> Voltar
          </button>
          <div>
            <h2 className="set-fullscreen-title">
              {initialProduct ? 'Editar Anúncio de Set' : 'Vender Set Completo'}
            </h2>
            <span className="set-fullscreen-subtitle">
              {selectedSet?.name || initialProduct?.setName || 'Selecione uma coleção oficial'}
            </span>
          </div>
        </div>

        <div className="set-fullscreen-header-right">
          <div className="set-header-pill">
            <span className={`pill ${isComplete ? 'ativo' : 'pendente'}`}>
              {isComplete ? '✓ 100% Completo' : `⚠️ ${includedCardsCount}/${totalCardsCount} cartas`}
            </span>
            <strong className="set-header-price">{brl(price || 0)}</strong>
          </div>
          <button
            type="button"
            className="btn btn-gold set-publish-header-btn"
            onClick={() => handleSubmit()}
            disabled={saving || (!selectedSet && !initialProduct)}
          >
            {saving ? 'Publicando...' : '✓ Publicar Anúncio'}
          </button>
        </div>
      </header>

      {error && <div className="set-editor-error-alert">{error}</div>}

      {/* Main Body: 2 Columns */}
      <div className="set-fullscreen-body">
        {/* Left Column: Settings and Controls */}
        <aside className="set-fullscreen-sidebar">
          {/* Card Game selection */}
          <div className="set-sidebar-block">
            <label className="set-sidebar-label">Card Game (TCG)</label>
            <div className="set-game-tabs-row">
              {SET_GAMES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`chip ${game === g.id ? 'on' : ''}`}
                  onClick={() => {
                    setGame(g.id);
                    setIsChangingSet(true);
                  }}
                >
                  <span>{g.icon}</span> {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Set Selector / Switcher */}
          <div className="set-sidebar-block">
            <div className="set-sidebar-header-row">
              <label className="set-sidebar-label">Coleção Oficial</label>
              {(selectedSet || initialProduct) && !isChangingSet && (
                <button
                  type="button"
                  className="table-btn"
                  onClick={() => setIsChangingSet(true)}
                  style={{ fontSize: '0.78rem' }}
                >
                  Trocar Coleção
                </button>
              )}
            </div>

            {isChangingSet ? (
              <div className="set-picker-compact-box">
                <label className="mini-search" style={{ width: '100%', marginBottom: 8 }}>
                  <SearchIcon />
                  <input
                    placeholder="Buscar coleção (ex: 30 Anos, 151, OP-09)..."
                    value={setSearchQuery}
                    onChange={(e) => setSetSearchQuery(e.target.value)}
                    autoFocus
                  />
                  {setSearchQuery && (
                    <button type="button" className="icon-btn" onClick={() => setSetSearchQuery('')}>
                      <CloseIcon />
                    </button>
                  )}
                </label>

                {loadingSets && <p className="muted small">Buscando coleções...</p>}
                {!loadingSets && setsList.length === 0 && (
                  <p className="muted small">Nenhuma coleção encontrada.</p>
                )}

                <div className="set-picker-compact-list">
                  {setsList.slice(0, 15).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="set-picker-compact-item"
                      onClick={() => handlePickSet(s)}
                    >
                      <span className="set-picker-compact-logo">
                        {s.logoUrl || s.symbolUrl ? (
                          <img src={(s.logoUrl || s.symbolUrl)!} alt="" />
                        ) : (
                          <TagIcon />
                        )}
                      </span>
                      <div className="set-picker-compact-info">
                        <strong>{s.name}</strong>
                        <small className="muted">{s.totalCards ? `${s.totalCards} cartas` : s.code}</small>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="set-selected-card-preview">
                <div className="set-selected-thumb">
                  {selectedSet?.logoUrl || selectedSet?.symbolUrl || initialProduct?.imageUrl ? (
                    <img
                      src={(selectedSet?.logoUrl || selectedSet?.symbolUrl || initialProduct?.imageUrl)!}
                      alt=""
                    />
                  ) : (
                    <TagIcon />
                  )}
                </div>
                <div className="set-selected-meta">
                  <strong>{selectedSet?.name || initialProduct?.setName}</strong>
                  <span className="muted small">
                    {totalCardsCount} cartas no catálogo oficial
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Form fields */}
          <div className="set-sidebar-block">
            <label className="set-sidebar-label">Título do Anúncio</label>
            <input
              className="set-sidebar-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Set Completo: ..."
              required
            />
          </div>

          <div className="set-sidebar-block">
            <div className="set-sidebar-header-row">
              <label className="set-sidebar-label">Preço do Set (R$)</label>
              {totalMarketPrice > 0 && (
                <button
                  type="button"
                  className="table-btn ok"
                  style={{ fontSize: '0.76rem' }}
                  onClick={() => setPrice(totalMarketPrice)}
                  title="Aplica a soma dos preços de referência das cartas inclusas"
                >
                  ✨ Cotação: {brl(totalMarketPrice)}
                </button>
              )}
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className="set-sidebar-input price-input"
              value={price || ''}
              onChange={(e) => setPrice(parseFloat(e.target.value) || 0)}
              placeholder="0,00"
              required
            />
          </div>

          <div className="set-sidebar-row-2">
            <div className="set-sidebar-block">
              <label className="set-sidebar-label">Estoque (Sets)</label>
              <input
                type="number"
                step="1"
                min="1"
                className="set-sidebar-input"
                value={stock}
                onChange={(e) => setStock(parseInt(e.target.value, 10) || 1)}
              />
            </div>
            <div className="set-sidebar-block">
              <label className="set-sidebar-label">Condição Geral</label>
              <select
                className="set-sidebar-select"
                value={condition}
                onChange={(e) => setCondition(e.target.value as Condition)}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c} - {CONDITION_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="set-sidebar-block">
            <label className="set-sidebar-label">Idioma Predominante</label>
            <select
              className="set-sidebar-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABEL[l]}
                </option>
              ))}
            </select>
          </div>

          <div className="set-sidebar-block">
            <label className="set-sidebar-label">
              Cartas Faltantes / Observações
              {unselectedCardIds.size > 0 && (
                <span className="badge-missing-count">{unselectedCardIds.size} faltando</span>
              )}
            </label>
            <textarea
              className="set-sidebar-textarea"
              rows={3}
              value={missingCards}
              onChange={(e) => setMissingCards(e.target.value)}
              placeholder="Lista gerada automaticamente ao desmarcar cartas ao lado..."
            />
            <small className="muted" style={{ display: 'block', marginTop: 4 }}>
              Exibido com destaque para os compradores caso o set esteja incompleto.
            </small>
          </div>

          <button
            type="button"
            className="btn btn-gold btn-block set-sidebar-submit-btn"
            onClick={() => handleSubmit()}
            disabled={saving || (!selectedSet && !initialProduct)}
          >
            {saving ? 'Salvando...' : '✓ Salvar e Publicar Set'}
          </button>
        </aside>

        {/* Right Area: Large Full-Width Card Checklist Table */}
        <main className="set-fullscreen-main">
          <div className="set-main-toolbar">
            <div className="set-main-search">
              <SearchIcon />
              <input
                placeholder="Filtrar cartas da lista por nome, número ou raridade (ex: Charizard, 085, Secret)..."
                value={cardFilter}
                onChange={(e) => setCardFilter(e.target.value)}
              />
              {cardFilter && (
                <button type="button" className="icon-btn" onClick={() => setCardFilter('')}>
                  <CloseIcon />
                </button>
              )}
            </div>

            <div className="set-main-actions">
              <button type="button" className="table-btn ok" onClick={selectAll}>
                ✓ Marcar Todas Inclusas
              </button>
              <button type="button" className="table-btn" onClick={deselectAll}>
                ✕ Desmarcar Todas
              </button>
            </div>
          </div>

          {loadingCards && (
            <div className="set-main-loading">
              <div className="admin-empty-icon">⏳</div>
              <p>Carregando todas as cartas oficiais da coleção...</p>
            </div>
          )}

          {!loadingCards && (!selectedSet && !initialProduct) && (
            <div className="set-main-empty-prompt">
              <TagIcon />
              <h3>Nenhuma coleção selecionada</h3>
              <p className="muted">Selecione uma coleção ao lado para carregar a lista completa de cartas.</p>
            </div>
          )}

          {!loadingCards && cards.length > 0 && (
            <div className="set-main-table-wrap">
              <table className="set-main-table">
                <thead>
                  <tr>
                    <th style={{ width: 44, textAlign: 'center' }}>Inclusa</th>
                    <th style={{ width: 56 }}>Card</th>
                    <th style={{ width: 100 }}>Nº</th>
                    <th>Nome da Carta</th>
                    <th style={{ width: 130 }}>Raridade</th>
                    <th style={{ width: 140, textAlign: 'right' }}>Ref. Mercado</th>
                    <th style={{ width: 110, textAlign: 'center' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCards.map((c) => {
                    const isInc = !unselectedCardIds.has(c.id);
                    const refPrice = getCardReferencePrice(
                      c,
                      selectedSet?.totalCards ? 500 : undefined,
                      cards.length
                    );
                    return (
                      <tr
                        key={c.id}
                        className={`set-table-row ${isInc ? 'is-inc' : 'is-miss'}`}
                        onClick={() => toggleCard(c.id)}
                      >
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isInc}
                            onChange={() => toggleCard(c.id)}
                            aria-label={`Incluir ${c.name} no set`}
                          />
                        </td>
                        <td onClick={(e) => e.stopPropagation()} title="Clique para ampliar a carta">
                          {c.imageUrl ? (
                            <ImageZoom
                              src={c.imageUrl}
                              zoomSrc={c.imageLarge || c.imageUrl}
                              alt={`${c.name} · #${c.number}`}
                              className="set-table-thumb-zoom"
                            />
                          ) : (
                            <span className="set-table-thumb" />
                          )}
                        </td>
                        <td>
                          <span className="set-table-num">#{c.number}</span>
                        </td>
                        <td>
                          <strong className="set-table-name">{c.name}</strong>
                        </td>
                        <td>
                          <span className="set-table-rarity">{c.rarity || 'Normal'}</span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <strong className="set-table-price">{brl(refPrice)}</strong>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`pill ${isInc ? 'ativo' : 'inativo'}`}>
                            {isInc ? 'Inclusa ✓' : 'Faltando ⚠️'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredCards.length === 0 && (
                    <tr>
                      <td colSpan={7} className="empty" style={{ padding: 32, textAlign: 'center' }}>
                        Nenhuma carta encontrada para "{cardFilter}".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
