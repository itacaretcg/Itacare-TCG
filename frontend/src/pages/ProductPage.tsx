import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, brl, CONDITION_LABEL, EXTENDED_GAMES, hasCondition, RARITY_LABEL, thumbUrl, TOP_GAMES, type Product, type CardHit } from '../lib/api';
import { OffersBadge, Thumb, WishlistButton, langVariantLabel } from '../components/ProductCard';
import ProductCard from '../components/ProductCard';
import ImageZoom from '../components/ImageZoom';
import DecklistViewer from '../components/DecklistViewer';
import { ArrowLeftIcon, BoltIcon, EnergyIcon, HandshakeIcon, ShieldIcon, TagIcon, TYPE_META } from '../components/Icons';
import { useCart } from '../lib/cart';
import { serializeJsonLd } from '../lib/seo';

const CATEGORY_LABEL = { single: 'Single Card', booster: 'Booster', box: 'TCG Box', acessorio: 'Acessório', deck: 'Deck', set: 'Set Completo' };

export default function ProductPage() {
  const { id = '' } = useParams();
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);
  // Índice da foto em destaque: 0 = capa (imageUrl), 1.. = fotos extras (gallery).
  const [photoIdx, setPhotoIdx] = useState(0);
  const { add } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    setProduct(null);
    setAdded(false);
    setPhotoIdx(0);
    api.product(id).then(setProduct).catch((e: Error) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!product) return;
    const metaParts = [
      product.cardNumber ? `#${product.cardNumber}` : '',
      product.setName ? `(${product.setName})` : '',
      product.condition ? `- ${product.condition}` : '',
    ].filter(Boolean);
    document.title = `${product.name}${metaParts.length ? ` ${metaParts.join(' ')}` : ''} | Itacaré TCG`;

    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical && typeof window !== 'undefined') {
      const ref = product.catalogRef?.trim();
      canonical.href = ref
        ? `${window.location.origin}/produtos/ofertas/${encodeURIComponent(ref)}`
        : `${window.location.origin}/produtos/${product.id}`;
    }

    api
      .products({ category: product.category, limit: 5 })
      .then((r) => setRelated(r.items.filter((p) => p.id !== product.id).slice(0, 4)))
      .catch(() => undefined);

    const brandByGame: Record<string, string> = {
      pokemon: 'Pokémon',
      onepiece: 'One Piece Card Game',
      lorcana: 'Disney Lorcana',
      yugioh: 'Yu-Gi-Oh!',
      magic: 'Magic: The Gathering',
      digimon: 'Digimon Card Game',
      gundam: 'Gundam Card Game',
      dbsfusion: 'Dragon Ball Super Card Game',
      dbsmasters: 'Dragon Ball Super Card Game',
      swunlimited: 'Star Wars: Unlimited',
      swdestiny: 'Star Wars: Destiny',
      fab: 'Flesh and Blood',
      vanguard: 'Cardfight!! Vanguard',
      unionarena: 'Union Arena',
      weissschwarz: 'Weiß Schwarz',
    };
    const brandName = brandByGame[product.game || ''] || (product.category === 'acessorio' ? 'Itacaré TCG' : 'Pokémon');
    const pageUrl = `${window.location.origin}/produtos/${product.id}`;
    const pageImg = product.imageUrl || `${window.location.origin}/artes/og-banner.jpg`;
    const priceValidUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const isNew = product.condition === 'NM' || product.category !== 'single';

    const schemaProduct = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      image: [pageImg, ...(product.gallery ?? [])],
      description: product.description || `Compre ${product.name}${product.setName ? ` (${product.setName})` : ''} por R$ ${product.price.toFixed(2).replace('.', ',')} no Itacaré TCG. Vendedor: ${product.seller}. Envio seguro para todo o Brasil.`,
      category: product.category,
      sku: product.id,
      mpn: product.cardNumber ? `${product.setName ? product.setName + ' ' : ''}${product.cardNumber}`.trim() : product.id,
      brand: {
        '@type': 'Brand',
        name: brandName,
      },
      ...(product.sellerRatingAvg && product.sellerRatingAvg > 0 && product.sellerRatingCount && product.sellerRatingCount > 0
        ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: product.sellerRatingAvg.toFixed(1),
              reviewCount: product.sellerRatingCount,
              bestRating: '5',
              worstRating: '1',
            },
          }
        : {}),
      offers: {
        '@type': 'Offer',
        url: pageUrl,
        priceCurrency: 'BRL',
        price: product.price.toFixed(2),
        priceValidUntil,
        itemCondition: isNew ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
        availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        seller: {
          '@type': 'Organization',
          name: product.seller,
        },
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingRate: {
            '@type': 'MonetaryAmount',
            value: '10.00',
            currency: 'BRL',
          },
          shippingDestination: {
            '@type': 'DefinedRegion',
            addressCountry: 'BR',
          },
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            handlingTime: {
              '@type': 'QuantitativeValue',
              minValue: 0,
              maxValue: 1,
              unitCode: 'DAY',
            },
            transitTime: {
              '@type': 'QuantitativeValue',
              minValue: 1,
              maxValue: 7,
              unitCode: 'DAY',
            },
          },
        },
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          applicableCountry: 'BR',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 7,
          returnMethod: 'https://schema.org/ReturnByMail',
          returnFees: 'https://schema.org/FreeReturn',
        },
      },
    };

    let script = document.querySelector('script[data-schema="product"]');
    if (!script) {
      script = document.createElement('script');
      script.setAttribute('type', 'application/ld+json');
      script.setAttribute('data-schema', 'product');
      document.head.appendChild(script);
    }
    script.textContent = serializeJsonLd(schemaProduct);

    return () => {
      script?.remove();
    };
  }, [product?.id, product?.category]);

  const gameInfo = product
    ? [...TOP_GAMES, ...EXTENDED_GAMES, { id: 'universal', label: 'Universal', icon: '🌐' }].find(
        (g) => g.id === (product.game || 'pokemon')
      )
    : null;

  if (error) return <p className="error">{error}</p>;
  if (!product) return <p className="empty">Carregando...</p>;

  const onAdd = () => {
    add(product);
    setAdded(true);
  };

  // Capa + fotos extras. A capa mantém o imageZoomUrl próprio (arte em alta da carta oficial);
  // foto extra é upload do vendedor, então ela mesma serve de zoom.
  const photos = product.imageUrl ? [product.imageUrl, ...(product.gallery ?? [])] : product.gallery ?? [];
  const activeIdx = Math.min(photoIdx, Math.max(0, photos.length - 1));
  const shown: Product =
    activeIdx === 0 && photos[0] === product.imageUrl
      ? product
      : { ...product, imageUrl: photos[activeIdx], imageZoomUrl: photos[activeIdx] };

  return (
    <section className="section product-page-head">
      <Link to={`/produtos?category=${product.category}`} className="round-btn product-back-btn" aria-label="Voltar aos produtos">
        <ArrowLeftIcon />
      </Link>
      <div className="product-detail card">
        <div className={photos.length > 1 ? 'has-gallery' : undefined}>
          {/* key remonta a <img>: sem isso o fallback de erro (opacity/dataset) de uma foto vazava pra próxima */}
          <Thumb key={activeIdx} product={shown} zoom />
          {photos.length > 1 && (
            <div className="pdp-gallery" role="tablist" aria-label="Fotos do anúncio">
              {photos.map((url, i) => (
                <button
                  key={url + i}
                  type="button"
                  role="tab"
                  aria-selected={i === activeIdx}
                  aria-label={`Foto ${i + 1} de ${photos.length}`}
                  className={i === activeIdx ? 'on' : ''}
                  onClick={() => setPhotoIdx(i)}
                >
                  <img src={thumbUrl(url)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <WishlistButton product={product} className="under-thumb" />
        </div>
        <div>
          <p className="kicker">{CATEGORY_LABEL[product.category]}{product.setName && ` · ${product.setName}`}</p>
          <h1>{product.name}</h1>
          <p className="type-line">
            {product.category === 'single' && (!product.game || product.game === 'pokemon') && (
              <><EnergyIcon type={product.type} size={26} /> {TYPE_META[product.type]?.label ?? product.type}</>
            )}
            <span className="badge-group">
              {gameInfo && (
                <span className="product-card-game-badge lg" title={gameInfo.label}>
                  {'icon' in gameInfo ? `${gameInfo.icon} ` : ''}{gameInfo.label}
                </span>
              )}
              {product.category === 'set' && (
                <span className="rarity-tag rarity-holo lg">Set Completo</span>
              )}
              {hasCondition(product.category) && (
                <span className="cond-tag lg" title="Condição">{product.condition} · {CONDITION_LABEL[product.condition]}</span>
              )}
              {product.category !== 'set' && product.rarity !== 'common' && <span className="rarity-tag lg">{RARITY_LABEL[product.rarity]}</span>}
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
          {product.category === 'deck' && (
            <div className="product-shipping-specs" aria-label="Dimensões e peso para envio">
              <div className="shipping-spec-item">
                <span className="shipping-spec-label">Peso estimado</span>
                <strong>250 g</strong>
              </div>
              <div className="shipping-spec-item">
                <span className="shipping-spec-label">Dimensões (C × L × A)</span>
                <strong>18 × 13 × 5 cm</strong>
              </div>
              <div className="shipping-spec-item">
                <span className="shipping-spec-label">Conteúdo</span>
                <strong>
                  {product.deckItems?.length
                    ? `${product.deckItems.reduce((s, it) => s + it.qty, 0)} cartas`
                    : 'Deck completo'}
                  {product.deckFormat ? ` · ${product.deckFormat}` : ''}
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {product.category === 'deck' && product.deckItems && product.deckItems.length > 0 && (
        <DecklistViewer items={product.deckItems} format={product.deckFormat} />
      )}

      {product.category === 'set' && product.missingCards && (
        <div className="product-missing-cards-banner">
          <div className="missing-cards-header">
            <span>⚠️</span>
            <strong>Observações do Vendedor sobre este Set:</strong>
          </div>
          <p className="missing-cards-body">{product.missingCards}</p>
        </div>
      )}

      {product.category === 'set' && (
        <SetCollectionPreview
          setRef={product.catalogRef}
          setName={product.setName}
          cardNumber={product.cardNumber}
          missingCards={product.missingCards}
        />
      )}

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

function SetCollectionPreview({
  setRef,
  setName,
  cardNumber,
  missingCards,
}: {
  setRef?: string;
  setName?: string;
  cardNumber?: string;
  missingCards?: string;
}) {
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState<CardHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const toggle = () => {
    if (!open && !loaded) {
      setBusy(true);
      const queryRef = setRef || (setName ? `set:${setName}` : '');
      if (queryRef) {
        api
          .cardsBySet(queryRef, 1, 500)
          .then((res) => {
            setCards(res.items);
            setLoaded(true);
          })
          .catch(() => {
            if (setName) {
              return api.cardSearch(setName, 1, 100, 'pokemon').then((res) => {
                setCards(res.items);
                setLoaded(true);
              });
            }
          })
          .finally(() => setBusy(false));
      }
    }
    setOpen((prev) => !prev);
  };

  const isCardMissing = (c: CardHit) => {
    if (!missingCards) return false;
    const lower = missingCards.toLowerCase();
    const rawNum = c.number.split('/')[0]?.replace(/^0+/, '') || '---';
    return lower.includes(rawNum) || lower.includes(c.name.toLowerCase());
  };

  return (
    <div className="set-collection-box card">
      <div className="set-collection-header" onClick={toggle} role="button" tabIndex={0}>
        <div className="set-collection-info">
          <span className="set-collection-icon"><TagIcon /></span>
          <div>
            <h3>Cartas Desta Coleção</h3>
            <p className="muted">
              {cardNumber ? `${cardNumber} · ` : ''}Catálogo oficial do set {setName || ''}
            </p>
          </div>
        </div>
        <button type="button" className="btn btn-outline btn-sm">
          {open ? 'Ocultar cartas ▲' : 'Ver checklist de cartas ▼'}
        </button>
      </div>

      {open && (
        <div className="set-collection-body">
          {busy && <p className="muted" style={{ padding: '20px 0', textAlign: 'center' }}>Carregando cartas do set...</p>}
          {!busy && cards.length === 0 && (
            <p className="muted" style={{ padding: '16px 0', textAlign: 'center' }}>
              Este set inclui as cartas oficiais da edição {setName}.
            </p>
          )}
          {!busy && cards.length > 0 && (
            <ul className="card-picker-grid" style={{ marginTop: 16 }}>
              {cards.map((c) => {
                const missing = isCardMissing(c);
                return (
                  <li key={c.id}>
                    <div className={`card-pick ${missing ? 'card-pick-missing' : ''}`} style={missing ? { opacity: 0.6, borderColor: '#fca5a5' } : undefined}>
                      <span className="card-pick-art">
                        <img
                          src={c.imageUrl}
                          alt={c.name}
                          loading="lazy"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (c.imageLarge && target.src !== c.imageLarge) {
                              target.src = c.imageLarge;
                              return;
                            }
                            if (target.src.includes('_pt.')) {
                              target.src = target.src.replace('_pt.', '_en.');
                            }
                          }}
                        />
                      </span>
                      <span className="card-pick-name">{c.name}</span>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginTop: 2 }}>
                        <span className="card-pick-meta">{c.number}</span>
                        <span
                          className={`pill ${missing ? 'inativo' : 'ativo'}`}
                          style={{ fontSize: '0.68rem', padding: '1px 6px' }}
                        >
                          {missing ? 'Faltando' : 'Inclusa ✓'}
                        </span>
                      </div>
                    </div>
                    {c.imageLarge && <ImageZoom src={c.imageLarge} alt={c.name} className="card-pick-zoom" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
