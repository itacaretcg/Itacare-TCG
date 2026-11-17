import { useState } from 'react';
import { Link } from 'react-router-dom';
import { brl, CONDITION_LABEL, TOP_GAMES, EXTENDED_GAMES, hasCondition, LANGUAGE_LABEL, RARITY_CLASS, RARITY_LABEL, thumbUrl, VARIANT_LABEL, type CardVariant, type Language, type Product } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { useWishlist } from '../lib/wishlist';
import ProductArt from './Art';
import ImageZoom from './ImageZoom';
import { HeartIcon, MinusIcon, PlusIcon, TYPE_META, UsersIcon } from './Icons';

export function Thumb({ product, zoom = false }: { product: Product; zoom?: boolean }) {
  const art = product.imageUrl ? (
    zoom ? (
      <ImageZoom src={thumbUrl(product.imageUrl)} zoomSrc={product.imageZoomUrl || undefined} alt={product.name} className="thumb-image" />
    ) : (
      <img
        className="thumb-image"
        src={thumbUrl(product.imageUrl)}
        alt={product.name}
        loading="lazy"
        onError={(e) => {
          const img = e.currentTarget;
          if (product.imageZoomUrl && img.src !== product.imageZoomUrl && !img.dataset.triedZoom) {
            img.dataset.triedZoom = 'true';
            img.src = product.imageZoomUrl;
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
          img.style.opacity = '0.35';
        }}
      />
    )
  ) : (
    <ProductArt category={product.category} type={product.type} />
  );
  return (
    <div className={`thumb thumb-${product.category}`} style={{ ['--tc' as string]: (TYPE_META[product.type] || TYPE_META.colorless).color }}>
      {art}
    </div>
  );
}

/** Idioma/versão só valem a pena mostrar quando saem do padrão — senão toda carta ganhava um
 * rótulo "Normal" sem informar nada. É o que diferencia duas ofertas da mesma carta além do
 * preço (ex.: a mesma carta em JP + Reverse Holo vs. EN + Normal). */
export function langVariantLabel(product: Product): string {
  const parts: string[] = [];
  if (product.cardLanguage) parts.push(LANGUAGE_LABEL[product.cardLanguage as Language] ?? product.cardLanguage);
  if (product.variant && product.variant !== 'normal') parts.push(VARIANT_LABEL[product.variant as CardVariant] ?? product.variant);
  return parts.join(' · ');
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

/** "Mesma carta/produto, vários vendedores" (igual MyPcards) — só aparece quando o anúncio veio
 * do buscador (tem catalogRef) e tem mais de um vendedor ativo vendendo a mesma coisa. */
export function OffersBadge({ product }: { product: Product }) {
  // Defensivo: se algum endpoint novo esquecer de rodar attachOffers (já aconteceu duas vezes),
  // isso aqui não derruba a página inteira — só não mostra o selo.
  if (!product.offersCount || product.offersCount <= 1 || !product.fromPrice) return null;
  return (
    <Link to={`/produtos/ofertas/${encodeURIComponent(product.catalogRef)}`} className="offers-link">
      <UsersIcon /> {product.offersCount} vendedores · a partir de {brl(product.fromPrice)}
    </Link>
  );
}

/** Comprar direto da listagem, sem precisar abrir a ficha do produto primeiro (igual Liga
 * Pokémon faz) — stepper de quantidade + botão, com um "Adicionado!" rápido de confirmação. */
function AddToCart({ product, compact = false }: { product: Product; compact?: boolean }) {
  const { add } = useCart();
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const outOfStock = product.stock === 0;

  const onAdd = () => {
    add(product, qty);
    setQty(1);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <div className={`add-to-cart${compact ? ' compact' : ''}`}>
      <div className="qty-stepper" role="group" aria-label={`Quantidade de ${product.name}`}>
        <button type="button" onClick={() => setQty((n) => Math.max(1, n - 1))} disabled={outOfStock || qty <= 1} aria-label="Diminuir quantidade">
          <MinusIcon />
        </button>
        <span>{qty}</span>
        <button type="button" onClick={() => setQty((n) => Math.min(product.stock, n + 1))} disabled={outOfStock || qty >= product.stock} aria-label="Aumentar quantidade">
          <PlusIcon />
        </button>
      </div>
      <button type="button" className="btn btn-blue btn-sm" disabled={outOfStock} onClick={onAdd}>
        {outOfStock ? 'Esgotado' : added ? 'Adicionado!' : 'Adicionar'}
      </button>
    </div>
  );
}

export default function ProductCard({ product, zoom = false }: { product: Product; zoom?: boolean }) {
  const lowStock = product.stock > 0 && product.stock <= 2;
  const langVariant = langVariantLabel(product);
  const gameInfo = [...TOP_GAMES, ...EXTENDED_GAMES, { id: 'universal', label: 'Universal', icon: '🌐' }].find(
    (g) => g.id === (product.game || 'pokemon')
  );
  return (
    <article className="card product-card">
      <Link to={`/produtos/${product.id}`} className="product-card-media">
        <div className="thumb-wrap">
          <Thumb product={product} zoom={zoom} />
          <WishlistButton product={product} className="on-thumb" />
          {gameInfo && (
            <span className="product-card-game-badge" title={gameInfo.label}>
              {'icon' in gameInfo ? `${gameInfo.icon} ` : ''}{gameInfo.label}
            </span>
          )}
          {product.category === 'set' ? (
            <span className="rarity-tag rarity-holo" title={product.missingCards || undefined}>
              {product.missingCards ? 'Set c/ Detalhes' : 'Set Completo'}
            </span>
          ) : product.sellerIsOfficial ? (
            <span className="official-badge">Oficial</span>
          ) : (
            product.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[product.rarity]}`}>{RARITY_LABEL[product.rarity]}</span>
          )}
        </div>
        <h3 title={product.name}>{product.name}</h3>
      </Link>
      <p className="meta-line">
        {hasCondition(product.category) && (
          <span className="cond-tag" title={CONDITION_LABEL[product.condition]}>{product.condition}</span>
        )}
        {langVariant && <span className="muted small">{langVariant}</span>}
        <Link to={`/loja/${product.sellerId}`} className="muted seller-link" onClick={(e) => e.stopPropagation()}>{product.seller}</Link>
      </p>
      <p className="price">{brl(product.price)}</p>
      <OffersBadge product={product} />
      {lowStock && <p className="low-stock">Só {product.stock} em estoque</p>}
      <AddToCart product={product} />
    </article>
  );
}

/** Versão em linha do card, pro alternador grid/lista do catálogo — mesma ação de comprar
 * direto, só que num formato mais denso/escaneável (igual "Últimas ofertas locais" na Home). */
export function ProductRow({ product }: { product: Product }) {
  const langVariant = langVariantLabel(product);
  const gameInfo = [...TOP_GAMES, ...EXTENDED_GAMES, { id: 'universal', label: 'Universal', icon: '🌐' }].find(
    (g) => g.id === (product.game || 'pokemon')
  );
  return (
    <article className="card row-card product-row">
      <Link to={`/produtos/${product.id}`} className="row-thumb-link">
        <Thumb product={product} />
      </Link>
      <div className="row-info">
        <Link to={`/produtos/${product.id}`}><strong title={product.name}>{product.category === 'set' && <span className="rarity-tag rarity-holo" style={{ marginRight: 6 }}>{product.missingCards ? 'Set c/ Detalhes' : 'Set Completo'}</span>}{gameInfo && <span className="product-row-game-badge">{'icon' in gameInfo ? `${gameInfo.icon} ` : ''}{gameInfo.label}</span>}{product.name}</strong></Link>
        <span className="muted">
          {hasCondition(product.category) && (
            <span className="cond-tag" title={CONDITION_LABEL[product.condition]}>{product.condition}</span>
          )}
          {langVariant && <> · {langVariant}</>}
          {(hasCondition(product.category) || langVariant) ? ' · ' : ''}<Link to={`/loja/${product.sellerId}`} className="seller-link">{product.seller}</Link>
        </span>
        <span className="price">{brl(product.price)}</span>
        <OffersBadge product={product} />
        {product.stock > 0 && product.stock <= 2 && <span className="low-stock">Só {product.stock} em estoque</span>}
      </div>
      <WishlistButton product={product} />
      <AddToCart product={product} compact />
    </article>
  );
}
