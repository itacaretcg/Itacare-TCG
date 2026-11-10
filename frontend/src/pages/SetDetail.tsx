import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, RARITY_CLASS, RARITY_LABEL, type CardHit } from '../lib/api';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { TagIcon } from '../components/Icons';

const PAGE_SIZE = 60;

/** Todas as cartas de uma coleção — "clicar na coleção e ver tudo dela", igual o poke-folio
 * faz. Chega aqui a partir do link da coleção na ficha de "carta sem vendedor ainda"
 * (ProductOffers); cada carta daqui navega pra ficha dela normalmente. */
export default function SetDetail() {
  const { setRef = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Igual ProductOffers: essa página abre tanto da ficha de uma carta quanto (futuramente) de
  // outros lugares, então "voltar" precisa ser o histórico de verdade, não um destino fixo.
  const goBack = () => (location.key === 'default' ? navigate('/busca') : navigate(-1));
  const [setName, setSetName] = useState<string | null | undefined>(undefined);
  const [items, setItems] = useState<CardHit[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSetName(undefined);
    setItems([]);
    setTotal(0);
    setPage(1);
    setBusy(true);
    setError('');
    api
      .cardsBySet(setRef, 1, PAGE_SIZE)
      .then((r) => { setSetName(r.setName); setItems(r.items); setTotal(r.total); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, [setRef]);

  const loadMore = () => {
    if (loadingMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    api
      .cardsBySet(setRef, nextPage, PAGE_SIZE)
      .then((r) => { setItems((prev) => [...prev, ...r.items]); setTotal(r.total); setPage(nextPage); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingMore(false));
  };

  return (
    <section className="section">
      <PageTitle
        icon={<TagIcon />}
        title={setName === undefined ? 'Carregando...' : setName ?? 'Coleção não encontrada'}
        subtitle={total > 0 ? `${total} carta${total === 1 ? '' : 's'} da coleção` : ' '}
        onBack={goBack}
      />

      {busy && <p className="empty">Carregando...</p>}
      {error && <p className="error">{error}</p>}
      {!busy && !error && setName === null && <p className="empty">Essa coleção não foi encontrada.</p>}

      {items.length > 0 && (
        <section className="search-section">
          <ul className="card-picker-grid">
            {items.map((c) => (
              <li key={c.id} className={RARITY_CLASS[c.rarity]}>
                <Link
                  to={`/produtos/ofertas/${encodeURIComponent(`card:${c.id}`)}`}
                  state={{
                    fallbackCard: {
                      name: c.name,
                      imageUrl: c.imageUrl,
                      imageZoomUrl: c.imageLarge || c.imageUrl,
                      setName: c.set,
                      setRef: c.setRef || setRef,
                      number: c.number,
                      rarity: c.rarity,
                      artist: c.artist,
                      game: c.game || 'pokemon',
                      sourceUrl: c.sourceUrl,
                      refType: 'card',
                    },
                  }}
                  className="card-pick"
                >
                  <span className="card-pick-art">
                    <img
                      src={c.imageUrl}
                      alt=""
                      loading="lazy"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (c.imageLarge && img.src !== c.imageLarge && !img.dataset.triedLarge) {
                          img.dataset.triedLarge = 'true';
                          img.src = c.imageLarge;
                          return;
                        }
                        if (!img.dataset.triedEn) {
                          img.dataset.triedEn = 'true';
                          if (img.src.includes('_pt.')) {
                            img.src = img.src.replace('_pt.', '_en.');
                            return;
                          }
                          if (img.src.includes('/pt/')) {
                            img.src = img.src.replace('/pt/', '/en/');
                            return;
                          }
                        }
                        if (!img.dataset.triedBandai && (c.game === 'onepiece' || (c.id && c.id.startsWith('onepiece:')) || (c.number && /^[A-Z0-9]+-[0-9]+/i.test(c.number.trim())))) {
                          img.dataset.triedBandai = 'true';
                          const cleanNum = (c.number || '').trim().split(' ')[0].split('(')[0].trim().toUpperCase();
                          if (cleanNum) {
                            img.src = `https://en.onepiece-cardgame.com/images/cardlist/card/${cleanNum}.png`;
                            return;
                          }
                        }
                        img.style.display = 'none';
                      }}
                    />
                    {c.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[c.rarity]}`}>{RARITY_LABEL[c.rarity]}</span>}
                  </span>
                  <span className="card-pick-name">{c.name}</span>
                  <span className="card-pick-meta">{c.number}</span>
                </Link>
                <ImageZoom src={c.imageUrl} zoomSrc={c.imageLarge} alt={`${c.name} · ${c.number}`} className="card-pick-zoom" />
              </li>
            ))}
          </ul>
          {items.length < total && (
            <div className="search-load-more">
              <button type="button" className="btn btn-outline" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Carregando...' : 'Carregar mais cartas'}
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
