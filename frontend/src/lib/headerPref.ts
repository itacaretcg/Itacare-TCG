import { useState } from 'react';

const KEY = 'itacare_header_compact';

/** Preferência de tamanho do header (grande/Scene vs. compacto), lembrada entre visitas — só
 * vale nas páginas que normalmente mostram o header grande (ver isMenuPage em App.tsx). */
export function useHeaderCompact(): [boolean, (v: boolean) => void] {
  const [compact, setCompactState] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });

  const setCompact = (v: boolean) => {
    setCompactState(v);
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      // ignora — pior caso, a preferência não sobrevive a um reload
    }
  };

  return [compact, setCompact];
}
