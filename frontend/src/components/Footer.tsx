import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, brl, type DeliveryOption } from '../lib/api';
import { useAuth } from '../lib/auth';

/** Uma linha de onda que se repete a cada 200 unidades (o SVG tem 800 = 4 períodos). */
const waveLine = (y: number, amp: number) => `M0 ${y}` + ` q50 ${-amp} 100 0 t100 0`.repeat(4);

function WaveLayer({ y, amp, className }: { y: number; amp: number; className: string }) {
  return (
    <svg className={`wave ${className}`} viewBox="0 0 800 120" preserveAspectRatio="none" aria-hidden>
      <path d={waveLine(y, amp)} fill="none" stroke="#fff" strokeWidth="2" strokeOpacity="0.5" />
    </svg>
  );
}

export default function Footer() {
  const { user } = useAuth();
  const location = useLocation();
  const [delivery, setDelivery] = useState<DeliveryOption[]>([]);

  useEffect(() => {
    api.delivery().then(setDelivery).catch(() => undefined);
  }, []);

  return (
    <footer className="footer">
      {/* orla: areia -> espuma -> água rasa */}
      <svg className="shore" viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden>
        <path d="M0 0H1200V50C1050 78 900 26 750 54S450 82 300 48 100 34 0 58Z" fill="#fff3dc" />
        <path d="M0 58C100 34 150 82 300 48S600 26 750 54 1050 78 1200 50" fill="none" stroke="#a6ece0" strokeWidth="16" strokeOpacity="0.55" transform="translate(0 12)" />
        <path d="M0 58C100 34 150 82 300 48S600 26 750 54 1050 78 1200 50" fill="none" stroke="#fff" strokeWidth="6" strokeOpacity="0.95" strokeLinecap="round" transform="translate(0 4)" />
      </svg>

      <div className="sea" aria-hidden>
        <WaveLayer y={30} amp={14} className="w1" />
        <WaveLayer y={62} amp={18} className="w2" />
        <WaveLayer y={92} amp={22} className="w3" />
        <i className="spark s1" /><i className="spark s2" /><i className="spark s3" /><i className="spark s4" />
      </div>

      <div className="container footer-body">
        <div className="footer-grid">
          <section className="footer-brand">
            <img src="/logo.png" alt="Itacaré TCG" />
            <div>
              <strong>Itacaré TCG</strong>
              <p className="tagline">A magia encontra o mar.</p>
              <p>O marketplace de cartas colecionáveis de Itacaré e de toda a costa da Bahia.</p>
            </div>
          </section>

          <nav aria-label="Explorar">
            <h4>Explorar</h4>
            <Link to="/produtos">Todos os produtos</Link>
            <Link to="/produtos?category=single">Single Cards</Link>
            <Link to="/produtos?category=booster">Boosters</Link>
            <Link to="/produtos?category=box">TCG Boxes</Link>
            <Link to="/produtos?category=acessorio">Acessórios</Link>
          </nav>

          <nav aria-label="Sua conta">
            <h4>Sua conta</h4>
            {user ? (
              <>
                <Link to="/perfil">Meu perfil</Link>
                <Link to="/pedidos">Meus pedidos</Link>
                <Link to="/favoritos">Favoritos</Link>
              </>
            ) : (
              <>
                <Link to="/entrar" state={{ backgroundLocation: location }}>Entrar</Link>
                <Link to="/cadastro" state={{ backgroundLocation: location }}>Criar conta</Link>
              </>
            )}
            <Link to="/carrinho">Carrinho</Link>
            <Link to="/vender">Vender seus cards</Link>
          </nav>

          <section aria-label="Entrega">
            <h4>Entrega</h4>
            {delivery.length === 0 && <Link to="/entrega">Ver opções de entrega</Link>}
            {delivery.map((d) => (
              <p key={d.id} className="delivery-line">
                <strong>{d.region}</strong>
                <span>{d.time} · {brl(d.fee)} · grátis acima de {brl(d.freeAbove)}</span>
              </p>
            ))}
            {delivery.length > 0 && <Link to="/entrega" className="more">Detalhes de entrega →</Link>}
          </section>
        </div>

        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} Itacaré TCG · Itacaré, Bahia</p>
          <p className="disclaimer">Nomes e marcas de jogos de cartas pertencem aos seus respectivos proprietários.</p>
          <button type="button" className="to-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            Voltar ao topo ↑
          </button>
        </div>
      </div>
    </footer>
  );
}
