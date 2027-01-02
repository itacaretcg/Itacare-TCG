import { useMemo, useState } from 'react';
import { api, type CardHit, type DeckItem, type DeckSection, type ParsedDeckResult } from '../lib/api';

interface DeckBuilderEditorProps {
  game: string;
  items: DeckItem[];
  format: string;
  sourceUrl: string;
  onChangeItems: (next: DeckItem[]) => void;
  onChangeFormat: (next: string) => void;
  onChangeSourceUrl: (next: string) => void;
  onApplyImportedDeck: (parsed: ParsedDeckResult) => void;
  onPinCoverImage: (imageUrl: string) => void;
  onGenerateDescription: (text: string) => void;
}

type ImportMode = 'myp' | 'text' | 'manual';

const SECTION_META: Record<DeckSection, { label: string; short: string }> = {
  pokemon: { label: 'Pokémon', short: 'Pokémon' },
  trainer: { label: 'Treinadores', short: 'Treinador' },
  energy: { label: 'Energias', short: 'Energia' },
  other: { label: 'Outros', short: 'Outro' },
};

const FINISH_PRESETS = ['Reverse Foil', 'Reverse "R"', 'Foil', 'Promo', 'ACE SPEC'];
const FORMAT_OPTIONS = ['Standard', 'Expanded', 'GLC', 'Livre'];

export function buildDeckDescription(items: DeckItem[], format: string): string {
  const total = items.reduce((sum, it) => sum + it.qty, 0);
  const bySection = (s: DeckSection) => items.filter((it) => it.section === s);
  const parts: string[] = [
    `Deck completo com ${total} cartas${format ? ` (Formato ${format})` : ''}. Pronto para jogar!`,
  ];

  (['pokemon', 'trainer', 'energy', 'other'] as DeckSection[]).forEach((sec) => {
    const list = bySection(sec);
    if (!list.length) return;
    const count = list.reduce((s, it) => s + it.qty, 0);
    parts.push('');
    parts.push(`${SECTION_META[sec].label.toUpperCase()} (${count})`);
    for (const it of list) {
      const tag = it.finish ? ` — ${it.finish}` : '';
      const code = it.setCode && it.cardNumber ? ` (${it.setCode} ${it.cardNumber})` : '';
      parts.push(`• ${it.qty}x ${it.name}${code}${tag}`);
    }
  });

  return parts.join('\n').slice(0, 2000);
}

