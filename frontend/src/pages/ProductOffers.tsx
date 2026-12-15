import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  api, CONDITION_LABEL, EXTENDED_GAMES, LANGUAGE_LABEL, RARITY_LABEL, TOP_GAMES, VARIANT_LABEL,
  type CardVariant, type Condition, type Language, type Product, type ReferenceData,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { ProductRow } from '../components/ProductCard';
import AddToStoreModal from '../components/AddToStoreModal';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { ChevronDown, UsersIcon } from '../components/Icons';

type SellerCheck = 'checking' | 'none' | 'has-seller';

const MIN_STOCK_OPTIONS = [
  { value: '', label: 'Qualquer quantidade' },
  { value: '2', label: '2 ou mais' },
  { value: '3', label: '3 ou mais' },
  { value: '4', label: '4 ou mais' },
];
const MIN_RATING_OPTIONS = [
  { value: '', label: 'Qualquer nota' },
  { value: '4', label: '4+ estrelas' },
  { value: '4.5', label: '4,5+ estrelas' },
];

/** "Mesma carta/produto, vários vendedores" — comparação de ofertas pelo catalogRef (igual
 * "Ver ofertas" do MyPcards), ordenada do menor pro maior preço (o backend já devolve assim).
 * Funciona mesmo quando ninguém vende ainda (busca global): nesse caso o backend resolve a
 * referência direto na fonte externa, e aqui aparece só o botão "Adicionar à minha loja". */
