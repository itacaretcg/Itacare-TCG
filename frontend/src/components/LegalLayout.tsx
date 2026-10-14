import type { ReactNode } from 'react';
import PageTitle from './PageTitle';

/** Estrutura compartilhada pelas páginas de política (privacidade, termos, cookies) — só texto corrido. */
export default function LegalLayout({
  icon,
  title,
  subtitle,
  updated,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <PageTitle icon={icon} title={title} subtitle={subtitle} />
      <article className="card legal-content">
        <p className="muted small legal-updated">Última atualização: {updated}</p>
        {children}
      </article>
    </section>
  );
}
