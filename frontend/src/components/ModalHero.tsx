import type { ReactNode } from 'react';

export type ModalTone = 'blue' | 'gold' | 'violet';

/** Faixa de cabeçalho dos modais: cada tipo de modal tem a sua cor e o título centralizado. */
export default function ModalHero({ icon, title, subtitle, titleId, tone = 'blue' }: { icon: ReactNode; title: string; subtitle?: string; titleId: string; tone?: ModalTone }) {
  return (
    <header className={`modal-hero tone-${tone}`}>
      <span className="modal-hero-icon" aria-hidden>{icon}</span>
      <h2 id={titleId}>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
    </header>
  );
}
