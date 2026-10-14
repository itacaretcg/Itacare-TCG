import { Link } from 'react-router-dom';
import { brl, type Product } from '../lib/api';
import ProductArt from './Art';
import { MinusIcon, PlusIcon, TrashIcon } from './Icons';

/** Linha de item do carrinho — usada na página /carrinho e na sidebar (CartDrawer). */
export default function CartRow({
  product,
  qty,
  onQtyChange,
  onRemove,
}: {
  product: Product;
  qty: number;
  onQtyChange: (qty: number) => void;
  onRemove: () => void;
}) {
  return (
    <article className="card row-card cart-row">
      <Link to={`/produtos/${product.id}`} className="thumb" aria-label={product.name}>
        <ProductArt category={product.category} type={product.type} />
      </Link>
      <div className="row-info">
        <Link to={`/produtos/${product.id}`}><strong>{product.name}</strong></Link>
        <span className="muted">Vendido por {product.seller}</span>
        <span className="muted">{brl(product.price)} cada</span>
      </div>
      <div className="row-end">
        <div className="stepper" role="group" aria-label={`Quantidade de ${product.name}`}>
          <button type="button" onClick={() => onQtyChange(qty - 1)} disabled={qty <= 1} aria-label="Diminuir"><MinusIcon /></button>
          <span aria-live="polite">{qty}</span>
          <button type="button" onClick={() => onQtyChange(qty + 1)} disabled={qty >= product.stock} aria-label="Aumentar"><PlusIcon /></button>
        </div>
        <span className="price line-total">{brl(product.price * qty)}</span>
        <button type="button" className="icon-btn" onClick={onRemove} aria-label={`Remover ${product.name}`}><TrashIcon /></button>
      </div>
    </article>
  );
}
