import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, RARITY_LABEL, type Product, type ReferenceData } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ProductRow } from '../components/ProductCard';
import AddToStoreModal from '../components/AddToStoreModal';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { UsersIcon } from '../components/Icons';

type SellerCheck = 'checking' | 'none' | 'has-seller';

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
  const [reference, setReference] = useState<ReferenceData | null | undefined>(undefined);
  const [offers, setOffers] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sellerCheck, setSellerCheck] = useState<SellerCheck>('checking');
  const [addOpen, setAddOpen] = useState(false);

  const load = () => {
    setError('');
    api.productOffers(catalogRef)
      .then((r) => { setReference(r.reference); setOffers(r.offers); })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    setReference(undefined);
    setOffers([]);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogRef]);

  useEffect(() => {
    if (!user) { setSellerCheck('none'); return; }
    setSellerCheck('checking');
    api.mySeller().then(() => setSellerCheck('has-seller')).catch(() => setSellerCheck('none'));
  }, [user]);

  if (error) return <p className="error">{error}</p>;
  if (reference === undefined) return <p className="empty">Carregando...</p>;

  return (
    <section className="section">
      <PageTitle
        icon={<UsersIcon />}
        title={reference ? reference.name : 'Carta não encontrada'}
        subtitle={offers.length > 0 ? `${offers.length} vendedor${offers.length === 1 ? '' : 'es'} · do menor pro maior preço` : 'Nenhum vendedor ativo no momento'}
        onBack={goBack}
      />

      {!reference ? (
        <p className="empty">Essa carta/produto não foi encontrado — o link pode estar errado ou desatualizado.</p>
      ) : (
        <div className="product-detail card">
          <div className="thumb">
            <ImageZoom src={reference.imageUrl} zoomSrc={reference.imageZoomUrl || undefined} alt={reference.name} className="thumb-image" />
          </div>
          <div>
            <p className="kicker">{reference.setName}</p>
            <h1>{reference.name}</h1>
            {reference.rarity && reference.rarity !== 'common' && (
              <span className="rarity-tag lg">{RARITY_LABEL[reference.rarity as keyof typeof RARITY_LABEL] ?? reference.rarity}</span>
            )}

            <dl className="ref-info-grid">
              <div><dt>Categoria</dt><dd>{reference.refType === 'sealed' ? 'Produto lacrado' : 'Carta avulsa'}</dd></div>
              <div>
                <dt>Coleção</dt>
                <dd>
                  {reference.setRef ? (
                    <Link to={`/busca/colecao/${encodeURIComponent(reference.setRef)}`} className="link">{reference.setName || '—'}</Link>
                  ) : (
                    reference.setName || '—'
                  )}
                </dd>
              </div>
              {reference.number && <div><dt>Número</dt><dd>{reference.number}</dd></div>}
              {reference.artist && <div><dt>Artista</dt><dd>{reference.artist}</dd></div>}
              <div><dt>Jogo</dt><dd>Pokémon TCG</dd></div>
            </dl>

            {notice && <p className="success">{notice}</p>}

            <div className="ref-actions-row">
              {reference.sourceUrl && (
                <a href={reference.sourceUrl} target="_blank" rel="noreferrer" className="link ref-source-link">
                  {reference.sourceLabel ? `Dados: ${reference.sourceLabel}` : 'Ver mais detalhes na fonte oficial'} ↗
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

      {offers.length === 0 ? (
        reference && <p className="empty">Não há nenhum vendedor ativo pra essa carta/produto ainda.</p>
      ) : (
        <div className="rows">
          {offers.map((p) => <ProductRow key={p.id} product={p} />)}
        </div>
      )}

      {addOpen && reference && (
        <AddToStoreModal
          reference={{ ...reference, catalogRef }}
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
