import { useEffect, useState } from 'react';
import { api, RARITY_CLASS, RARITY_LABEL, type CardHit } from '../lib/api';
import { groupBySet } from '../lib/groupBySet';
import ImageZoom from './ImageZoom';
import { SearchIcon } from './Icons';

/**
 * Busca de carta oficial: número (ex.: 025/165), nome (inglês ou português), ilustrador ou
 * nome + promo. Quem vende escolhe a carta e o nome, coleção, raridade e imagem vêm prontos.
 * Agrupado por coleção (igual um álbum) e com a mesma cor de raridade usada no catálogo —
 * pra reconhecer o valor da carta de relance, em vez de uma lista branca sem hierarquia.
 */
export default function CardPicker({ onPick, selectedId }: { onPick: (card: CardHit) => void; selectedId?: string }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CardHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState('');

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setSearched('');
      return;
    }
    let cancelled = false;
    setBusy(true);
    setError('');
    const t = window.setTimeout(() => {
      api
        .cardSearch(term)
        .then((page) => {
          if (cancelled) return;
          setResults(page.items);
          setSearched(term);
        })
        .catch((e: Error) => {
          if (!cancelled) setError(e.message);
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, 380);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="card-picker">
      <label className="card-picker-search">
        <SearchIcon />
        <input
          placeholder="Número (025/165), nome, ilustrador ou nome + promo…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar carta oficial"
        />
      </label>
      {busy && <p className="muted card-picker-status">Buscando cartas…</p>}
      {error && <p className="error card-picker-status">{error}</p>}
      {!busy && searched && results.length === 0 && <p className="muted card-picker-status">Nenhuma carta encontrada para "{searched}".</p>}
      {results.length > 0 && (
        <div className="card-picker-results">
          {groupBySet(results, (h) => h.set, 'Outras edições').map(([set, hits]) => (
            <section key={set} className="card-picker-group">
              <h4 className="card-picker-group-label">{set}</h4>
              <ul className="card-picker-grid">
                {hits.map((c) => {
                  const isSelected = selectedId === c.id || selectedId === `card:${c.id}`;
                  return (
                    <li key={c.id} className={`${RARITY_CLASS[c.rarity]}${isSelected ? ' is-selected' : ''}`}>
                      <button type="button" className="card-pick" onClick={() => onPick(c)}>
                        <span className="card-pick-art">
                          <img src={c.imageUrl} alt="" loading="lazy" />
                          {c.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[c.rarity]}`}>{RARITY_LABEL[c.rarity]}</span>}
                        </span>
                        <span className="card-pick-name">{c.name}</span>
                        <span className="card-pick-meta">{c.number}</span>
                      </button>
                      <ImageZoom src={c.imageUrl} zoomSrc={c.imageLarge} alt={`${c.name} · ${c.set}`} className="card-pick-zoom" />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
