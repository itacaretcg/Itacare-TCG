import { useEffect, useRef, useState } from 'react';
import {
  api,
  EXTENDED_GAMES,
  RARITY_CLASS,
  RARITY_LABEL,
  TOP_GAMES,
  type CardHit,
} from '../lib/api';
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

  const tabsRef = useRef<HTMLDivElement>(null);
  const firstTabRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const checkScroll = () => {
    const el = tabsRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    const reset = () => {
      const el = tabsRef.current;
      if (el) {
        el.scrollLeft = 0;
        setCanScrollLeft(false);
        setCanScrollRight(el.scrollWidth > el.clientWidth);
      }
    };
    reset();
    const raf = requestAnimationFrame(reset);
    const t1 = setTimeout(reset, 50);
    const t2 = setTimeout(reset, 150);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [selectedGame]);

  const scrollTabs = (offset: number) => {
    if (tabsRef.current) {
      tabsRef.current.scrollBy({ left: offset, behavior: 'smooth' });
      setTimeout(checkScroll, 200);
    }
  };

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
      {/* Abas dos Principais TCGs com rolagem horizontal e botões de navegação */}
      <div className="card-picker-game-tabs-wrapper">
        <button
          type="button"
          className={`card-picker-tab-scroll-btn left ${!canScrollLeft ? 'is-disabled' : ''}`}
          onClick={() => scrollTabs(-180)}
          disabled={!canScrollLeft}
          aria-label="Rolar jogos para a esquerda"
          title="Ver categorias anteriores"
        >
          ‹
        </button>
        <div
          className="card-picker-game-tabs-container"
          ref={tabsRef}
          onScroll={checkScroll}
        >
          <div className="card-picker-game-tabs" role="tablist" aria-label="Selecione o Card Game">
            {TOP_GAMES.map((game) => {
              const isActive = selectedGame === game.id;
              return (
                <button
                  key={game.id}
                  ref={game.id === 'pokemon' ? firstTabRef : undefined}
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
                tabIndex={-1}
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
        <button
          type="button"
          className={`card-picker-tab-scroll-btn right ${!canScrollRight ? 'is-disabled' : ''}`}
          onClick={() => scrollTabs(180)}
          disabled={!canScrollRight}
          aria-label="Rolar jogos para a direita"
          title="Ver mais categorias"
        >
          ›
        </button>
      </div>

      <label className="card-picker-search">
        <SearchIcon />
        <input
          ref={searchInputRef}
          autoFocus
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
        // Desduplicação defensiva no frontend: NUNCA permite que cartas da mesma edição/número apareçam duplicadas
        const seen = new Set<string>();
        const uniqueCards = results.filter((c) => {
          const normName = c.name
            .toLowerCase()
            .replace(/\s*-\s*[a-z0-9\.\-]+(?:\/[a-z0-9\.\-]+)?$/i, '')
            .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
            .trim();
          const cleanNum = (c.number || '').toLowerCase().trim();
          const parts = cleanNum.split('/').map((p) => p.replace(/^0+(?=\d)/, '').trim());
          const base = parts[0] || '';
          const total = parts[1] || null;
          const normSet = (c.set || '')
            .toLowerCase()
            .replace(/^(sv|swsh|sm|bw|xy|dp|ex|me|b&w)\s*:\s*/i, '')
            .replace(/[^a-z0-9]/g, '');

          // 1. Chave exata por ID
          if (c.id && seen.has(`id:${c.id}`)) return false;

          // 2. Chave por imagem exata
          if (c.imageUrl && seen.has(`img:${c.imageUrl}`)) return false;

          // 3. Chave por nome + total + número base
          const k1 = total && base ? `${normName}|total:${total}|num:${base}` : '';
          if (k1 && seen.has(k1)) return false;

          // 4. Chave por nome + set + número base
          const k2 = normSet && base ? `${normName}|set:${normSet}|num:${base}` : '';
          if (k2 && seen.has(k2)) return false;

          // 5. Promo codes (ex: bw02, sm227, swsh172) ou busca direta por número (ex: "012/086" ou "012"):
          // o par nome + base é globalmente único e não pode se repetir na grade!
          const isPromo = /[a-z]/i.test(base);
          const isNumSearch = Boolean(
            searched &&
            (/^\d+(\/\d+)?$/.test(searched.trim()) ||
             /^[A-Za-z]*\d+[A-Za-z]*(?:\/[A-Za-z]*\d+[A-Za-z]*)?$/.test(searched.trim()))
          );
          const k3 = base ? `${normName}|base:${base}` : '';
          if (k3 && (isPromo || isNumSearch) && seen.has(k3)) return false;

          if (c.id) seen.add(`id:${c.id}`);
          if (c.imageUrl) seen.add(`img:${c.imageUrl}`);
          if (k1) seen.add(k1);
          if (k2) seen.add(k2);
          if (k3) seen.add(k3);
          return true;
        });

        return (
          <div className="card-picker-results">
            <ul className="card-picker-grid">
              {uniqueCards.map((c) => {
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
                        <img
                          src={c.imageUrl}
                          alt=""
                          loading="lazy"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (c.imageLarge && img.src !== c.imageLarge && !img.dataset.triedLarge) {
                              img.dataset.triedLarge = 'true';
                              img.src = c.imageLarge;
                              return;
                            }
                            if (!img.dataset.triedEn) {
                              img.dataset.triedEn = 'true';
                              if (img.src.includes('_pt.')) {
                                img.src = img.src.replace('_pt.', '_en.');
                                return;
                              }
                              if (img.src.includes('/pt/')) {
                                img.src = img.src.replace('/pt/', '/en/');
                                return;
                              }
                            }
                            img.style.opacity = '0.35';
                          }}
                        />
                        {rarityLabel && c.rarity !== 'common' && (
                          <span className={`rarity-tag ${rarityClass}`}>{rarityLabel}</span>
                        )}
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
                    <ImageZoom
                      src={c.imageUrl}
                      zoomSrc={c.imageLarge || c.imageUrl}
                      alt={`${c.name} · ${c.set || ''}`}
                      className="card-pick-zoom"
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })()}
    </div>
  );
}
