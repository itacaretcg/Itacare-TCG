import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchIcon } from './Icons';

type SearchMode = 'local' | 'global';

/** Busca com seletor de fonte (Itacaré TCG / Catálogo global) — usada tanto no header grande
 * (Scene) quanto no compacto (CompactHeader), pra não duplicar o estado/lógica nos dois. */
export default function SearchBar() {
  const [q, setQ] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('local');
  const navigate = useNavigate();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate(searchMode === 'local' ? `/produtos?q=${encodeURIComponent(q)}` : `/busca?q=${encodeURIComponent(q)}`);
  };

  return (
    <form className="topbar" onSubmit={onSubmit} role="search">
      <div className="search">
        <input
          type="search"
          aria-label="Buscar produtos"
          placeholder="Buscar cartas, boosters, boxes..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" aria-label="Buscar"><SearchIcon /></button>
      </div>
      <div className="search-mode" role="radiogroup" aria-label="Fonte da busca">
        <button
          type="button"
          role="radio"
          aria-checked={searchMode === 'local'}
          className={searchMode === 'local' ? 'active' : ''}
          onClick={() => setSearchMode('local')}
        >
          Itacaré TCG
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={searchMode === 'global'}
          className={searchMode === 'global' ? 'active' : ''}
          onClick={() => setSearchMode('global')}
        >
          Catálogo global
        </button>
      </div>
    </form>
  );
}
