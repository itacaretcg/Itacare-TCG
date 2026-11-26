import { useId, useState } from 'react';
import Modal from './Modal';

/** Imagem que abre em tamanho grande ao clicar (o card precisa ser visto de perto). */
export default function ImageZoom({
  src,
  zoomSrc,
  alt,
  className = '',
  style,
  children,
}: {
  src: string;
  zoomSrc?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const big = zoomSrc || src;
  return (
    <>
      <button
        type="button"
        className={`image-zoom ${className}`}
        style={style}
        onClick={(e) => {
          // Previne a navegação quando isso está dentro de um <Link> (ex.: card de produto) —
          // sem isso, o clique abriria o zoom E navegaria pra ficha do produto ao mesmo tempo.
          e.preventDefault();
          setOpen(true);
        }}
        aria-label={`Ampliar ${alt}`}
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={(e) => {
            // Mesmo fallback PT->EN que a miniatura sem zoom já tem (ProductCard.tsx) e que a
            // imagem grande do modal abaixo também tem — faltava só aqui, na miniatura visível
            // do card quando ele usa <ImageZoom> (ex.: "Você também pode gostar"), por isso
            // ficava quebrada sem nenhuma tentativa de recuperação.
            const img = e.currentTarget;
            if (!img.dataset.triedEn) {
              img.dataset.triedEn = 'true';
              if (img.src.includes('_pt.')) {
                img.src = img.src.replace('_pt.', '_en.');
                return;
              }
              if (img.src.includes('/pt/')) {
                img.src = img.src.replace('/pt/', '/en/');
                return;
              }
            }
            img.style.opacity = '0.35';
          }}
        />
        {children}
      </button>
      {open && (
        <Modal labelledBy={titleId} onClose={() => setOpen(false)} wide panelClassName="image-zoom-panel">
          <h2 id={titleId} className="sr-only">{alt}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', maxWidth: '100%' }}>
            <img
              className="image-zoom-full"
              src={big}
              alt={alt}
              style={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: '85vh',
                objectFit: 'contain',
                borderRadius: 12,
                imageRendering: 'auto',
                boxShadow: '0 12px 48px rgba(0, 0, 0, 0.35)',
              }}
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.dataset.triedEn) {
                  img.dataset.triedEn = 'true';
                  if (img.src.includes('_pt.')) {
                    img.src = img.src.replace('_pt.', '_en.');
                    return;
                  }
                  if (img.src.includes('/pt/')) {
                    img.src = img.src.replace('/pt/', '/en/');
                    return;
                  }
                }
                if (src && img.src !== src && !img.dataset.triedSrc) {
                  img.dataset.triedSrc = 'true';
                  img.src = src;
                  return;
                }
                img.style.opacity = '0.35';
              }}
            />
            {alt && (
              <span className="muted small" style={{ marginTop: 10, textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                {alt}
              </span>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
