import type { ReactNode } from 'react';

export type ModalTone = 'blue' | 'gold' | 'violet';

/** Faixa de cabeçalho dos modais: cada tipo de modal tem a sua cor e o título centralizado. */
export default function ModalHero({ icon, title, subtitle, titleId, tone = 'blue' }: { icon: ReactNode; title: string; subtitle?: string; titleId: string; tone?: ModalTone }) {
  return (
    <header
      className={`modal-hero tone-${tone}`}
      style={{
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <span className="modal-hero-icon" aria-hidden style={{ margin: '0 auto 12px' }}>{icon}</span>
      <h2 id={titleId} style={{ textAlign: 'center', width: '100%', margin: 0 }}>{title}</h2>
      {subtitle && (
        <p style={{ textAlign: 'center', margin: '8px auto 0', maxWidth: 480, width: '100%' }}>
          {subtitle}
        </p>
      )}
    </header>
  );
}
