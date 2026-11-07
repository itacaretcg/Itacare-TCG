import { useEffect, useState } from 'react';
import {
  api,
  EXTENDED_GAMES,
  RARITY_CLASS,
  RARITY_LABEL,
  TOP_GAMES,
  type CardHit,
} from '../lib/api';
import { groupBySet } from '../lib/groupBySet';
import ImageZoom from './ImageZoom';
import { SearchIcon } from './Icons';

export interface CardPickerProps {
  onPick: (card: CardHit) => void;
  selectedId?: string;
  initialGame?: string;
  onGameChange?: (gameId: string) => void;
}

const GAME_PLACEHOLDERS: Record<string, string> = {
  pokemon: 'Número (025/165), nome (Pikachu, Charizard) ou ilustrador…',
  onepiece: 'Código (OP01-001) ou nome da carta (Luffy, Zoro, Nami)…',
  yugioh: 'Código (LOB-005) ou nome da carta (Dark Magician, Blue-Eyes)…',
  magic: 'Nome da carta (Black Lotus, Lightning Bolt) ou edição…',
  lorcana: 'Nome do personagem (Elsa, Mickey, Stitch) ou número…',
  digimon: 'Código (BT1-010) ou nome do Digimon (Agumon, Greymon)…',
  dbsfusion: 'Código (FB04-129) ou nome da carta (Goku, Vegeta)…',
  dbsmasters: 'Código (BT7-001) ou nome da carta (Goku, Vegeta)…',
  gundam: 'Código (ST01-001) ou nome da unidade (Gundam, Zaku)…',
};

export default function CardPicker({ onPick, selectedId, initialGame = 'pokemon', onGameChange }: CardPickerProps) {
  const [selectedGame, setSelectedGame] = useState<string>(initialGame);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CardHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState('');

  const changeGame = (g: string) => {
    setSelectedGame(g);
    onGameChange?.(g);
  };

  // Sincroniza se o initialGame mudar externamente
  useEffect(() => {
    if (initialGame && initialGame !== selectedGame) {
      setSelectedGame(initialGame);
    }
  }, [initialGame]);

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
        .cardSearch(term, 1, 40, selectedGame)
        .then((page) => {
          if (cancelled) return;
          // Garante que o jogo da busca está associado a cada resultado
          const itemsWithGame = page.items.map((it) => ({ ...it, game: it.game || selectedGame }));
          setResults(itemsWithGame);
          setSearched(term);
        })
        .catch((e: Error) => {
          if (!cancelled) setError(e.message);
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q, selectedGame]);

  const placeholder = GAME_PLACEHOLDERS[selectedGame] || 'Código da carta, personagem ou nome oficial…';
  const isExtendedSelected = EXTENDED_GAMES.some((g) => g.id === selectedGame);

  return (
    <div className="card-picker">
      {/* Abas dos Principais TCGs + Dropdown para os demais */}
      <div className="card-picker-game-tabs-container">
        <div className="card-picker-game-tabs" role="tablist" aria-label="Selecione o Card Game">
          {TOP_GAMES.map((game) => {
            const isActive = selectedGame === game.id;
            return (
              <button
                key={game.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`card-picker-tab-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => changeGame(game.id)}
              >
                <span className="tab-icon">{game.icon}</span>
                <span className="tab-label">{game.label}</span>
              </button>
            );
          })}
          <div className="card-picker-other-games">
            <select
              aria-label="Outros card games"
              className={`card-picker-other-select ${isExtendedSelected ? 'is-active' : ''}`}
              value={isExtendedSelected ? selectedGame : ''}
              onChange={(e) => {
                if (e.target.value) changeGame(e.target.value);
              }}
            >
              <option value="" disabled>
                Outros TCGs ({EXTENDED_GAMES.length})…
              </option>
              {EXTENDED_GAMES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <label className="card-picker-search">
        <SearchIcon />
        <input
          placeholder={placeholder}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar carta oficial"
        />
      </label>

      {busy && <p className="muted card-picker-status">Buscando cartas no catálogo oficial…</p>}
      {error && <p className="error card-picker-status">{error}</p>}
      {!busy && searched && results.length === 0 && (
        <p className="muted card-picker-status">Nenhuma carta encontrada para "{searched}".</p>
      )}

      {results.length > 0 && (() => {
        const isNumberSearch = Boolean(
          searched && (/^\d+(\/\d+)?$/.test(searched.trim()) || /^[A-Za-z]*\d+[A-Za-z]*(?:\/[A-Za-z]*\d+[A-Za-z]*)?$/.test(searched.trim()))
        );
        const setGroups = groupBySet(results, (h) => h.set, 'Edições e Coleções');
        const avgCardsPerGroup = setGroups.length > 0 ? results.length / setGroups.length : 0;
        // Se for busca por número ou coleções com poucas cartas cada, agrupa lado a lado
        const renderFlatGrid = isNumberSearch || avgCardsPerGroup <= 1.35;

        const renderCardItem = (c: CardHit) => {
          const isSelected = selectedId === c.id || selectedId === `card:${c.id}`;
          const rarityClass = RARITY_CLASS[c.rarity] || '';
          const rarityLabel = RARITY_LABEL[c.rarity] || c.rarity;
          return (
            <li key={c.id} className={`${rarityClass}${isSelected ? ' is-selected' : ''}`}>
              <button
                type="button"
                className="card-pick"
                onClick={() => onPick({ ...c, game: c.game || selectedGame })}
              >
                {c.set && (
                  <span className="card-pick-set-badge" title={c.set}>
                    {c.set}
                  </span>
                )}
                <span className="card-pick-art">
                  <img src={c.imageUrl} alt="" loading="lazy" />
                  {rarityLabel && c.rarity !== 'common' && (
                    <span className="card-pick-rarity-badge">{rarityLabel}</span>
                  )}
                  <ImageZoom
                    src={c.imageLarge || c.imageUrl}
                    alt={c.name}
                    className="card-pick-zoom-btn"
                  />
                </span>
                <span className="card-pick-name">{c.name}</span>
                <span className="card-pick-meta">
                  {c.number && <span>#{c.number}</span>}
                </span>
                {c.marketPrice && (
                  <span className="card-pick-price-pill" title="Preço sugerido pelo mercado nacional">
                    ✨ R$ {c.marketPrice.avg.toFixed(2).replace('.', ',')}
                  </span>
                )}
              </button>
            </li>
          );
        };

        return (
          <div className="card-picker-results">
            {renderFlatGrid ? (
              <ul className="card-picker-grid">
                {results.map((c) => renderCardItem(c))}
              </ul>
            ) : (
              setGroups.map(([set, hits]) => (
                <section key={set} className="card-picker-group">
                  <h4 className="card-picker-group-label">{set}</h4>
                  <ul className="card-picker-grid">
                    {hits.map((c) => renderCardItem(c))}
                  </ul>
                </section>
              ))
            )}
          </div>
        );
      })()}
    </div>
  );
}
