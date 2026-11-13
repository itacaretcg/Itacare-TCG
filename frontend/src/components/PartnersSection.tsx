import { useEffect, useRef, useState } from 'react';
import { api, type Partner } from '../lib/api';

export default function PartnersSection() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    api.partners().then(setPartners).catch(() => setPartners([]));
  }, []);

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
  }, [partners]);

  useEffect(() => {
    if (isPaused || partners.length === 0) return;
    const interval = setInterval(() => {
      const el = trackRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (el.scrollLeft >= maxScroll - 4) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        el.scrollBy({ left: 240, behavior: 'smooth' });
      }
    }, 4500);
    return () => clearInterval(interval);
  }, [isPaused, partners]);

  const scroll = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const scrollAmount = Math.max(200, Math.floor(el.clientWidth * 0.6));
    el.scrollBy({ left: direction === 'left' ? -scrollAmount : scrollAmount, behavior: 'smooth' });
  };

  if (partners.length === 0) return null;

  return (
    <section
      className="partners-section"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      <div className="tcg-carousel-header">
        <div>
          <h2 className="tcg-carousel-title partners-title">Parceiros</h2>
          <p className="tcg-carousel-sub">Marcas e lojas que apoiam a comunidade</p>
        </div>

        <div className="tcg-nav-btns">
          <button type="button" className="tcg-nav-btn" onClick={() => scroll('left')} disabled={!canScrollLeft} aria-label="Rolar para esquerda">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button type="button" className="tcg-nav-btn" onClick={() => scroll('right')} disabled={!canScrollRight} aria-label="Rolar para direita">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="tcg-carousel-track-wrapper">
        <div ref={trackRef} className="partners-track">
          {partners.map((p) => {
            const Card = (
              <div className="partners-card-media">
                <img
                  src={p.imageUrl}
                  alt={p.name}
                  loading="lazy"
                  className="partners-card-img"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              </div>
            );
            return p.url ? (
              <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" className="partners-card-link" title={p.name}>
                {Card}
                <span className="partners-card-name">{p.name}</span>
              </a>
            ) : (
              <div key={p.id} className="partners-card-link" title={p.name}>
                {Card}
                <span className="partners-card-name">{p.name}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
