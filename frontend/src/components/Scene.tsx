import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { useCartDrawer } from '../lib/cartDrawer';
import { MENU } from '../lib/nav';
import { CartIcon, SearchIcon } from './Icons';
import MobileNav from './MobileNav';
import NotificationBell from './NotificationBell';
import UserMenu from './UserMenu';

// Posições fixas (sem Math.random) para o brilho na água não "pular" a cada renderização.
const SPARKLES = Array.from({ length: 18 }, (_, i) => ({
  left: 38 + ((i * 37) % 60),
  top: 52 + ((i * 53) % 34),
  delay: ((i * 0.63) % 4).toFixed(2),
  dur: (2.2 + ((i * 0.41) % 2.4)).toFixed(2),
  size: 3 + (i % 3),
}));

const CLOUDS = [
  { top: 6, width: 260, opacity: 0.75, dur: 150, delay: -20 },
  { top: 21, width: 190, opacity: 0.55, dur: 110, delay: -75 },
  { top: 33, width: 320, opacity: 0.6, dur: 190, delay: -120 },
];

const BIRDS = [
  { top: 14, size: 30, dur: 34, delay: -6 },
  { top: 20, size: 22, dur: 41, delay: -19 },
  { top: 9, size: 17, dur: 47, delay: -31 },
];

const waveLine = (y: number, amp: number) => `M0 ${y}` + ` q50 ${-amp} 100 0 t100 0`.repeat(4);

/**
 * Topo do site, "vivo": a foto tem zoom lento e parallax com o mouse, e por cima há nuvens à deriva,
 * gaivotas, brilho na água e ondas animadas. Se existir public/praia.mp4, ele toca por cima da foto.
 * Tudo usa só transform/opacity e respeita "reduzir movimento" do sistema.
 */
type SearchMode = 'local' | 'global';

export default function Scene() {
  const [q, setQ] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('local');
  const [videoOn, setVideoOn] = useState(false);
  const navigate = useNavigate();
  const { count } = useCart();
  const { openDrawer } = useCartDrawer();
  const sceneRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const cloudRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    // Em touch (celular), alguns navegadores disparam "pointermove" durante o toque/scroll —
    // isso movia a foto/nuvens sozinho, de forma imprevisível. Paralaxe é coisa de mouse mesmo.
    if (!scene || window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    const apply = () => {
      raf = 0;
      if (bgRef.current) bgRef.current.style.transform = `translate3d(${(-tx * 16).toFixed(1)}px, ${(-ty * 9).toFixed(1)}px, 0)`;
      if (cloudRef.current) cloudRef.current.style.transform = `translate3d(${(-tx * 34).toFixed(1)}px, ${(-ty * 14).toFixed(1)}px, 0)`;
    };
    const onMove = (e: PointerEvent) => {
      // Numa janela estreita (desktop redimensionado ou celular), o header é baixo demais pra
      // paralaxe: o deslocamento da foto abre uma fresta entre ela e a onda fixa por baixo.
      if (window.innerWidth <= 860) return;
      const r = scene.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    // Se a janela encolher pra largura estreita com a foto já deslocada (redimensionando o
    // navegador, sem o mouse "sair" da cena), volta a foto pro lugar alinhado com a onda.
    const onResize = () => {
      if (window.innerWidth > 860) return;
      tx = 0;
      ty = 0;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    scene.addEventListener('pointermove', onMove);
    scene.addEventListener('pointerleave', onLeave);
    window.addEventListener('resize', onResize);
    return () => {
      scene.removeEventListener('pointermove', onMove);
      scene.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate(searchMode === 'local' ? `/produtos?q=${encodeURIComponent(q)}` : `/busca?q=${encodeURIComponent(q)}`);
  };

  return (
    <div className="scene" ref={sceneRef}>
      <div className="scene-bg" ref={bgRef} aria-hidden>
        <div className="scene-photo" />
        <video
          className={`scene-video${videoOn ? ' on' : ''}`}
          src="/praia.mp4"
          poster="/praia.jpg"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onCanPlay={() => setVideoOn(true)}
          onError={() => setVideoOn(false)}
        />
      </div>
      <div className="scene-shade" aria-hidden />

      <div className="scene-clouds" ref={cloudRef} aria-hidden>
        {CLOUDS.map((c, i) => (
          <svg
            key={i}
            className="cloud"
            viewBox="0 0 200 70"
            style={{ top: `${c.top}%`, width: c.width, opacity: c.opacity, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }}
          >
            <g fill="#fff">
              <ellipse cx="60" cy="46" rx="52" ry="18" />
              <ellipse cx="102" cy="36" rx="44" ry="24" />
              <ellipse cx="146" cy="46" rx="46" ry="17" />
              <ellipse cx="84" cy="28" rx="30" ry="18" />
            </g>
          </svg>
        ))}
      </div>

      <div className="scene-birds" aria-hidden>
        {BIRDS.map((b, i) => (
          <svg
            key={i}
            className="bird"
            viewBox="0 0 30 14"
            style={{ top: `${b.top}%`, width: b.size, animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }}
          >
            <g className="wings">
              <path d="M1 8 Q8 -1 15 8 Q22 -1 29 8" fill="none" stroke="#12324f" strokeWidth="2" strokeLinecap="round" />
            </g>
          </svg>
        ))}
      </div>

      <div className="scene-sparkles" aria-hidden>
        {SPARKLES.map((s, i) => (
          <i key={i} style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }} />
        ))}
      </div>

      <svg className="scene-wave w1" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden>
        <path d={waveLine(30, 10)} fill="none" stroke="#fff" strokeWidth="2.500" strokeOpacity="0.75" strokeLinecap="round" />
      </svg>
      <svg className="scene-wave w2" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden>
        <path d={waveLine(34, 12)} fill="none" stroke="#c6f6ff" strokeWidth="2" strokeOpacity="0.6" strokeLinecap="round" />
      </svg>

      <div className="scene-inner">
        <Link to="/" className="logo-big" aria-label="Itacaré TCG - início">
          <img src="/logo.png" alt="Itacaré TCG - A magia encontra o mar" />
        </Link>
        {/* Busca + menu num único bloco compacto: sem isso, a logo (mais alta) força as
            linhas do grid a esticarem e o menu vira um retângulo enorme. */}
        <div className="header-stack">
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
          <nav className="menu">
            {MENU.map((m) => (
              <NavLink key={m.to} to={m.to} end={m.end}>{m.icon}{m.label}</NavLink>
            ))}
          </nav>
        </div>
        <div className="actions">
          <MobileNav />
          <NotificationBell />
          <UserMenu />
          <button type="button" className="round-btn cart" onClick={openDrawer} aria-label={`Carrinho, ${count} ${count === 1 ? 'item' : 'itens'}`}>
            <CartIcon />
            {count > 0 && <span className="cart-count">{count}</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
