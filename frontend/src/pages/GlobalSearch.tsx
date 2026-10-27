import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, RARITY_CLASS, RARITY_LABEL, type CardHit, type CatalogHit } from '../lib/api';
import { groupBySet } from '../lib/groupBySet';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { SearchIcon } from '../components/Icons';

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
    if (!q.trim()) { setCards([]); setProducts([]); return; }
    setBusy(true);
    setError('');
    Promise.all([api.catalogSearch(q), api.cardSearch(q)])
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
        <div className="card-picker-results">
          <section className="card-picker-group">
            <h4 className="card-picker-group-label">Produtos</h4>
            <ul className="card-picker-grid">
              {products.map((p) => (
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
        </div>
      )}

      {cards.length > 0 && (
        <div className="card-picker-results">
          <h4 className="card-picker-group-label">Cartas avulsas</h4>
          {groupBySet(cards, (c) => c.set, 'Outras edições').map(([set, hits]) => (
            <section key={set} className="card-picker-group">
              <h4 className="card-picker-group-label">{set}</h4>
              <ul className="card-picker-grid">
                {hits.map((c) => (
                  <li key={c.id} className={RARITY_CLASS[c.rarity]}>
                    <Link to={`/produtos/ofertas/${encodeURIComponent(`card:${c.id}`)}`} className="card-pick">
                      <span className="card-pick-art">
                        <img src={c.imageUrl} alt="" loading="lazy" />
                        {c.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[c.rarity]}`}>{RARITY_LABEL[c.rarity]}</span>}
                      </span>
                      <span className="card-pick-name">{c.name}</span>
                      <span className="card-pick-meta">{c.number}</span>
                    </Link>
                    <ImageZoom src={c.imageUrl} zoomSrc={c.imageLarge} alt={`${c.name} · ${c.set}`} className="card-pick-zoom" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
