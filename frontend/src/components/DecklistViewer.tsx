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
  const [previewCard, setPreviewCard] = useState<DeckItem | null>(null);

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

      <div className="decklist-sections-grid">
        {grouped.map((group) => (
          <div key={group.section} className="decklist-section-card">
            <div className="decklist-section-head">
              <h3>{group.label}</h3>
              <span>{group.count}</span>
            </div>
            <ul className="decklist-rows">
              {group.list.map((it, idx) => (
                <li key={`${it.name}-${idx}`} className={`decklist-row${it.isCover ? ' is-cover' : ''}`}>
                  <button
                    type="button"
                    className="decklist-row-btn"
                    onClick={() => it.imageUrl && setPreviewCard(it)}
                    disabled={!it.imageUrl}
                  >
                    <span className="decklist-qty">{it.qty}x</span>
                    {it.imageUrl ? (
                      <img src={it.imageUrl} alt={it.name} className="decklist-thumb" loading="lazy" />
                    ) : (
                      <span className="decklist-thumb placeholder">{it.name.slice(0, 2).toUpperCase()}</span>
                    )}
                    <span className="decklist-card-text">
                      <span className="decklist-card-name">
                        {it.name}
                        {it.isCover && <em className="decklist-star-tag">Destaque</em>}
                      </span>
                      {(it.setCode || it.cardNumber || it.finish) && (
                        <span className="decklist-card-sub">
                          {[it.setCode, it.cardNumber].filter(Boolean).join(' ')}
                          {it.finish && <strong className="decklist-finish-pill">{it.finish}</strong>}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {previewCard && previewCard.imageUrl && (
        <div
          className="decklist-zoom-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={previewCard.name}
          onClick={() => setPreviewCard(null)}
        >
          <div className="decklist-zoom-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="decklist-zoom-close"
              aria-label="Fechar visualização"
              onClick={() => setPreviewCard(null)}
            >
              ×
            </button>
            <img src={previewCard.imageUrl} alt={previewCard.name} />
            <div className="decklist-zoom-caption">
              <strong>{previewCard.qty}x {previewCard.name}</strong>
              {(previewCard.setCode || previewCard.cardNumber) && (
                <span>{[previewCard.setCode, previewCard.cardNumber].filter(Boolean).join(' · ')}</span>
              )}
              {previewCard.finish && <span className="decklist-finish-pill">{previewCard.finish}</span>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
