import { useEffect, useState } from 'react';
import { api, type PokemonEditionSummary } from '../lib/api';
import { SearchIcon, TagIcon } from './Icons';

interface SetPickerProps {
  onPick: (set: PokemonEditionSummary & { game?: string }) => void;
  selectedId?: string;
  initialGame?: string;
  onGameChange?: (game: string) => void;
}

const SET_GAMES = [
  { id: 'pokemon', label: 'Pokémon TCG', icon: '⚡' },
  { id: 'onepiece', label: 'One Piece', icon: '🏴‍☠️' },
  { id: 'lorcana', label: 'Disney Lorcana', icon: '✨' },
  { id: 'dbsfusion', label: 'DBS Fusion', icon: '🐉' },
  { id: 'gundam', label: 'Gundam', icon: '🤖' },
];

export default function SetPicker({ onPick, selectedId, initialGame = 'pokemon', onGameChange }: SetPickerProps) {
  const [game, setGame] = useState(initialGame);
  const [q, setQ] = useState('');
  const [sets, setSets] = useState<PokemonEditionSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleGameSelect = (g: string) => {
    setGame(g);
    if (onGameChange) onGameChange(g);
  };

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');

    const timer = setTimeout(() => {
      api
        .searchSets(q, game)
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
  }, [q, game]);

  return (
    <div className="card-picker set-picker">
      <div className="card-picker-game-tabs" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {SET_GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`chip ${game === g.id ? 'on' : ''}`}
            onClick={() => handleGameSelect(g.id)}
            style={{ fontSize: '0.8rem', padding: '4px 10px' }}
          >
            <span>{g.icon}</span> {g.label}
          </button>
        ))}
      </div>

      <label className="card-picker-search">
        <SearchIcon />
        <input
          placeholder="Buscar coleção oficial (ex: 30 Anos, 151, OP-09, Zenite Régio)..."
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

