import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from './Icons';

/** Cabeçalho colorido das páginas internas: título grande, subtítulo e ícone decorativo.
 * `backTo` é opcional e vira um botão redondo só de ícone, sobreposto ao banner — não soma
 * altura à seção, então o espaço até o header principal continua igual em todas as páginas.
 * Pra página só com UM jeito de chegar (ex.: pedidos/favoritos sempre vêm do perfil), `backTo`
 * como destino fixo (string) é o certo. Pra página alcançável de vários lugares (ex.: ficha de
 * oferta, que abre tanto da busca quanto de uma coleção), passe `onBack` em vez disso — usa o
 * histórico de navegação de verdade, então "voltar" sempre volta pra onde o usuário realmente
 * estava (resultado de busca com o termo certo, posição de scroll, etc.), não um destino fixo.
 * `right` é opcional e também fica sobreposto (do lado oposto ao botão de voltar) pelo mesmo
 * motivo que `backTo` — usado hoje só pela logo da loja no painel do vendedor. */
export default function PageTitle({
  title, subtitle, icon, backTo, onBack, right,
}: { title: ReactNode; subtitle?: string; icon?: ReactNode; backTo?: string; onBack?: () => void; right?: ReactNode }) {
  const hasBack = Boolean(onBack || backTo);
  return (
    <header className={`page-title${hasBack ? ' with-back' : ''}${right ? ' with-right' : ''}`}>
      {onBack ? (
        <button type="button" onClick={onBack} className="page-title-back" aria-label="Voltar">
          <ArrowLeftIcon />
        </button>
      ) : backTo && (
        <Link to={backTo} className="page-title-back" aria-label="Voltar">
          <ArrowLeftIcon />
        </Link>
      )}
      {icon && <span className="page-title-icon" aria-hidden>{icon}</span>}
      <div className="page-title-text">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {right && <div className="page-title-right">{right}</div>}
      <span className="page-title-waves" aria-hidden />
    </header>
  );
}
