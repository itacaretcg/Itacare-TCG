import { useEffect, useState, type ReactElement } from 'react';
import { useLocation } from 'react-router-dom';
import { InstagramIcon, UsersIcon, WhatsAppIcon } from './Icons';
import { useSite } from '../lib/site';
import { waLink } from '../lib/whatsapp';

/**
 * Barra fixa de redes sociais, à esquerda e centralizada verticalmente na tela. Fica escondida
 * enquanto o header (grande na Home, compacto nas outras páginas) ainda está visível — como ela
 * fica no meio da tela, numa página com header alto ela ficaria sobreposta ao header até o
 * usuário rolar; só aparece quando o rodapé do header já saiu por cima da viewport.
 */
export default function SocialRail() {
  const site = useSite();
  const location = useLocation();
  const [pastHeader, setPastHeader] = useState(false);

  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const header = document.querySelector('.scene, .mini-scene');
      setPastHeader(header ? header.getBoundingClientRect().bottom <= 0 : true);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
    // Reavalia a cada troca de rota: o header muda de altura (Scene x compacto) em cada uma.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);
  const links = [
    site.contactWhatsapp && { href: waLink(site.contactWhatsapp, 'Olá! Vim pelo site do Itacaré TCG.'), label: 'Fale no WhatsApp', icon: <WhatsAppIcon />, tone: 'whatsapp' },
    site.instagramUrl && { href: site.instagramUrl, label: 'Siga no Instagram', icon: <InstagramIcon />, tone: 'instagram' },
    site.whatsappCommunityUrl && { href: site.whatsappCommunityUrl, label: 'Entre na comunidade do WhatsApp', icon: <UsersIcon />, tone: 'community' },
  ].filter((l): l is { href: string; label: string; icon: ReactElement; tone: string } => Boolean(l));

  if (links.length === 0) return null;

  return (
    <nav className={`social-rail${pastHeader ? ' show' : ''}`} aria-label="Redes sociais" aria-hidden={!pastHeader}>
      {links.map((l) => (
        <a
          key={l.tone}
          href={l.href}
          target="_blank"
          rel="noreferrer"
          className={`social-rail-btn ${l.tone}`}
          aria-label={l.label}
          title={l.label}
          tabIndex={pastHeader ? 0 : -1}
        >
          {l.icon}
        </a>
      ))}
    </nav>
  );
}
