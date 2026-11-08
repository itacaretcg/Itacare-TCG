import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, brl, CONDITION_LABEL, hasCondition, RARITY_LABEL, type Product } from '../lib/api';
import { OffersBadge, Thumb, WishlistButton, langVariantLabel } from '../components/ProductCard';
import ProductCard from '../components/ProductCard';
import { ArrowLeftIcon, BoltIcon, EnergyIcon, HandshakeIcon, ShieldIcon, TYPE_META } from '../components/Icons';
import { useCart } from '../lib/cart';

const CATEGORY_LABEL = { single: 'Single Card', booster: 'Booster', box: 'TCG Box', acessorio: 'Acessório', deck: 'Deck', set: 'Set Completo' };

export default function ProductPage() {
  const { id = '' } = useParams();
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);
  const { add } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    setProduct(null);
    setAdded(false);
    api.product(id).then(setProduct).catch((e: Error) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!product) return;
    document.title = `${product.name} | Itacaré TCG`;
    api
      .products({ category: product.category, limit: 5 })
      .then((r) => setRelated(r.items.filter((p) => p.id !== product.id).slice(0, 4)))
      .catch(() => undefined);
  }, [product?.id, product?.category]);

  if (error) return <p className="error">{error}</p>;
  if (!product) return <p className="empty">Carregando...</p>;

  const onAdd = () => {
    add(product);
    setAdded(true);
  };

  return (
    <section className="section product-page-head">
      <Link to={`/produtos?category=${product.category}`} className="round-btn product-back-btn" aria-label="Voltar aos produtos">
        <ArrowLeftIcon />
      </Link>
      <div className="product-detail card">
        <div>
          <Thumb product={product} zoom />
          <WishlistButton product={product} className="under-thumb" />
        </div>
        <div>
          <p className="kicker">{CATEGORY_LABEL[product.category]}{product.setName && ` · ${product.setName}`}</p>
          <h1>{product.name}</h1>
          <p className="type-line">
            {product.category === 'single' && (
              <><EnergyIcon type={product.type} size={26} /> {TYPE_META[product.type]?.label ?? product.type}</>
            )}
            <span className="badge-group">
              {hasCondition(product.category) && (
                <span className="cond-tag lg" title="Condição">{product.condition} · {CONDITION_LABEL[product.condition]}</span>
              )}
              {product.rarity !== 'common' && <span className="rarity-tag lg">{RARITY_LABEL[product.rarity]}</span>}
              {langVariantLabel(product) && <span className="cond-tag lg">{langVariantLabel(product)}</span>}
            </span>
          </p>
          <p>{product.description || 'Sem descrição adicional.'}</p>
          <p className="price big">{brl(product.price)}</p>
          <OffersBadge product={product} />
          <p className="muted">
            {product.stock > 0 ? `${product.stock} em estoque` : 'Sem estoque no momento'} · entrega em Itacaré e região
          </p>
          <p className="muted">
            Vendido por{' '}
            <Link to={`/loja/${product.sellerId}`} className="link">{product.seller}</Link>
          </p>
          <div className="row">
            <button className="btn btn-blue" onClick={onAdd} disabled={product.stock === 0}>
              {added ? 'Adicionado ✓' : 'Adicionar ao carrinho'}
            </button>
            <button
              className="btn btn-gold"
              disabled={product.stock === 0}
              onClick={() => { add(product); navigate('/carrinho'); }}
            >
              Comprar agora
            </button>
          </div>
          <ul className="perks">
            <li><ShieldIcon /> Vendedor verificado</li>
            <li><BoltIcon /> Entrega rápida em Itacaré</li>
            <li><HandshakeIcon /> {product.sellerIsOfficial || product.category !== 'single' ? 'Pagamento protegido via Mercado Pago' : 'Pagamento combinado direto'}</li>
          </ul>
        </div>
      </div>

      {related.length > 0 && (
        <div className="section">
          <h2 className="section-title">Você também pode gostar</h2>
          <div className="grid-4">
            {related.map((p) => <ProductCard key={p.id} product={p} zoom />)}
          </div>
        </div>
      )}
    </section>
  );
}
