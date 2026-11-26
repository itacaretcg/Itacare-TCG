import { useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { MENU } from '../lib/nav';
import DropdownPortal from './DropdownPortal';
import { MenuIcon } from './Icons';

/**
 * Hambúrguer com os mesmos links do menu principal. Em telas largas fica escondido (o menu
 * de pílulas já aparece); em telas estreitas substitui esse menu, que não cabia mais ali.
 */
export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="mobile-nav">
      <button ref={btnRef} type="button" className="round-btn" aria-label="Abrir menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MenuIcon />
      </button>
      <DropdownPortal open={open} anchorRef={btnRef} onClose={() => setOpen(false)}>
        {MENU.map((m) => (
          <NavLink key={m.to} to={m.to} end={m.end} role="menuitem" onClick={() => setOpen(false)}>
            {m.icon}
            {m.label}
            {m.badge && <span className="menu-badge">{m.badge}</span>}
          </NavLink>
        ))}
      </DropdownPortal>
    </div>
  );
}
