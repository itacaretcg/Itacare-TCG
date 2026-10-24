import { useEffect, useState } from 'react';
import { api, type CatalogHit } from '../lib/api';
import ImageZoom from './ImageZoom';
import { SearchIcon } from './Icons';

/**
 * Busca de produto lacrado (booster, box, acessório) no catálogo da TCGplayer espelhado em
 * nosso banco (ver backend/scripts/sync-sealed-products.ts). Nome e coleção vêm em inglês —
 * o vendedor pode ajustar o nome depois de escolher, se preferir um título em português.
 */
export default function CatalogPicker({ onPick }: { onPick: (hit: CatalogHit) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CatalogHit[]>([]);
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
        .catalogSearch(term)
        .then((list) => {
          if (cancelled) return;
          setResults(list);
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
          placeholder="Nome do produto (em inglês costuma achar mais — ex.: Elite Trainer Box)…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar produto no catálogo"
        />
      </label>
      {busy && <p className="muted card-picker-status">Buscando produto…</p>}
      {error && <p className="error card-picker-status">{error}</p>}
      {!busy && searched && results.length === 0 && (
        <p className="muted card-picker-status">Nenhum produto encontrado para "{searched}" — tente um termo mais curto ou em inglês.</p>
      )}
      {results.length > 0 && (
        <ul className="card-picker-grid">
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" className="card-pick" onClick={() => onPick(p)}>
                <img src={p.imageUrl} alt="" loading="lazy" />
                <span className="card-pick-name">{p.name}</span>
                <span className="card-pick-meta">{p.setName}</span>
              </button>
              <ImageZoom src={p.imageUrl} zoomSrc={p.imageZoomUrl || undefined} alt={`${p.name} · ${p.setName}`} className="card-pick-zoom" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
