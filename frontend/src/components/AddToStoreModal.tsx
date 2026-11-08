import { useState, type FormEvent } from 'react';
import {
  api, ApiError, CONDITION_LABEL, LANGUAGE_LABEL, VARIANT_LABEL, guessSealedCategory,
  type CardType, type CardVariant, type Category, type Condition, type Language, type Product, type Rarity, type ReferenceData,
} from '../lib/api';
import Modal from './Modal';
import ModalHero from './ModalHero';
import { ShopIcon } from './Icons';

const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const LANGUAGES: Language[] = ['pt', 'en', 'jp'];
const VARIANTS: CardVariant[] = ['normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol'];

/**
 * Registra, na loja de quem está logado, uma carta/produto que veio pronto de outro lugar (a
 * ficha de "mesma carta, vários vendedores" ou a busca global) — sem buscar de novo, só
 * preço/estoque/condição/idioma/versão. Mesmo POST /api/products do resto do site.
 */
export default function AddToStoreModal({
  reference,
  onClose,
  onDone,
}: {
  reference: ReferenceData & { catalogRef: string };
  onClose: () => void;
  onDone: (saved: Product) => void;
}) {
  const isCard = reference.refType === 'card';
  const [price, setPrice] = useState(0);
  const [stock, setStock] = useState(1);
  const [condition, setCondition] = useState<Condition>('NM');
  const [cardLanguage, setCardLanguage] = useState<Language | ''>('');
  const [variant, setVariant] = useState<CardVariant>('normal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const category: Category = isCard ? 'single' : guessSealedCategory(reference.name);
      const saved = await api.createProduct({
        name: reference.name,
        description: '',
        setName: reference.setName,
        cardNumber: reference.number ?? '',
        rarity: (reference.rarity as Rarity) ?? 'common',
        imageUrl: reference.imageUrl,
        imageZoomUrl: reference.imageZoomUrl,
        catalogRef: reference.catalogRef,
        game: (reference.game as any) || 'pokemon',
        category,
        type: 'colorless' as CardType,
        condition,
        price,
        stock,
        cardLanguage,
        variant,
      });
      onDone(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível adicionar à sua loja.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal labelledBy="add-to-store-title" onClose={onClose} panelClassName="modal-tone-blue">
      <ModalHero titleId="add-to-store-title" tone="blue" title="Adicionar à minha loja" subtitle={reference.name} icon={<ShopIcon />} />

      <div className="admin-field wide card-finder-box">
        <span className="mini-thumb"><img src={reference.imageUrl} alt="" /></span>
      </div>

      <form className="admin-form" onSubmit={submit}>
        <div className="admin-form-grid">
          <label className="admin-field">Preço (R$)
            <input type="number" required min={0.01} step="0.01" value={price} onChange={(e) => setPrice(Number(e.target.value))} />
          </label>
          <label className="admin-field">Estoque
            <input type="number" required min={1} max={9999} step={1} value={stock} onChange={(e) => setStock(Number(e.target.value))} />
          </label>
          {isCard && (
            <label className="admin-field">Condição
              <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
              </select>
            </label>
          )}
          <label className="admin-field">Idioma
            <select value={cardLanguage} onChange={(e) => setCardLanguage(e.target.value as Language | '')}>
              {(['', ...LANGUAGES] as (Language | '')[]).map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
            </select>
          </label>
          {isCard && (
            <label className="admin-field">Versão
              <select value={variant} onChange={(e) => setVariant(e.target.value as CardVariant)}>
                {VARIANTS.map((v) => <option key={v} value={v}>{VARIANT_LABEL[v]}</option>)}
              </select>
            </label>
          )}
        </div>

        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-blue" disabled={busy}>{busy ? 'Adicionando…' : 'Adicionar à minha loja'}</button>
        </div>
      </form>
    </Modal>
  );
}