export default function DeckBuilderEditor({
  game,
  items,
  format,
  sourceUrl,
  onChangeItems,
  onChangeFormat,
  onChangeSourceUrl,
  onApplyImportedDeck,
  onPinCoverImage,
  onGenerateDescription,
}: DeckBuilderEditorProps) {
  const [mode, setMode] = useState<ImportMode>('myp');
  const [activeSectionTab, setActiveSectionTab] = useState<DeckSection>('pokemon');
  const [mypUrl, setMypUrl] = useState(sourceUrl || '');
  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Busca manual
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CardHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualQty, setManualQty] = useState(1);
  const [manualSection, setManualSection] = useState<DeckSection>('pokemon');

  const stats = useMemo(() => {
    const counts: Record<DeckSection, number> = { pokemon: 0, trainer: 0, energy: 0, other: 0 };
    let total = 0;
    for (const it of items) {
      counts[it.section] = (counts[it.section] || 0) + it.qty;
      total += it.qty;
    }
    return { total, counts };
  }, [items]);

  const handleImportMyp = async () => {
    if (!mypUrl.trim()) {
      setFeedback({ type: 'err', text: 'Cole o link do deck no MYP Cards primeiro.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const parsed = await api.importDeckFromMyp(mypUrl.trim());
      onChangeSourceUrl(parsed.sourceUrl || mypUrl.trim());
      onApplyImportedDeck(parsed);
      setFeedback({
        type: 'ok',
        text: `Deck importado do MYP com ${parsed.totalCards} cartas (${parsed.items.length} distintas). Confira a capa e tags abaixo.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível importar este link do MYP.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleParseText = async () => {
    if (!rawText.trim()) {
      setFeedback({ type: 'err', text: 'Cole a lista de cartas (formato PTCGL, Limitless ou MYP).' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const parsed = await api.parseDeckText(rawText);
      if (parsed.items.length === 0) {
        setFeedback({ type: 'err', text: 'Nenhuma carta reconhecida. Use o formato "3 Nome da Carta".' });
        return;
      }
      onChangeItems(parsed.items);
      const warnSuffix = parsed.warnings.length ? ` (${parsed.warnings.length} linha(s) ignorada(s))` : '';
      setFeedback({
        type: 'ok',
        text: `${parsed.totalCards} cartas carregadas e agrupadas automaticamente${warnSuffix}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao interpretar a lista.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSearchCards = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    try {
      const res = await api.cardSearch(q, 1, 12, game || 'pokemon');
      setSearchResults(res.items || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const addCardItem = (card: Omit<DeckItem, 'isCover'>) => {
    const idx = items.findIndex(
      (it) =>
        it.name.toLowerCase() === card.name.toLowerCase() &&
        (it.setCode || '').toLowerCase() === (card.setCode || '').toLowerCase(),
    );
    if (idx !== -1) {
      const next = items.map((it, i) =>
        i === idx ? { ...it, qty: Math.min(60, it.qty + card.qty) } : it,
      );
      onChangeItems(next);
    } else {
      const isFirst = items.length === 0;
      const next: DeckItem[] = [...items, { ...card, isCover: isFirst }];
      onChangeItems(next);
      if (isFirst && card.imageUrl) {
        onPinCoverImage(card.imageUrl);
      }
    }
  };

  const handlePickSearchHit = (hit: CardHit) => {
    addCardItem({
      name: hit.name,
      qty: 1,
      section: manualSection,
      setCode: hit.set?.slice(0, 20) || '',
      cardNumber: hit.number || '',
      imageUrl: hit.imageUrl || '',
      catalogRef: hit.id || '',
      finish: '',
      refPrice: hit.marketPrice?.avg || 0,
    });
    setFeedback({ type: 'ok', text: `"${hit.name}" adicionada ao deck.` });
  };

  const handleAddManualFree = () => {
    if (!manualName.trim()) return;
    addCardItem({
      name: manualName.trim(),
      qty: Math.min(60, Math.max(1, manualQty)),
      section: manualSection,
      setCode: '',
      cardNumber: '',
      imageUrl: '',
      catalogRef: '',
      finish: '',
      refPrice: 0,
    });
    setManualName('');
    setManualQty(1);
  };

  const updateItem = (index: number, patch: Partial<DeckItem>) => {
    onChangeItems(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const removeItem = (index: number) => {
    const removedWasCover = items[index]?.isCover;
    const next = items.filter((_, i) => i !== index);
    if (removedWasCover && next.length > 0) {
      const fallback = next.find((it) => it.section === 'pokemon') ?? next[0]!;
      fallback.isCover = true;
      if (fallback.imageUrl) onPinCoverImage(fallback.imageUrl);
    }
    onChangeItems(next);
  };

  const pinAsCover = (index: number) => {
    const target = items[index];
    if (!target) return;
    const isAlreadyCover = Boolean(target.isCover);

    if (isAlreadyCover) {
      const next = items.map((it) => ({ ...it, isCover: false }));
      onChangeItems(next);
      onPinCoverImage('');
      setFeedback({
        type: 'ok',
        text: `Capa "${target.name}" removida. Clique na estrela de outra carta ou envie uma foto própria abaixo.`,
      });
      return;
    }

    const next = items.map((it, i) => ({ ...it, isCover: i === index }));
    onChangeItems(next);
    if (target.imageUrl) {
      onPinCoverImage(target.imageUrl);
    }
    setFeedback({
      type: 'ok',
      text: target.imageUrl
        ? `"${target.name}" definida como capa do deck.`
        : `"${target.name}" marcada como destaque (sem imagem automática — envie uma foto abaixo se preferir).`,
    });
  };

  const coverItem = useMemo(() => items.find((it) => it.isCover) ?? null, [items]);
  const visibleSections: DeckSection[] = stats.counts.other > 0
    ? ['pokemon', 'trainer', 'energy', 'other']
    : ['pokemon', 'trainer', 'energy'];
  const currentTabItems = useMemo(
    () =>
      items
        .map((it, idx) => ({ it, idx }))
        .filter(({ it }) => it.section === activeSectionTab),
    [items, activeSectionTab],
  );

  return (
    <div className="deck-builder-shell">
      <div className="deck-builder-header">
        <div className="deck-builder-title-row">
          <h4>Construtor de Deck</h4>
          <span className={`deck-count-pill${stats.total === 60 ? ' exact' : ''}`}>
            {stats.total} / 60 {stats.total === 1 ? 'carta' : 'cartas'}
          </span>
        </div>
        <div className="deck-progress-track" aria-hidden="true">
          <div
            className={`deck-progress-fill${stats.total === 60 ? ' complete' : ''}`}
            style={{ width: `${Math.min(100, Math.round((stats.total / 60) * 100))}%` }}
          />
        </div>
        <p className="deck-builder-sub">
          Importe direto do MYP por link, cole uma lista (PTCGL/Limitless/MYP) ou monte manualmente — com pin de capa e tags de foil.
        </p>
        <div className="deck-builder-meta-row">
          <div className="deck-section-pills">
            <span>Pokémon: <strong>{stats.counts.pokemon}</strong></span>
            <span>Treinadores: <strong>{stats.counts.trainer}</strong></span>
            <span>Energias: <strong>{stats.counts.energy}</strong></span>
          </div>
          <label className="deck-format-select">
            <span>Formato</span>
            <select value={format || 'Standard'} onChange={(e) => onChangeFormat(e.target.value)}>
              {FORMAT_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="deck-import-tabs" role="tablist" aria-label="Como montar o deck">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'myp'}
          className={`deck-import-tab${mode === 'myp' ? ' active' : ''}`}
          onClick={() => { setMode('myp'); setFeedback(null); }}
        >
          Importar do MYP (URL)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'text'}
          className={`deck-import-tab${mode === 'text' ? ' active' : ''}`}
          onClick={() => { setMode('text'); setFeedback(null); }}
        >
          Colar lista (PTCGL / MYP)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manual'}
          className={`deck-import-tab${mode === 'manual' ? ' active' : ''}`}
          onClick={() => { setMode('manual'); setFeedback(null); }}
        >
          Adicionar carta
        </button>
      </div>

      {mode === 'myp' && (
        <div className="deck-import-panel">
          <div className="deck-url-row">
            <input
              type="url"
              value={mypUrl}
              onChange={(e) => setMypUrl(e.target.value)}
              placeholder="https://mypcards.com/outros/produto/509288/nome-do-deck"
            />
            <button type="button" className="btn btn-blue" disabled={busy} onClick={handleImportMyp}>
              {busy ? 'Importando…' : 'Importar do MYP'}
            </button>
          </div>
          <p className="deck-import-hint">
            Puxa automaticamente nome, descrição, preço sugerido, capa e todas as cartas — corrigindo o agrupamento do MYP.
          </p>
        </div>
      )}

      {mode === 'text' && (
        <div className="deck-import-panel">
          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={'Cole sua lista aqui (aceita PTCGL, Limitless ou MYP):\n3 Mewtwo ex da Equipe Rocket DRI 81\n3 Tarountula da Equipe Rocket — Reverse Foil (R)\n4 Energia Psíquica Básica'}
          />
          <div className="deck-import-actions">
            <button type="button" className="btn btn-blue" disabled={busy} onClick={handleParseText}>
              {busy ? 'Processando…' : 'Carregar lista no deck'}
            </button>
          </div>
        </div>
      )}

      {mode === 'manual' && (
        <div className="deck-import-panel">
          <div className="deck-manual-grid">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleSearchCards(); } }}
              placeholder="Buscar carta no catálogo (ex: Mewtwo ex)"
            />
            <select value={manualSection} onChange={(e) => setManualSection(e.target.value as DeckSection)}>
              <option value="pokemon">Pokémon</option>
              <option value="trainer">Treinador</option>
              <option value="energy">Energia</option>
            </select>
            <button type="button" className="btn btn-outline" disabled={searching} onClick={handleSearchCards}>
              {searching ? 'Buscando…' : 'Buscar'}
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="deck-search-hits">
              {searchResults.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  className="deck-search-hit"
                  onClick={() => handlePickSearchHit(hit)}
                >
                  {hit.imageUrl && <img src={hit.imageUrl} alt={hit.name} loading="lazy" />}
                  <span>{hit.name}</span>
                  <small>{hit.set} {hit.number}</small>
                </button>
              ))}
            </div>
          )}

          <div className="deck-manual-free-row">
            <input
              type="number"
              min={1}
              max={60}
              value={manualQty}
              onChange={(e) => setManualQty(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
              aria-label="Quantidade"
            />
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddManualFree(); } }}
              placeholder="Ou digite o nome livre da carta e adicione"
            />
            <button type="button" className="table-btn" onClick={handleAddManualFree}>
              + Adicionar
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <p className={`deck-feedback ${feedback.type}`}>{feedback.text}</p>
      )}

      {items.length > 0 && (
        <div className="deck-items-container">
          <div className="deck-cover-stage">
            {coverItem?.imageUrl ? (
              <div className="deck-cover-holo-frame">
                <img src={coverItem.imageUrl} alt={coverItem.name} className="deck-cover-stage-img" />
              </div>
            ) : (
              <div className="deck-cover-stage-empty">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              </div>
            )}
            <div className="deck-cover-stage-info">
              <span className="deck-cover-stage-kicker">Carta destaque (capa)</span>
              <strong>{coverItem ? coverItem.name : 'Nenhuma carta pinada'}</strong>
              <span className="deck-cover-stage-hint">
                Clique na estrela de qualquer carta para trocar ou desmarcar a capa
              </span>
            </div>
            <button
              type="button"
              className="deck-auto-desc-btn"
              onClick={() => {
                onGenerateDescription(buildDeckDescription(items, format));
                setFeedback({ type: 'ok', text: 'Descrição gerada automaticamente com a decklist atual.' });
              }}
            >
              Gerar descrição automática
            </button>
          </div>

          <div className="deck-section-tabs" role="tablist" aria-label="Categorias do deck">
            {visibleSections.map((sec) => {
              const count = stats.counts[sec] || 0;
              const isActive = activeSectionTab === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`deck-section-tab${isActive ? ' active' : ''}`}
                  onClick={() => setActiveSectionTab(sec)}
                >
                  <span>{SECTION_META[sec].label}</span>
                  <em className="deck-section-tab-count">{count}</em>
                </button>
              );
            })}
          </div>

          <div key={activeSectionTab} className="deck-group-list deck-tab-panel">
            {currentTabItems.length === 0 ? (
              <div className="deck-tab-empty">
                Nenhuma carta em <strong>{SECTION_META[activeSectionTab].label}</strong> ainda.
              </div>
            ) : (
              currentTabItems.map(({ it, idx }) => (
                <div key={`${it.name}-${idx}`} className={`deck-item-row${it.isCover ? ' is-cover' : ''}`}>
                  <div className="deck-item-main">
                    {it.imageUrl ? (
                      <img src={it.imageUrl} alt={it.name} className="deck-item-thumb" loading="lazy" />
                    ) : (
                      <div className="deck-item-thumb placeholder">{it.name.slice(0, 2).toUpperCase()}</div>
                    )}
                    <div className="deck-item-info">
                      <div className="deck-item-name-line">
                        <strong>{it.name}</strong>
                        {it.isCover && <span className="deck-cover-badge">Capa</span>}
                      </div>
                      {(it.setCode || it.cardNumber) && (
                        <small className="deck-item-meta">
                          {[it.setCode, it.cardNumber].filter(Boolean).join(' · ')}
                        </small>
                      )}
                      <div className="deck-finish-row">
                        <input
                          type="text"
                          className="deck-finish-input"
                          maxLength={60}
                          value={it.finish || ''}
                          onChange={(e) => updateItem(idx, { finish: e.target.value })}
                          placeholder="Acabamento/nota (ex: Reverse Foil)"
                        />
                        <div className="deck-finish-presets">
                          {FINISH_PRESETS.slice(0, 3).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className={`deck-finish-chip${it.finish === preset ? ' active' : ''}`}
                              onClick={() => updateItem(idx, { finish: it.finish === preset ? '' : preset })}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="deck-item-controls">
                    <div className="deck-qty-stepper">
                      <button
                        type="button"
                        aria-label="Diminuir quantidade"
                        onClick={() => updateItem(idx, { qty: Math.max(1, it.qty - 1) })}
                      >
                        −
                      </button>
                      <span>{it.qty}</span>
                      <button
                        type="button"
                        aria-label="Aumentar quantidade"
                        onClick={() => updateItem(idx, { qty: Math.min(60, it.qty + 1) })}
                      >
                        +
                      </button>
                    </div>

                    <select
                      className="deck-sec-select"
                      aria-label="Categoria da carta"
                      value={it.section}
                      onChange={(e) => updateItem(idx, { section: e.target.value as DeckSection })}
                    >
                      <option value="pokemon">Pokémon</option>
                      <option value="trainer">Treinador</option>
                      <option value="energy">Energia</option>
                    </select>

                    <button
                      type="button"
                      className={`deck-pin-btn${it.isCover ? ' active' : ''}`}
                      title={it.isCover ? 'Remover como capa do deck' : 'Definir como capa do deck'}
                      aria-pressed={Boolean(it.isCover)}
                      onClick={() => pinAsCover(idx)}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill={it.isCover ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="deck-remove-btn"
                      title="Remover carta"
                      onClick={() => removeItem(idx)}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
