import { useEffect, useState } from 'react';
import { api, trimLogoUrl, type Partner } from '../lib/api';

export default function PartnersSection() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    api.partners().then(setPartners).catch(() => setPartners([]));
  }, []);

  if (partners.length === 0) return null;

  // Esteira contínua: duplica a lista e anima -50% pra fechar o loop sem emenda.
  const track = [...partners, ...partners];
  const duration = Math.max(18, partners.length * 5);

  return (
    <section
      className="partners-section"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      <div className="partners-header">
        <div className="tcg-carousel-tag">
          <span className="tcg-pulse-dot" />
          <span>Comunidade Itacaré TCG</span>
        </div>
        <h2 className="section-title partners-title">Parceiros</h2>
        <p className="tcg-carousel-sub">Marcas e lojas que apoiam a comunidade</p>
      </div>

      <div className="partners-track-wrapper">
        <div
          className="partners-track"
          style={{ animationDuration: `${duration}s`, animationPlayState: isPaused ? 'paused' : 'running' }}
        >
          {track.map((p, i) => {
            const Card = (
              <div className="partners-card-media">
                <img
                  src={trimLogoUrl(p.imageUrl)}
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
              <a key={`${p.id}-${i}`} href={p.url} target="_blank" rel="noopener noreferrer" className="partners-card-link" title={p.name} aria-hidden={i >= partners.length}>
                {Card}
                <span className="partners-card-name">{p.name}</span>
              </a>
            ) : (
              <div key={`${p.id}-${i}`} className="partners-card-link" title={p.name} aria-hidden={i >= partners.length}>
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
