import type { ReactNode } from 'react';

/** Cabeçalho colorido das páginas internas: título grande, subtítulo e ícone decorativo. */
export default function PageTitle({ title, subtitle, icon }: { title: ReactNode; subtitle?: string; icon?: ReactNode }) {
  return (
    <header className="page-title">
      {icon && <span className="page-title-icon" aria-hidden>{icon}</span>}
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <span className="page-title-waves" aria-hidden />
    </header>
  );
}
