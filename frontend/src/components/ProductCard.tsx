import { Link } from 'react-router-dom';
import { brl, CONDITION_LABEL, RARITY_LABEL, type Product } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useWishlist } from '../lib/wishlist';
import ProductArt from './Art';
import ImageZoom from './ImageZoom';
import { HeartIcon, TYPE_META } from './Icons';

export function Thumb({ product, zoom = false }: { product: Product; zoom?: boolean }) {
  const art = product.imageUrl ? (
    zoom ? (
      <ImageZoom src={product.imageUrl} zoomSrc={product.imageZoomUrl || undefined} alt={product.name} className="thumb-image" />
    ) : (
      <img className="thumb-image" src={product.imageUrl} alt={product.name} loading="lazy" />
    )
  ) : (
    <ProductArt category={product.category} type={product.type} />
  );
  return (
    <div className={`thumb thumb-${product.category}`} style={{ ['--tc' as string]: TYPE_META[product.type].color }}>
      {art}
    </div>
  );
}

/** Botão de coração: fica escondido para visitantes (favoritar exige conta). */
export function WishlistButton({ product, className = '' }: { product: Product; className?: string }) {
  const { user } = useAuth();
  const { has, toggle } = useWishlist();
  if (!user) return null;
  const active = has(product.id);
  return (
    <button
      type="button"
      className={`wish-btn ${active ? 'on' : ''} ${className}`}
      aria-pressed={active}
      aria-label={active ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
      onClick={(e) => {
        e.preventDefault();
        toggle(product);
      }}
    >
      <HeartIcon filled={active} />
    </button>
  );
}

const RARITY_CLASS: Record<Product['rarity'], string> = {
  common: '', uncommon: '', rare: 'r-rare', holo: 'r-holo', ultra: 'r-ultra', secret: 'r-secret',
};

export default function ProductCard({ product }: { product: Product }) {
  const lowStock = product.stock > 0 && product.stock <= 2;
  return (
    <article className="card product-card">
      <div className="thumb-wrap">
        <Thumb product={product} />
        <WishlistButton product={product} className="on-thumb" />
        {product.sellerIsOfficial ? (
          <span className="official-badge">Oficial</span>
        ) : (
          product.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[product.rarity]}`}>{RARITY_LABEL[product.rarity]}</span>
        )}
      </div>
      <h3 title={product.name}>{product.name}</h3>
      <p className="meta-line">
        <span className="cond-tag" title={CONDITION_LABEL[product.condition]}>{product.condition}</span>
        <span className="muted">{product.seller}</span>
      </p>
      <p className="price">{brl(product.price)}</p>
      {lowStock && <p className="low-stock">Só {product.stock} em estoque</p>}
      <Link to={`/produtos/${product.id}`} className="btn btn-blue btn-block">Ver Produto</Link>
    </article>
  );
}
