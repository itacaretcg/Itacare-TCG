import { useMemo, useState } from 'react';
import type { DeckItem, DeckSection } from '../lib/api';

interface DecklistViewerProps {
  items: DeckItem[];
  format?: string;
}

const SECTION_LABELS: Record<DeckSection, string> = {
  pokemon: 'Pokémon',
  trainer: 'Treinadores',
  energy: 'Energias',
  other: 'Outros',
};

export default function DecklistViewer({ items, format }: DecklistViewerProps) {
  const [copied, setCopied] = useState(false);

  const defaultCard = useMemo(
    () => items.find((it) => it.isCover && it.imageUrl) ?? items.find((it) => it.imageUrl) ?? items[0] ?? null,
    [items],
  );
  const [hoveredCard, setHoveredCard] = useState<DeckItem | null>(null);
  const [mobileZoomCard, setMobileZoomCard] = useState<DeckItem | null>(null);

  const activeCard = hoveredCard ?? defaultCard;

  const grouped = useMemo(() => {
    const sections: DeckSection[] = ['pokemon', 'trainer', 'energy', 'other'];
    return sections
      .map((sec) => {
        const list = items.filter((it) => it.section === sec);
        const count = list.reduce((sum, it) => sum + it.qty, 0);
        return { section: sec, label: SECTION_LABELS[sec], list, count };
      })
      .filter((g) => g.list.length > 0);
  }, [items]);

  const totalCards = useMemo(() => items.reduce((sum, it) => sum + it.qty, 0), [items]);

  if (!items.length) return null;

  const copyList = async () => {
    const text = items.map((it) => `${it.qty} ${it.name}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRowClick = (it: DeckItem) => {
    if (!it.imageUrl) return;
    setHoveredCard(it);
    if (window.matchMedia('(max-width: 860px)').matches) {
      setMobileZoomCard(it);
    }
  };

  return (
    <section className="decklist-viewer" aria-label="Lista completa de cartas do deck">
      <div className="decklist-viewer-head">
        <div className="decklist-viewer-badges">
          <span className="decklist-total-pill">{totalCards} cartas</span>
          {format && <span className="decklist-format-pill">{format}</span>}
        </div>
        <h2>Decklist Completa</h2>
        <div className="decklist-viewer-summary">
          {grouped.map((g) => (
            <span key={g.section}>
              {g.label}: <strong>{g.count}</strong>
            </span>
          ))}
        </div>
        <button type="button" className="btn btn-outline decklist-copy-btn" onClick={copyList}>
          {copied ? 'Lista copiada!' : 'Copiar lista (PT-BR)'}
        </button>
      </div>

      <div className="decklist-split-layout">
        <aside className="decklist-preview-col" aria-label="Pré-visualização da carta">
          <div className="decklist-preview-card">
            {activeCard?.imageUrl ? (
              <img
                key={activeCard.imageUrl}
                src={activeCard.imageUrl}
                alt={activeCard.name}
                className="decklist-preview-img"
              />
            ) : (
              <div className="decklist-preview-empty">Passe o mouse em uma carta</div>
            )}
            {activeCard && (
              <div className="decklist-preview-meta">
                <strong>
                  {activeCard.qty}x {activeCard.name}
                </strong>
                {(activeCard.setCode || activeCard.cardNumber) && (
                  <span>{[activeCard.setCode, activeCard.cardNumber].filter(Boolean).join(' · ')}</span>
                )}
                {activeCard.isCover && <em className="decklist-star-tag">Carta destaque</em>}
              </div>
            )}
          </div>
        </aside>

        <div className="decklist-columns">
          {grouped.map((group) => (
            <div key={group.section} className="decklist-section-card">
              <div className="decklist-section-head">
                <h3>{group.label}</h3>
                <span>{group.count}</span>
              </div>
              <ul className="decklist-rows compact">
                {group.list.map((it, idx) => {
                  const isSelected = activeCard?.name === it.name && activeCard?.cardNumber === it.cardNumber;
                  return (
                    <li
                      key={`${it.name}-${idx}`}
                      className={`decklist-row${it.isCover ? ' is-cover' : ''}${isSelected ? ' is-active' : ''}`}
                    >
                      <button
                        type="button"
                        className="decklist-row-btn compact"
                        onMouseEnter={() => it.imageUrl && setHoveredCard(it)}
                        onFocus={() => it.imageUrl && setHoveredCard(it)}
                        onClick={() => handleRowClick(it)}
                      >
                        <span className="decklist-qty">{it.qty}</span>
                        <span className="decklist-card-text">
                          <span className="decklist-card-name">
                            {it.name}
                            {it.isCover && <em className="decklist-star-tag">Destaque</em>}
                          </span>
                        </span>
                        {(it.setCode || it.cardNumber) && (
                          <span className="decklist-row-code">
                            {[it.setCode, it.cardNumber].filter(Boolean).join(' ')}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {mobileZoomCard && mobileZoomCard.imageUrl && (
        <div
          className="decklist-zoom-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={mobileZoomCard.name}
          onClick={() => setMobileZoomCard(null)}
        >
          <div className="decklist-zoom-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="decklist-zoom-close"
              aria-label="Fechar visualização"
              onClick={() => setMobileZoomCard(null)}
            >
              ×
            </button>
            <img src={mobileZoomCard.imageUrl} alt={mobileZoomCard.name} />
            <div className="decklist-zoom-caption">
              <strong>
                {mobileZoomCard.qty}x {mobileZoomCard.name}
              </strong>
              {(mobileZoomCard.setCode || mobileZoomCard.cardNumber) && (
                <span>{[mobileZoomCard.setCode, mobileZoomCard.cardNumber].filter(Boolean).join(' · ')}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
