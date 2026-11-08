import { useEffect, useState } from 'react';
import { api, type PokemonEditionSummary } from '../lib/api';
import { SearchIcon, TagIcon } from './Icons';

interface SetPickerProps {
  onPick: (set: PokemonEditionSummary) => void;
  selectedId?: string;
}

export default function SetPicker({ onPick, selectedId }: SetPickerProps) {
  const [q, setQ] = useState('');
  const [sets, setSets] = useState<PokemonEditionSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');

    const timer = setTimeout(() => {
      api
        .searchSets(q)
        .then((res) => {
          if (!cancelled) {
            setSets(res.items);
          }
        })
        .catch((err: Error) => {
          if (!cancelled) setError(err.message || 'Erro ao buscar coleções');
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, q ? 300 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  return (
    <div className="card-picker set-picker">
      <label className="card-picker-search">
        <SearchIcon />
        <input
          placeholder="Buscar coleção oficial (ex: 30 Anos, 151, Zenite Régio, Escarlate e Violeta)..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar coleção"
          autoFocus
        />
      </label>

      {busy && <p className="muted card-picker-status">Carregando coleções...</p>}
      {error && <p className="error card-picker-status">{error}</p>}
      {!busy && sets.length === 0 && (
        <p className="muted card-picker-status">Nenhuma coleção encontrada{q ? ` para "${q}"` : ''}.</p>
      )}

      {sets.length > 0 && (
        <div className="set-picker-grid">
          {sets.map((s) => {
            const isSelected = selectedId === s.id || selectedId === `set:${s.editionId}`;
            return (
              <button
                key={s.id}
                type="button"
                className={`set-picker-card ${isSelected ? 'is-selected' : ''}`}
                onClick={() => onPick(s)}
              >
                <div className="set-picker-icon">
                  {s.logoUrl || s.symbolUrl ? (
                    <img
                      src={(s.logoUrl || s.symbolUrl)!}
                      alt={s.name}
                      className="set-picker-logo-img"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                        const fallback = e.currentTarget.parentElement?.querySelector('.set-picker-fallback-icon');
                        if (fallback) (fallback as HTMLElement).style.display = 'flex';
                      }}
                    />
                  ) : null}
                  <span
                    className="set-picker-fallback-icon"
                    style={{ display: s.logoUrl || s.symbolUrl ? 'none' : 'flex' }}
                  >
                    <TagIcon />
                  </span>
                </div>
                <div className="set-picker-details">
                  <strong className="set-picker-name">{s.name}</strong>
                  {s.nameEn && s.nameEn !== s.name && (
                    <span className="set-picker-en-name">{s.nameEn}</span>
                  )}
                  <div className="set-picker-meta">
                    {s.code && <span className="set-picker-code">{s.code}</span>}
                    {s.totalCards && (
                      <span className="set-picker-total">{s.totalCards} cartas</span>
                    )}
                    {s.releaseDate && (
                      <span className="set-picker-date">
                        {s.releaseDate.slice(0, 4)}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

