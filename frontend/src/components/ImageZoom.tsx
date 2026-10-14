import { useId, useState } from 'react';
import Modal from './Modal';

/** Imagem que abre em tamanho grande ao clicar (o card precisa ser visto de perto). */
export default function ImageZoom({
  src,
  zoomSrc,
  alt,
  className = '',
  children,
}: {
  src: string;
  zoomSrc?: string;
  alt: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const big = zoomSrc || src;
  return (
    <>
      <button type="button" className={`image-zoom ${className}`} onClick={() => setOpen(true)} aria-label={`Ampliar ${alt}`}>
        <img src={src} alt={alt} loading="lazy" />
        {children}
        <span className="image-zoom-hint" aria-hidden>⤢</span>
      </button>
      {open && (
        <Modal labelledBy={titleId} onClose={() => setOpen(false)} wide panelClassName="image-zoom-panel">
          <h2 id={titleId} className="sr-only">{alt}</h2>
          <img className="image-zoom-full" src={big} alt={alt} />
        </Modal>
      )}
    </>
  );
}
