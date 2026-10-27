import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from './Icons';

/** Cabeçalho colorido das páginas internas: título grande, subtítulo e ícone decorativo.
 * `backTo` é opcional e vira um botão redondo só de ícone, sobreposto ao banner — não soma
 * altura à seção, então o espaço até o header principal continua igual em todas as páginas.
 * `right` é opcional e também fica sobreposto (do lado oposto ao `backTo`) pelo mesmo motivo —
 * usado hoje só pela logo da loja no painel do vendedor. */
export default function PageTitle({ title, subtitle, icon, backTo, right }: { title: ReactNode; subtitle?: string; icon?: ReactNode; backTo?: string; right?: ReactNode }) {
  return (
    <header className="page-title">
      {backTo && (
        <Link to={backTo} className="page-title-back" aria-label="Voltar">
          <ArrowLeftIcon />
        </Link>
      )}
      {icon && <span className="page-title-icon" aria-hidden>{icon}</span>}
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {right && <div className="page-title-right">{right}</div>}
      <span className="page-title-waves" aria-hidden />
    </header>
  );
}
