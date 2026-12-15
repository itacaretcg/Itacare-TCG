import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api';

function visitorId(): string | null {
  try {
    let id = localStorage.getItem('itacare.vid');
    if (!id) {
      id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('itacare.vid', id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Contagem anônima de páginas vistas (sem cookies de terceiros, sem dados pessoais). */
export default function PageTracker() {
  const { pathname } = useLocation();
  const isInitialMount = useRef(true);

  useEffect(() => {
    // Não contabiliza visualizações internas do painel de administração
    if (pathname.startsWith('/admin')) return;
    if (typeof navigator !== 'undefined' && navigator.doNotTrack === '1') return;

    const vid = visitorId();
    api.analyticsHit(pathname, vid ?? undefined);

    // Na carga inicial, preserva a <link rel="canonical"> injetada pelo SSR (ex.: /produtos/:id
    // apontando para /produtos/ofertas/:catalogRef, ou encoding exato de catalogRef e "/" na home).
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    // Mantém a tag canônica no DOM sincronizada em navegações client-side no SPA
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical && typeof window !== 'undefined') {
      const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
      canonical.href = `${window.location.origin}${cleanPath}`;
    }
  }, [pathname]);

  return null;
}

