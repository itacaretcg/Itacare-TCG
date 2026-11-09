import { useEffect, useState, useMemo } from 'react';
import { api, type CardHit } from '../lib/api';
import { SearchIcon, CheckIcon, CloseIcon } from './Icons';

interface SetItemsEditorProps {
  setRef: string;
  setName: string;
  totalCards?: number | null;
  missingCards: string;
  onMissingCardsChange: (text: string) => void;
  onUpdateTitleAndCount?: (includedCount: number, totalCount: number, missingCardsText: string) => void;
  onApplySuggestedPrice?: (price: number) => void;
}

const brl = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);

export default function SetItemsEditor({
  setRef,
  setName,
  totalCards,
  missingCards,
  onMissingCardsChange,
  onUpdateTitleAndCount,
  onApplySuggestedPrice,
}: SetItemsEditorProps) {
  const [cards, setCards] = useState<CardHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unselectedKeys, setUnselectedKeys] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');

  // Carrega todas as cartas oficiais da coleção
  useEffect(() => {
    if (!setRef && !setName) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    const targetRef = setRef || (setName ? `set:${setName}` : '');
    api
      .cardsBySet(targetRef, 1, 500)
      .then((res) => {
        if (cancelled) return;
        const fetchedCards = res.items || [];
        setCards(fetchedCards);

        // Se já houver missingCards preenchido anteriormente, tenta identificar as faltantes
        if (missingCards && fetchedCards.length > 0) {
          const lowerMissing = missingCards.toLowerCase();
          const missingSet = new Set<string>();
          for (const c of fetchedCards) {
            const rawNum = c.number.split('/')[0]?.replace(/^0+/, '') || '';
            const fullName = c.name.toLowerCase();
            if (
              (rawNum && lowerMissing.includes(rawNum)) ||
              lowerMissing.includes(fullName)
            ) {
              missingSet.add(c.id);
            }
          }
          if (missingSet.size > 0) {
            setUnselectedKeys(missingSet);
          }
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || 'Erro ao carregar cartas da coleção');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [setRef, setName]);

  const total = cards.length || totalCards || 0;
  const includedCount = Math.max(0, total - unselectedKeys.size);
  const is100Percent = total > 0 && unselectedKeys.size === 0;

  // Calcula soma dos preços de mercado das cartas inclusas
  const totalMarketPrice = useMemo(() => {
    let sum = 0;
    for (const c of cards) {
      if (!unselectedKeys.has(c.id) && c.marketPrice?.avg) {
        sum += c.marketPrice.avg;
      }
    }
    return Math.round(sum * 100) / 100;
  }, [cards, unselectedKeys]);

  const toggleCard = (cardId: string) => {
    setUnselectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }

      // Notifica pai sobre contagem e gera texto de faltantes
      const newIncludedCount = Math.max(0, cards.length - next.size);
      const missingList = cards.filter((c) => next.has(c.id));
      const autoMissingText =
        missingList.length === 0
          ? ''
          : `Faltam ${missingList.length} carta(s): ${missingList.map((c) => `#${c.number} ${c.name}`).join(', ')}. Demais ${newIncludedCount} cartas inclusas.`;

      onMissingCardsChange(autoMissingText);
      if (onUpdateTitleAndCount) {
        onUpdateTitleAndCount(newIncludedCount, cards.length, autoMissingText);
      }

      return next;
    });
  };

  const selectAll = () => {
    setUnselectedKeys(new Set());
    onMissingCardsChange('');
    if (onUpdateTitleAndCount) {
      onUpdateTitleAndCount(cards.length, cards.length, '');
    }
  };

  const deselectAll = () => {
    const all = new Set(cards.map((c) => c.id));
    setUnselectedKeys(all);
    const text = `Set vazio / Todas as cartas marcadas como faltantes.`;
    onMissingCardsChange(text);
    if (onUpdateTitleAndCount) {
      onUpdateTitleAndCount(0, cards.length, text);
    }
  };

  const filteredCards = useMemo(() => {
    if (!filter.trim()) return cards;
    const term = filter.trim().toLowerCase();
    return cards.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        c.number.toLowerCase().includes(term) ||
        c.rarity.toLowerCase().includes(term)
    );
  }, [cards, filter]);

  return (
    <div className="set-items-editor">
      <div className="set-items-editor-header">
        <div className="set-items-stats">
          <h4>Cartas do Set</h4>
          <div className="set-items-badges">
            <span className={`pill ${is100Percent ? 'ativo' : 'pendente'}`}>
              {is100Percent
                ? `✓ 100% Completo (${includedCount}/${total} cartas)`
                : `⚠️ Incompleto: ${includedCount} de ${total} cartas (${unselectedKeys.size} faltando)`}
            </span>
            {totalMarketPrice > 0 && (
              <span className="pill role-admin" title="Soma estimada do valor médio das cartas inclusas">
                Cotação das cartas: {brl(totalMarketPrice)}
              </span>
            )}
          </div>
        </div>

        <div className="set-items-actions-row">
          {totalMarketPrice > 0 && onApplySuggestedPrice && (
            <button
              type="button"
              className="btn btn-sm btn-gold"
              onClick={() => onApplySuggestedPrice(totalMarketPrice)}
              title="Aplica o valor somado das cartas como preço do anúncio"
            >
              ✨ Aplicar {brl(totalMarketPrice)}
            </button>
          )}
          <button type="button" className="table-btn ok" onClick={selectAll} title="Marcar todas como inclusas no set">
            ✓ Marcar todas
          </button>
          <button type="button" className="table-btn" onClick={deselectAll} title="Desmarcar todas">
            ✕ Desmarcar todas
          </button>
        </div>
      </div>

      <div className="set-items-filter-bar">
        <label className="mini-search" style={{ width: '100%' }}>
          <SearchIcon />
          <input
            placeholder="Filtrar por nome ou número para marcar/desmarcar carta rápida (ex: Charizard, 085)..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && (
            <button type="button" className="icon-btn" onClick={() => setFilter('')} style={{ padding: 2 }}>
              <CloseIcon />
            </button>
          )}
        </label>
      </div>

      {loading && <p className="muted" style={{ padding: '20px 0', textAlign: 'center' }}>Carregando cartas oficiais do set...</p>}
      {error && <p className="error" style={{ margin: '8px 0' }}>{error}</p>}

      {!loading && cards.length > 0 && (
        <div className="set-items-scroll-box">
          <table className="set-items-table">
            <thead>
              <tr>
                <th style={{ width: 36, textAlign: 'center' }}>✓</th>
                <th style={{ width: 42 }}>Card</th>
                <th>Nome</th>
                <th>Nº</th>
                <th>Raridade</th>
                <th style={{ textAlign: 'right' }}>Ref. Mercado</th>
                <th style={{ textAlign: 'center' }}>No Set?</th>
              </tr>
            </thead>
            <tbody>
              {filteredCards.map((c) => {
                const isIncluded = !unselectedKeys.has(c.id);
                return (
                  <tr
                    key={c.id}
                    className={`set-card-row ${isIncluded ? 'is-included' : 'is-missing'}`}
                    onClick={() => toggleCard(c.id)}
                  >
                    <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isIncluded}
                        onChange={() => toggleCard(c.id)}
                        aria-label={`Incluir ${c.name} no set`}
                      />
                    </td>
                    <td>
                      <span className="set-card-mini-thumb">
                        {c.imageUrl ? <img src={c.imageUrl} alt="" loading="lazy" /> : null}
                      </span>
                    </td>
                    <td>
                      <strong className="set-card-name">{c.name}</strong>
                    </td>
                    <td>
                      <span className="set-card-num">{c.number}</span>
                    </td>
                    <td>
                      <span className="set-card-rarity">{c.rarity}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <span className="set-card-price">
                        {c.marketPrice?.avg ? brl(c.marketPrice.avg) : '—'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`pill ${isIncluded ? 'ativo' : 'inativo'}`} style={{ fontSize: '0.7rem' }}>
                        {isIncluded ? 'Inclusa' : 'Faltando'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filteredCards.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty" style={{ padding: 16 }}>
                    Nenhuma carta encontrada com "{filter}".
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {unselectedKeys.size > 0 && (
        <div className="set-items-missing-preview">
          <strong>⚠️ Cartas faltantes declaradas no anúncio ({unselectedKeys.size}):</strong>
          <p className="muted small">
            {cards
              .filter((c) => unselectedKeys.has(c.id))
              .map((c) => `#${c.number} ${c.name}`)
              .join(' · ')}
          </p>
        </div>
      )}
    </div>
  );
}

