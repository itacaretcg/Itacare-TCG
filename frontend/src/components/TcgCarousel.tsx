import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TCG_SHOWCASE, type TcgShowcaseItem } from '../lib/api';

export default function TcgCarousel() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [isPaused, setIsPaused] = useState(false);

  const checkScroll = () => {
    const el = trackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 10);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 10);
  };

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener('scroll', checkScroll, { passive: true });
    window.addEventListener('resize', checkScroll);
    return () => {
      el.removeEventListener('scroll', checkScroll);
      window.removeEventListener('resize', checkScroll);
    };
  }, []);

  // Auto-scroll suave e contínuo inspirado na Jornada Games
  useEffect(() => {
    if (isPaused) return;
    const interval = setInterval(() => {
      const el = trackRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (el.scrollLeft >= maxScroll - 4) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        el.scrollBy({ left: 320, behavior: 'smooth' });
      }
    }, 4500);

    return () => clearInterval(interval);
  }, [isPaused]);

  const scroll = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const scrollAmount = Math.max(280, Math.floor(el.clientWidth * 0.75));
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  return (
    <section
      className="tcg-carousel-section"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      <div className="tcg-carousel-header">
        <div>
          <div className="tcg-carousel-tag">
            <span className="tcg-pulse-dot" />
            <span>Card Games Oficiais</span>
          </div>
          <h2 className="tcg-carousel-title">Coleções &amp; TCGs</h2>
          <p className="tcg-carousel-sub">
            Explore sets oficiais, expansões e cartas de cada universo
          </p>
        </div>

        <div className="tcg-carousel-actions">
          <Link to="/colecoes" className="tcg-see-all-link">
            <span>Ver todas as coleções</span>
            <span aria-hidden>→</span>
          </Link>

          <div className="tcg-nav-btns">
            <button
              type="button"
              className="tcg-nav-btn"
              onClick={() => scroll('left')}
              disabled={!canScrollLeft}
              aria-label="Rolar para esquerda"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              className="tcg-nav-btn"
              onClick={() => scroll('right')}
              disabled={!canScrollRight}
              aria-label="Rolar para direita"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="tcg-carousel-track-wrapper">
        <div ref={trackRef} className="tcg-carousel-track">
          {TCG_SHOWCASE.map((item: TcgShowcaseItem) => (
            <Link
              key={item.id}
              to={`/colecoes/${item.id}`}
              className="tcg-card-link group"
              style={{ ['--accent' as string]: item.accentColor }}
            >
              <div className="tcg-card-media">
                <img
                  src={item.bannerUrl}
                  alt={item.name}
                  loading="lazy"
                  className="tcg-card-img"
                  style={item.bannerPosition ? { objectPosition: item.bannerPosition } : undefined}
                  onError={(e) => {
                    // Fallback visual caso a imagem não carregue
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <div className="tcg-card-gradient" />

                {item.badge && (
                  <span className="tcg-card-badge">
                    {item.badge}
                  </span>
                )}

                <div className="tcg-card-content">
                  <div className="tcg-card-title-row">
                    <span className="tcg-card-icon" aria-hidden>{item.icon}</span>
                    <h3 className="tcg-card-name">{item.name}</h3>
                  </div>
                  <p className="tcg-card-desc">{item.description}</p>
                  <div className="tcg-card-cta">
                    <span>Explorar coleções</span>
                    <span className="tcg-card-arrow">→</span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

