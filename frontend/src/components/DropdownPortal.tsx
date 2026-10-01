import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renderiza um menu suspenso fora da árvore do cabeçalho, direto no `<body>`, com a posição
 * calculada a partir do botão que o abre. Sem isso, o `overflow: hidden` do header (necessário
 * pra recortar a foto/onda certinho) também cortava o menu, e um menu perto da borda esquerda
 * (o hambúrguer) sempre abria "colado" ao abrir pra direita feito o resto.
 */
export default function DropdownPortal({
  open,
  anchorRef,
  onClose,
  children,
  width = 200,
}: {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (!r) return;
      // Alinha pela direita do botão, mas nunca deixa vazar pra fora da tela de nenhum dos lados.
      const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
      setPos({ top: r.bottom + 10, left });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, anchorRef, width]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchorRef]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      className="dropdown"
      role="menu"
      ref={ref}
      style={{ position: 'fixed', top: pos.top, left: pos.left, right: 'auto', width }}
    >
      {children}
    </div>,
    document.body,
  );
}
