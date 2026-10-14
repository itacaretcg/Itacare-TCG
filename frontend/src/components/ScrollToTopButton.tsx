import { useEffect, useState } from 'react';
import { ChevronDown } from './Icons';

const SHOW_AFTER_PX = 400;

/**
 * Botão flutuante de "voltar ao topo" — fixo no canto inferior esquerdo, em toda página (antes
 * só existia lá embaixo no rodapé, que ninguém via sem já estar no fim da página). Só aparece
 * depois de rolar um pouco, pra não ocupar espaço perto do topo à toa.
 */
export default function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);
  const [overFooter, setOverFooter] = useState(false);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setVisible(window.scrollY > SHOW_AFTER_PX);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const footer = document.querySelector('footer.footer');
    if (!footer) return;
    // O fundo do rodapé é quase a mesma cor do botão — "-90px" na base do viewport faz o anel
    // branco só acender quando o rodapé realmente alcançar a faixa onde o botão fica, não assim
    // que a primeira fatia dele aparece lá embaixo.
    const io = new IntersectionObserver(([entry]) => setOverFooter(Boolean(entry?.isIntersecting)), { rootMargin: '0px 0px -90px 0px' });
    io.observe(footer);
    return () => io.disconnect();
  }, []);

  return (
    <button
      type="button"
      className={`scroll-top-btn${visible ? ' show' : ''}${overFooter ? ' over-footer' : ''}`}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Voltar ao topo"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
    >
      <ChevronDown />
    </button>
  );
}