export default function ProductOffers() {
  const { catalogRef = '' } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Essa ficha abre tanto da busca (com termo/scroll que importa manter) quanto da página de
  // uma coleção — um destino fixo de "voltar" sempre perdia isso. location.key === 'default'
  // só acontece sem histórico de navegação real (ex.: link direto/aba nova) — aí não tem pra
  // onde voltar de verdade, então cai no catálogo.
  const goBack = () => (location.key === 'default' ? navigate('/produtos') : navigate(-1));
  const locationState = location.state as { fallbackCard?: ReferenceData } | null;
  const [reference, setReference] = useState<ReferenceData | null | undefined>(
    locationState?.fallbackCard ?? undefined,
  );
  const [offers, setOffers] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sellerCheck, setSellerCheck] = useState<SellerCheck>('checking');
  const [addOpen, setAddOpen] = useState(false);

  const [condition, setCondition] = useState('');
  const [cardLanguage, setCardLanguage] = useState('');
  const [variant, setVariant] = useState('');
  const [minStock, setMinStock] = useState('');
  const [minRating, setMinRating] = useState('');

  const effectiveRef = reference || locationState?.fallbackCard || null;

  const load = () => {
    setError('');
    api.productOffers(catalogRef, {
      condition,
      cardLanguage,
      variant,
      minStock: minStock ? Number(minStock) : undefined,
      minRating: minRating ? Number(minRating) : undefined,
    })
      .then((r) => {
        setReference(r.reference || locationState?.fallbackCard || null);
        setOffers(r.offers);
      })
      .catch((e: Error) => {
        if (locationState?.fallbackCard) {
          setReference(locationState.fallbackCard);
          setOffers([]);
        } else {
          setError(e.message);
        }
      });
  };

  useEffect(() => {
    setReference(locationState?.fallbackCard ?? undefined);
    setOffers([]);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogRef]);

  // Refaz a busca quando um filtro muda — sem resetar `reference`/`offers` antes (o efeito
  // acima já faz isso pra troca de carta), senão a página toda piscava pra "Carregando..."
  // a cada clique num dropdown. `didMountFilters` evita um fetch duplicado no primeiro render
  // (o efeito de cima já busca com os filtros default nesse momento).
  const didMountFilters = useRef(false);
  useEffect(() => {
    if (!didMountFilters.current) { didMountFilters.current = true; return; }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [condition, cardLanguage, variant, minStock, minRating]);

  useEffect(() => {
    if (!effectiveRef?.name) return;
    const setPart = effectiveRef.setName ? ` (${effectiveRef.setName}${effectiveRef.number ? ` ${effectiveRef.number}` : ''})` : '';
    if (offers.length > 0) {
      const minPrice = Math.min(...offers.map((o) => o.price)).toFixed(2).replace('.', ',');
      document.title = `${effectiveRef.name}${setPart} — Ofertas a partir de R$ ${minPrice} | Itacaré TCG`;
    } else {
      document.title = `Ofertas de ${effectiveRef.name}${setPart} | Itacaré TCG`;
    }
  }, [effectiveRef?.name, effectiveRef?.setName, effectiveRef?.number, offers]);

  useEffect(() => {
    if (!user) { setSellerCheck('none'); return; }
    setSellerCheck('checking');
    api.mySeller().then(() => setSellerCheck('has-seller')).catch(() => setSellerCheck('none'));
  }, [user]);

  if (error && !effectiveRef) return <p className="error">{error}</p>;
  if (reference === undefined && !effectiveRef) return <p className="empty">Carregando...</p>;

  const gameLabel =
    [...TOP_GAMES, ...EXTENDED_GAMES, { id: 'universal', label: 'Universal' }].find(
      (g) => g.id === effectiveRef?.game,
    )?.label || effectiveRef?.game || 'Pokémon TCG';

  return (
    <section className="section">
      <PageTitle
        icon={<UsersIcon />}
        title={effectiveRef ? effectiveRef.name : 'Carta não encontrada'}
        subtitle={offers.length > 0 ? `${offers.length} vendedor${offers.length === 1 ? '' : 'es'} · do menor pro maior preço` : 'Nenhum vendedor com estoque no momento'}
        onBack={goBack}
      />

      {!effectiveRef ? (
        <div className="no-offers-banner card">
          <div className="no-offers-art">
            <img src="/logo.png" alt="Lugia Itacaré TCG" className="no-offers-mascot" />
          </div>
          <div className="no-offers-body">
            <span className="no-offers-badge">Sem anúncios no momento</span>
            <h2>Não temos essa carta à venda no momento</h2>
            <p>
              Não encontramos nenhum anúncio ativo para essa carta no momento. Pode ser que o estoque tenha acabado
              ou que nenhum colecionador a tenha listado ainda. Volte outra hora para conferir novas ofertas!
            </p>

            <div className="no-offers-cta-box">
              <p className="no-offers-cta-question">
                💡 <strong>Você tem essa carta na sua coleção e quer vender?</strong>
              </p>
              <p className="no-offers-cta-sub">
                Crie seu anúncio em poucos minutos e venda para colecionadores de toda a Bahia e do Brasil.
              </p>
              <div className="no-offers-btns">
                <Link to="/vender" className="btn btn-gold btn-lg">Abrir minha loja e vender</Link>
                <Link to="/colecoes" className="btn btn-outline">Ver coleções e TCGs</Link>
                <Link to="/produtos" className="btn btn-outline">Explorar catálogo</Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="product-detail card">
          <div className="thumb">
            <ImageZoom src={effectiveRef.imageUrl} zoomSrc={effectiveRef.imageZoomUrl || undefined} alt={effectiveRef.name} className="thumb-image" />
          </div>
          <div>
            <p className="kicker">{effectiveRef.setName}</p>
            <h1>{effectiveRef.name}</h1>
            {effectiveRef.rarity && effectiveRef.rarity !== 'common' && (
              <span className="rarity-tag lg">{RARITY_LABEL[effectiveRef.rarity as keyof typeof RARITY_LABEL] ?? effectiveRef.rarity}</span>
            )}

            <dl className="ref-info-grid">
              <div><dt>Categoria</dt><dd>{effectiveRef.refType === 'sealed' ? 'Produto lacrado' : 'Carta avulsa'}</dd></div>
              <div>
                <dt>Coleção</dt>
                <dd>
                  {effectiveRef.setRef ? (
                    <Link to={`/busca/colecao/${encodeURIComponent(effectiveRef.setRef)}`} className="link">{effectiveRef.setName || '—'}</Link>
                  ) : (
                    effectiveRef.setName || '—'
                  )}
                </dd>
              </div>
              {effectiveRef.number && <div><dt>Número</dt><dd>{effectiveRef.number}</dd></div>}
              {effectiveRef.artist && <div><dt>Artista</dt><dd>{effectiveRef.artist}</dd></div>}
              <div><dt>Jogo</dt><dd>{gameLabel}</dd></div>
            </dl>

            {notice && <p className="success">{notice}</p>}

            <div className="ref-actions-row">
              {effectiveRef.sourceUrl && (
                <a href={effectiveRef.sourceUrl} target="_blank" rel="noreferrer" className="link ref-source-link">
                  {effectiveRef.sourceLabel ? `Dados: ${effectiveRef.sourceLabel}` : 'Ver mais detalhes na fonte oficial'} ↗
                </a>
              )}
              {sellerCheck === 'checking' ? null : sellerCheck === 'none' && !user ? (
                <Link to="/entrar" className="btn btn-blue ref-cta">Entrar pra vender essa carta</Link>
              ) : sellerCheck === 'none' ? (
                <Link to="/vender" className="btn btn-blue ref-cta">Abra sua loja pra vender essa carta</Link>
              ) : (
                <button type="button" className="btn btn-blue ref-cta" onClick={() => setAddOpen(true)}>Adicionar à minha loja</button>
              )}
            </div>
          </div>
        </div>
      )}

      {effectiveRef && (
        <div className="catalog-controls offer-filters">
          <label className="select-wrap">
            <select value={condition} onChange={(e) => setCondition(e.target.value)}>
              {(['', 'NM', 'LP', 'MP', 'HP', 'DMG'] as (Condition | '')[]).map((c) => (
                <option key={c} value={c}>{c === '' ? 'Qualquer condição' : CONDITION_LABEL[c]}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="select-wrap">
            <select value={cardLanguage} onChange={(e) => setCardLanguage(e.target.value)}>
              {(['', 'pt', 'en', 'jp'] as (Language | '')[]).map((l) => (
                <option key={l} value={l}>{l === '' ? 'Qualquer idioma' : LANGUAGE_LABEL[l]}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="select-wrap">
            <select value={variant} onChange={(e) => setVariant(e.target.value)}>
              {([
                '', 'normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol',
              ] as (CardVariant | '')[]).map((v) => (
                <option key={v} value={v}>{v === '' ? 'Qualquer variante' : VARIANT_LABEL[v]}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="select-wrap">
            <select value={minStock} onChange={(e) => setMinStock(e.target.value)}>
              {MIN_STOCK_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ChevronDown />
          </label>
          <label className="select-wrap">
            <select value={minRating} onChange={(e) => setMinRating(e.target.value)}>
              {MIN_RATING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ChevronDown />
          </label>
        </div>
      )}

      {effectiveRef?.game === 'pokemon' && offers.some((o) => o.cardLanguage === 'jp') && (
        <p className="tournament-warning">
          ⚠️ Esta carta tem oferta em japonês — cartas de Pokémon em japonês não podem ser usadas em torneios oficiais no Brasil.
        </p>
      )}

      {effectiveRef && offers.length === 0 ? (
        <div className="no-offers-banner card">
          <div className="no-offers-art">
            <img src="/logo.png" alt="Lugia Itacaré TCG" className="no-offers-mascot" />
          </div>
          <div className="no-offers-body">
            <span className="no-offers-badge">Sem estoque no momento</span>
            <h2>Não temos essa carta à venda no momento</h2>
            <p>
              Nenhum colecionador ou loja está vendendo <strong>{effectiveRef.name}</strong> agora.
              Volte outra hora para conferir novas ofertas de colecionadores na região!
            </p>

            <div className="no-offers-cta-box">
              <p className="no-offers-cta-question">
                💡 <strong>Você tem essa carta na sua coleção e quer vender?</strong>
              </p>
              <p className="no-offers-cta-sub">
                Anuncie agora mesmo em poucos cliques e alcance centenas de colecionadores em busca desse card.
              </p>
              <div className="no-offers-btns">
                {sellerCheck === 'checking' ? null : sellerCheck === 'none' && !user ? (
                  <Link to="/entrar" className="btn btn-gold btn-lg">Entrar para vender essa carta</Link>
                ) : sellerCheck === 'none' ? (
                  <Link to="/vender" className="btn btn-gold btn-lg">Abrir minha loja e vender</Link>
                ) : (
                  <button type="button" className="btn btn-gold btn-lg" onClick={() => setAddOpen(true)}>
                    ➕ Anunciar esta carta na minha loja
                  </button>
                )}
                {effectiveRef.setRef && (
                  <Link to={`/busca/colecao/${encodeURIComponent(effectiveRef.setRef)}`} className="btn btn-outline">
                    ← Ver outras cartas desta coleção
                  </Link>
                )}
                <Link to="/produtos" className="btn btn-outline">
                  Ver produtos à venda no catálogo
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rows">
          {offers.map((p) => <ProductRow key={p.id} product={p} />)}
        </div>
      )}

      {addOpen && effectiveRef && (
        <AddToStoreModal
          reference={{ ...effectiveRef, catalogRef }}
          onClose={() => setAddOpen(false)}
          onDone={(saved) => {
            setAddOpen(false);
            // Produto lacrado/deck entra "pendente" até o admin aprovar (ver isFeeCategory no
            // backend) — não aparece na lista de ofertas abaixo até lá, então o aviso precisa
            // dizer isso, senão parece que sumiu.
            setNotice(
              saved.status === 'pendente'
                ? `"${saved.name}" enviado para aprovação — aparece nas ofertas assim que for aprovado.`
                : `"${saved.name}" adicionado à sua loja.`,
            );
            load();
          }}
        />
      )}
    </section>
  );
}
