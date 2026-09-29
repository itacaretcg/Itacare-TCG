import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import ProductArt from './Art';
import { BoltIcon, HandshakeIcon, PinTruckIcon, ShieldIcon, SparkleIcon } from './Icons';

const TRUST = [
  {
    tone: 'blue',
    icon: <ShieldIcon />,
    title: 'Vendedores verificados',
    text: 'Toda loja passa pela nossa aprovação antes de vender uma única carta.',
  },
  {
    tone: 'orange',
    icon: <HandshakeIcon />,
    title: 'Combine direto, sem taxa',
    text: 'Você fecha o pedido aqui e acerta Pix ou pagamento na entrega com o vendedor.',
  },
  {
    tone: 'mint',
    icon: <BoltIcon />,
    title: 'Entrega em até 30 min',
    text: 'Moto-entrega em Itacaré, com frete grátis a partir de R$ 150.',
  },
  {
    tone: 'violet',
    icon: <PinTruckIcon />,
    title: 'Toda a costa da Bahia',
    text: 'Ilhéus, Uruçuca, Serra Grande e mais cidades recebem seus pedidos.',
  },
] as const;

/** Conta de 0 até `value` quando o número entra na tela (respeita "reduzir movimento"). */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return;
    }
    let raf = 0;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1100);
        setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);

  return <span ref={ref}>{shown}</span>;
}

/** Substitui o antigo texto do header: agora é uma seção de verdade, com números reais e cartas em destaque. */
export default function Intro() {
  const [stats, setStats] = useState<{ products: number; sellers: number; orders: number } | null>(null);

  useEffect(() => {
    api.stats().then(setStats).catch(() => undefined);
  }, []);

  return (
    <>
      <section className="intro">
        <div className="intro-text">
          <h1>
            Seu Portal de <span className="grad-text">TCG</span> na Bahia
          </h1>
          <p>
            Cartas, boosters e boxes de vendedores de Itacaré e região. Compre com segurança, acompanhe cada pedido e
            receba em casa ou combine a retirada.
          </p>
          <div className="row">
            <Link to="/produtos" className="btn btn-blue btn-lg"><SparkleIcon /> Explorar produtos</Link>
            <Link to="/vender" className="btn btn-gold btn-lg">Quero vender</Link>
          </div>
          {stats && (
            <ul className="stat-chips" aria-label="Números do marketplace">
              <li><strong><CountUp value={stats.products} /></strong><span>produtos ativos</span></li>
              <li><strong><CountUp value={stats.sellers} /></strong><span>lojas locais</span></li>
              <li><strong><CountUp value={stats.orders} /></strong><span>pedidos feitos</span></li>
            </ul>
          )}
        </div>

        <div className="intro-art" aria-hidden>
          <span className="art-glow" />
          <div className="art-card a1"><ProductArt category="box" type="water" /></div>
          <div className="art-card a2"><ProductArt category="single" type="psychic" /></div>
          <div className="art-card a3"><ProductArt category="booster" type="fire" /></div>
          <i className="star s1" /><i className="star s2" /><i className="star s3" />
        </div>
      </section>

      <section className="trust-grid" aria-label="Por que comprar aqui">
        {TRUST.map((t) => (
          <article key={t.title} className={`trust-card tone-${t.tone}`}>
            <span className="trust-badge">{t.icon}</span>
            <h3>{t.title}</h3>
            <p>{t.text}</p>
            <span className="trust-ghost" aria-hidden>{t.icon}</span>
          </article>
        ))}
      </section>
    </>
  );
}
