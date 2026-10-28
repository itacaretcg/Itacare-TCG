import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, RARITY_CLASS, RARITY_LABEL, type CardHit, type CatalogHit } from '../lib/api';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { SearchIcon } from '../components/Icons';

const PRODUCTS_PREVIEW = 8;

/** "030/217": número de carta isolado (coleção/total), sem nome junto — busca precisa, uma
 * carta específica. Produto lacrado não tem numeração de carta, então nem faz sentido buscar
 * nessa fonte; só o catálogo de cartas participa. */
const NUMBER_QUERY_RX = /^[A-Za-z]*\d+[A-Za-z]*\s*\/\s*[A-Za-z]*\d+[A-Za-z]*$/;

/** Busca em todas as fontes externas (PokémonTCG/TCGdex/catálogo local) e no nosso catálogo de
 * produtos lacrados — mesmo quando ninguém vende ainda. Cada resultado só navega pra ficha de
 * ofertas (Task 5); quem quiser vender clica "Adicionar à minha loja" lá. */
export default function GlobalSearch() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const [cards, setCards] = useState<CardHit[]>([]);
  const [products, setProducts] = useState<CatalogHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) { setCards([]); setProducts([]); return; }
    setBusy(true);
    setError('');
    const productsPromise = NUMBER_QUERY_RX.test(trimmed) ? Promise.resolve<CatalogHit[]>([]) : api.catalogSearch(trimmed);
    Promise.all([productsPromise, api.cardSearch(trimmed)])
      .then(([p, c]) => { setProducts(p); setCards(c); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, [q]);

  const noResults = !busy && !error && q.trim() && cards.length === 0 && products.length === 0;

  return (
    <section className="section">
      <PageTitle icon={<SearchIcon />} title={q ? `Busca por "${q}"` : 'Busca global'} subtitle="Resultados do catálogo global — clique pra ver quem vende" backTo="/" />

      {busy && <p className="empty">Buscando...</p>}
      {error && <p className="error">{error}</p>}
      {noResults && <p className="empty">Nada encontrado para "{q}" — tente um termo mais curto ou em inglês.</p>}

      {products.length > 0 && (
        <section className="search-section">
          <div className="search-section-head">
            <h4>Produtos</h4>
            <span className="search-section-rule" aria-hidden />
            <Link to={`/produtos?q=${encodeURIComponent(q)}`} className="search-section-more">Ver todos</Link>
          </div>
          <ul className="card-picker-grid">
            {products.slice(0, PRODUCTS_PREVIEW).map((p) => (
              <li key={p.id}>
                <Link to={`/produtos/ofertas/${encodeURIComponent(`sealed:${p.id}`)}`} className="card-pick">
                  <span className="card-pick-art">
                    <img src={p.imageUrl} alt="" loading="lazy" />
                  </span>
                  <span className="card-pick-name">{p.name}</span>
                  <span className="card-pick-meta">{p.setName}</span>
                </Link>
                <ImageZoom src={p.imageUrl} zoomSrc={p.imageZoomUrl || undefined} alt={`${p.name} · ${p.setName}`} className="card-pick-zoom" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {cards.length > 0 && (
        <section className="search-section">
          <div className="search-section-head">
            <h4>Cartas avulsas</h4>
            <span className="search-section-rule" aria-hidden />
          </div>
          <ul className="card-picker-grid">
            {cards.map((c) => (
              <li key={c.id} className={RARITY_CLASS[c.rarity]}>
                <Link to={`/produtos/ofertas/${encodeURIComponent(`card:${c.id}`)}`} className="card-pick">
                  <span className="card-pick-art">
                    <img src={c.imageUrl} alt="" loading="lazy" />
                    {c.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[c.rarity]}`}>{RARITY_LABEL[c.rarity]}</span>}
                  </span>
                  <span className="card-pick-name">{c.name}</span>
                  <span className="card-pick-meta">{c.set} · {c.number}</span>
                </Link>
                <ImageZoom src={c.imageUrl} zoomSrc={c.imageLarge} alt={`${c.name} · ${c.set}`} className="card-pick-zoom" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
