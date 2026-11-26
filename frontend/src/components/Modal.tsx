import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal genérico: trava o scroll, prende o foco (Tab não escapa), fecha com Escape ou clique
 * no fundo, e devolve o foco a quem abriu o modal ao fechar. Renderiza via portal no <body>.
 */
export default function Modal({
  onClose,
  labelledBy,
  children,
  wide = false,
  panelClassName = '',
  overlayClassName = '',
}: {
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
  wide?: boolean;
  /** Classe extra no painel — usada por variantes como o drawer do carrinho (ancorado à direita). */
  panelClassName?: string;
  overlayClassName?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    openerRef.current = document.activeElement;
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    const focusFirst = () => {
      const panel = panelRef.current;
      const target = panel?.querySelector<HTMLElement>('input:not([type=hidden]):not([tabindex="-1"])') ??
        panel?.querySelector<HTMLElement>('textarea:not([tabindex="-1"])') ??
        panel?.querySelector<HTMLElement>('select:not([tabindex="-1"])') ??
        panel?.querySelector<HTMLElement>(FOCUSABLE);
      target?.focus({ preventScroll: true });
    };
    const t = window.setTimeout(focusFirst, 50);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);

    return () => {
      window.clearTimeout(t);
      document.documentElement.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey, true);
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, []);

  return createPortal(
    <div
      className={`modal-overlay${overlayClassName ? ` ${overlayClassName}` : ''}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      // O React propaga eventos pela árvore de componentes, não pela árvore visual do DOM — como
      // isso é um portal, sem isso um clique aqui dentro (ex.: fechar) também acionaria o onClick
      // de quem abriu o modal (ex.: o <Link> de um card de produto), navegando sem querer.
      onClick={(e) => e.stopPropagation()}
    >
      <div className={`modal-panel${wide ? ' wide' : ''}${panelClassName ? ` ${panelClassName}` : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={panelRef}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fechar">
          <CloseIcon />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}
