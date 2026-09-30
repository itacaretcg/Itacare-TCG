import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from './Icons';

/**
 * Header mínimo para todas as páginas exceto a Home: só um botão de voltar ao início.
 * Busca, menu e carrinho já existem na Home — repeti-los em toda página secundária (perfil,
 * pedidos, admin...) só ocupava espaço sem servir pra nada ali. Quem quiser navegar ou buscar
 * volta ao início, que é o hub do site.
 */
export default function CompactHeader() {
  return (
    <header className="topnav-mini">
      <Link to="/" className="back-home">
        <ArrowLeftIcon /> Voltar para o início
      </Link>
    </header>
  );
}
