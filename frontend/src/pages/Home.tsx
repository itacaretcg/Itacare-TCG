import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, brl, type CardType, type Product } from '../lib/api';
import { useDelivery } from '../lib/site';
import ProductCard, { Thumb } from '../components/ProductCard';
import { EnergyIcon, MapIcon, TcgSymbolStrip, TruckIcon, TYPE_META } from '../components/Icons';
import ProductArt from '../components/Art';
import HowItWorks from '../components/HowItWorks';
import Intro from '../components/Intro';
import TcgCarousel from '../components/TcgCarousel';
import PartnersSection from '../components/PartnersSection';

const TYPE_STRIP: CardType[] = ['grass', 'fire', 'water', 'lightning', 'colorless', 'fighting'];
const GOLD_STRIP: CardType[] = ['grass', 'darkness', 'lightning', 'fighting', 'psychic', 'colorless', 'metal'];

const CATEGORY_TILES: { id: string; label: string; type: CardType }[] = [
  { id: 'single', label: 'Single Cards', type: 'water' },
  { id: 'booster', label: 'Boosters', type: 'fire' },
  { id: 'box', label: 'TCG Boxes', type: 'psychic' },
  { id: 'acessorio', label: 'Acessórios', type: 'colorless' },
];

/** Faixa de energias com linhas douradas. Com `onPick` vira filtro; sem ele, links para o catálogo. */
export function TypeStrip({ active, onPick }: { active?: string; onPick?: (t: CardType) => void }) {
  return (
    <div className="type-strip">
      <span className="line" />
      {TYPE_STRIP.map((t) =>
        onPick ? (
          <button key={t} type="button" onClick={() => onPick(t)} aria-label={t} className="plain">
            <EnergyIcon type={t} size={40} active={!active || active === t} />
          </button>
        ) : (
          <Link key={t} to={`/produtos?type=${t}`} aria-label={t}>
            <EnergyIcon type={t} size={40} />
          </Link>
        ),
      )}
      <span className="line" />
    </div>
  );
}

export default function Home() {
  const [featured, setFeatured] = useState<Product[] | null>(null);
  const [latest, setLatest] = useState<Product[] | null>(null);
  const delivery = useDelivery();
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api.featured()
      .then((f) => { if (alive) setFeatured(f); })
      .catch((e: Error) => { if (alive) { setFeatured([]); setError(e.message); } });
    api.latest()
      .then((l) => { if (alive) setLatest(l); })
      .catch((e: Error) => { if (alive) { setLatest([]); setError(e.message); } });
    return () => { alive = false; };
  }, []);

  return (
    <>
      <Intro />

      <TcgCarousel />

      {error && <p className="error">{error}</p>}

      <section className="section">
        <h2 className="section-title">Compre por categoria</h2>
        <div className="cat-tiles">
          {CATEGORY_TILES.map((c) => (
            <Link key={c.id} to={`/produtos?category=${c.id}`} className="cat-tile" style={{ ['--tc' as string]: TYPE_META[c.type].color }}>
              <span className="cat-icon"><EnergyIcon type={c.type} size={44} /></span>
              <span className="cat-name">{c.label}</span>
              <span className="cat-go">Ver tudo →</span>
              <span className="cat-ghost" aria-hidden><EnergyIcon type={c.type} size={120} gold /></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Produtos em destaque</h2>
        <div className="grid-4">
          {featured === null
            ? [0, 1, 2, 3].map((i) => <div key={i} className="home-card-skeleton" aria-hidden="true" />)
            : featured.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      <PartnersSection />

      <TcgSymbolStrip />

      <section className="sell-box sell-hero">
        <div className="sell-copy">
          <h2>Venda seus cards</h2>
          <p>Abra sua loja, anuncie seus produtos e alcance colecionadores de toda a região.</p>
          <p>Você anuncia, nós aprovamos e você combina a entrega em Itacaré ou envio pelos Correios.</p>
          <Link to="/vender" className="btn btn-gold btn-lg">Abrir minha loja</Link>
        </div>
        <div className="sell-art" aria-hidden>
          <img src="/logo.webp" alt="Lugia segurando carta de Pokémon TCG" className="sell-lugia-art" loading="lazy" decoding="async" />
        </div>
      </section>

      <div className="gold-strip">
        {GOLD_STRIP.map((t) => <EnergyIcon key={t} type={t} gold size={28} />)}
      </div>

      <HowItWorks />

      <section className="section">
        <h2 className="section-title">Últimas ofertas locais</h2>
        <div className="rows">
          {latest === null
            ? [0, 1, 2].map((i) => <div key={i} className="home-row-skeleton" aria-hidden="true" />)
            : latest.map((p) => (
                <article key={p.id} className="card row-card">
                  <Thumb product={p} />
                  <div className="row-info">
                    <strong>{p.seller}</strong>
                    <span className="muted">{p.name}</span>
                    <span className="price">{brl(p.price)}</span>
                  </div>
                  <Link to={`/produtos/${p.id}`} className="btn btn-blue">Ver Produto</Link>
                </article>
              ))}
        </div>
      </section>

      <section className="section center">
        <h2 className="section-title">Opções de entrega</h2>
        <div className="delivery">
          {delivery.map((d, i) => (
            <div key={d.id} className="delivery-item">
              <span className="delivery-icon">{i === 0 ? <TruckIcon /> : <MapIcon />}</span>
              <div>
                <strong>{d.region}</strong>
                <p>Tempo: {d.time}</p>
                <p>Frete: {d.quotedByCep ? 'calculado pelo CEP no carrinho' : brl(d.fee)}{d.freeAbove != null && <> · grátis acima de {brl(d.freeAbove)}</>}</p>
              </div>
            </div>
          ))}
        </div>
        <p><Link to="/entrega" className="link">Ver detalhes de entrega →</Link></p>
      </section>
    </>
  );
}
