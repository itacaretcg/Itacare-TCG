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
}

const GAME_PLACEHOLDERS: Record<string, string> = {
  pokemon: 'Número (025/165), nome (Pikachu, Charizard) ou ilustrador…',
  onepiece: 'Nome da carta (Luffy, Zoro, Nami) ou código (OP01-001)…',
  yugioh: 'Nome da carta (Dark Magician, Blue-Eyes) ou código (LOB-005)…',
  magic: 'Nome da carta (Black Lotus, Lightning Bolt) ou edição…',
  lorcana: 'Nome do personagem (Elsa, Mickey, Stitch) ou número…',
  digimon: 'Nome do Digimon (Agumon, Greymon) ou código (BT1-010)…',
  dbsfusion: 'Nome da carta (Goku, Vegeta) ou código…',
  gundam: 'Nome da unidade (Gundam, Zaku) ou código…',
};

export default function CardPicker({ onPick, selectedId, initialGame = 'pokemon' }: CardPickerProps) {
  const [selectedGame, setSelectedGame] = useState<string>(initialGame);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CardHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState('');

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

  const placeholder = GAME_PLACEHOLDERS[selectedGame] || 'Nome da carta, personagem ou código oficial…';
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
                onClick={() => setSelectedGame(game.id)}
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
                if (e.target.value) setSelectedGame(e.target.value);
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

      {results.length > 0 && (
        <div className="card-picker-results">
          {groupBySet(results, (h) => h.set, 'Edições e Coleções').map(([set, hits]) => (
            <section key={set} className="card-picker-group">
              <h4 className="card-picker-group-label">{set}</h4>
              <ul className="card-picker-grid">
                {hits.map((c) => {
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
                        <span className="card-pick-art">
                          <img src={c.imageUrl} alt="" loading="lazy" />
                          {rarityLabel && c.rarity !== 'common' && (
                            <span className={`rarity-tag ${rarityClass}`}>{rarityLabel}</span>
                          )}
                          {c.marketPrice && (
                            <span
                              className="card-pick-market-badge"
                              title={`Cotação MYP Cards BR: Méd R$ ${c.marketPrice.avg.toFixed(2)} | Mín R$ ${c.marketPrice.min.toFixed(2)}`}
                            >
                              💎 R$ {c.marketPrice.avg.toFixed(2).replace('.', ',')}
                            </span>
                          )}
                        </span>
                        <span className="card-pick-name">{c.name}</span>
                        <span className="card-pick-meta">
                          {c.number}
                          {c.marketPrice && (
                            <span className="card-pick-meta-price">
                              Méd: R$ {c.marketPrice.avg.toFixed(2).replace('.', ',')}
                            </span>
                          )}
                        </span>
                      </button>
                      <ImageZoom
                        src={c.imageUrl}
                        zoomSrc={c.imageLarge}
                        alt={`${c.name} · ${c.set}`}
                        className="card-pick-zoom"
                      />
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
