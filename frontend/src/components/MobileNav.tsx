import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { MENU } from '../lib/nav';
import { MenuIcon } from './Icons';

/**
 * Hambúrguer com os mesmos links do menu principal. Em telas largas fica escondido (o menu
 * de pílulas já aparece); em telas estreitas substitui esse menu, que não cabia mais ali.
 */
export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="mobile-nav" ref={ref}>
      <button type="button" className="round-btn" aria-label="Abrir menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MenuIcon />
      </button>
      {open && (
        <nav className="dropdown" role="menu">
          {MENU.map((m) => (
            <NavLink key={m.to} to={m.to} end={m.end} role="menuitem" onClick={() => setOpen(false)}>
              {m.icon}
              {m.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
