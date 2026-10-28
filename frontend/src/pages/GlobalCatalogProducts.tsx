import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type CatalogHit } from '../lib/api';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { TagIcon } from '../components/Icons';

const PAGE_SIZE = 40;

/** "Ver todos" da seção Produtos da busca global: só os produtos lacrados do catálogo externo
 * (TCGplayer, via nosso catálogo espelhado) que batem o nome — diferente de /produtos, que é o
 * que a própria Itacaré TCG vende. Aqui é pra achar O item certo e, aí sim, "Adicionar à minha
 * loja" na ficha dele (clicando em cada card). */
export default function GlobalCatalogProducts() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const [items, setItems] = useState<CatalogHit[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = q.trim();
    setPage(1);
    if (!trimmed) { setItems([]); setTotal(0); return; }
    setBusy(true);
    setError('');
    api
      .catalogSearch(trimmed, 1, PAGE_SIZE)
      .then((r) => { setItems(r.items); setTotal(r.total); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, [q]);

  const loadMore = () => {
    const trimmed = q.trim();
    if (!trimmed || loadingMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    api
      .catalogSearch(trimmed, nextPage, PAGE_SIZE)
      .then((r) => { setItems((prev) => [...prev, ...r.items]); setTotal(r.total); setPage(nextPage); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingMore(false));
  };

  const noResults = !busy && !error && q.trim() && items.length === 0;

  return (
    <section className="section">
      <PageTitle
        icon={<TagIcon />}
        title={q ? `Produtos para "${q}"` : 'Produtos'}
        subtitle={total > 0 ? `${total} produto${total === 1 ? '' : 's'} do catálogo global` : 'Catálogo global (TCGplayer) — clique pra ver quem vende'}
        backTo={`/busca?q=${encodeURIComponent(q)}`}
      />

      {busy && <p className="empty">Buscando...</p>}
      {error && <p className="error">{error}</p>}
      {noResults && <p className="empty">Nada encontrado para "{q}" — tente um termo mais curto ou em inglês.</p>}

      {items.length > 0 && (
        <section className="search-section">
          <ul className="card-picker-grid">
            {items.map((p) => (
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
          {items.length < total && (
            <div className="search-load-more">
              <button type="button" className="btn btn-outline" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Carregando...' : 'Carregar mais produtos'}
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
