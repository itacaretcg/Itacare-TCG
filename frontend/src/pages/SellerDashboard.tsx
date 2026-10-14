import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  api,
  ApiError,
  brl,
  CONDITION_LABEL,
  RARITY_LABEL,
  type CardType,
  type Category,
  type Condition,
  type PixKeyType,
  type Product,
  type Rarity,
  type Seller,
} from '../lib/api';
import ProductArt from '../components/Art';
import { EditIcon, PackagePlusIcon, ShopIcon, TrashIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

const CATEGORIES: Category[] = ['single', 'deck', 'booster', 'box', 'acessorio'];
const TYPES: CardType[] = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'colorless'];
const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'holo', 'ultra', 'secret'];
const PIX_KEY_TYPE_LABEL: Record<PixKeyType, string> = {
  cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', phone: 'Telefone', random: 'Chave aleatória',
};

/** Logo da loja — mesmo fluxo de upload do avatar do usuário (Profile.tsx), só que grava em
 * Seller.logoUrl em vez de User.avatarUrl. Sem logo, a vitrine mostra o ícone padrão de loja. */
function SellerLogoPanel({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const { url } = await api.uploadSellerLogo(file);
      onSaved(await api.updateSellerLogo(url));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível trocar a logo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head"><h3>Logo da loja</h3></div>
      <p className="muted small">Aparece na sua vitrine pública e nos seus anúncios no catálogo.</p>
      <div className="avatar-wrap">
        <span className="avatar-big">
          {seller.logoUrl ? <img src={seller.logoUrl} alt="" /> : <ShopIcon />}
        </span>
        <label className="avatar-edit-btn" aria-label="Trocar logo da loja">
          <EditIcon />
          <input type="file" accept="image/*" onChange={onLogoChange} disabled={busy} />
        </label>
      </div>
      {busy && <p className="muted small">Enviando logo...</p>}
      {error && <p className="error small" role="alert">{error}</p>}
    </div>
  );
}

/** Painel separado do resto do dashboard: é o que o checkout usa pra gerar o QR Pix do vendedor. */
function PixSettingsPanel({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [pixKey, setPixKey] = useState(seller.pixKey);
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>(seller.pixKeyType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateMySeller({ pixKey: pixKey.trim(), pixKeyType });
      onSaved(updated);
      setNotice('Chave Pix salva.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar a chave Pix.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head"><h3>Recebimento via Pix</h3></div>
      <p className="muted small">
        Usamos essa chave só pra gerar o QR Code de cobrança no pagamento — o dinheiro cai direto na sua conta, a plataforma não participa.
      </p>
      <form onSubmit={submit} className="form seller-form">
        <div className="form-grid">
          <label>
            Tipo de chave
            <select value={pixKeyType} onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}>
              {(Object.keys(PIX_KEY_TYPE_LABEL) as PixKeyType[]).map((t) => <option key={t} value={t}>{PIX_KEY_TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          <label>
            Chave Pix
            <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} placeholder="CPF, e-mail, telefone ou chave aleatória" />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        {notice && <p className="success">{notice}</p>}
        <button className="btn btn-blue" disabled={busy}>{busy ? 'Salvando...' : 'Salvar chave Pix'}</button>
      </form>
    </div>
  );
}

const emptyForm = {
  name: '', description: '', price: '', category: 'single' as Category, type: 'colorless' as CardType,
  condition: 'NM' as Condition, rarity: 'common' as Rarity, setName: '', stock: '1',
};

function ProductRow({ product, onEdit, onDelete }: { product: Product; onEdit: () => void; onDelete: () => void }) {
  return (
    <tr>
      <td>
        <span className="mini-thumb"><ProductArt category={product.category} type={product.type} /></span>
        {product.name}
      </td>
      <td>{brl(product.price)}</td>
      <td>{product.stock}</td>
      <td>{product.soldCount}</td>
      <td><span className={`pill ${product.status}`}>{product.status}</span></td>
      <td className="row-actions">
        <button className="icon-btn" onClick={onEdit} aria-label={`Editar ${product.name}`}><EditIcon /></button>
        <button className="icon-btn" onClick={onDelete} aria-label={`Desativar ${product.name}`}><TrashIcon /></button>
      </td>
    </tr>
  );
}

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function SellerDashboard() {
  const [seller, setSeller] = useState<Seller | null | 'none'>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => {
    api.mySeller().then(setSeller).catch(() => setSeller('none'));
    api.myProducts().then(setProducts).catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, []);

  if (seller === 'none') {
    return (
      <section className="section center empty-state">
        <span className="empty-icon"><ShopIcon /></span>
        <h1>Você ainda não tem uma loja</h1>
        <p className="muted">Abra sua loja para começar a anunciar cartas, boosters e boxes.</p>
        <Link to="/vender" className="btn btn-gold">Abrir minha loja</Link>
      </section>
    );
  }
  if (seller === null) return <p className="empty">Carregando...</p>;

  const startEdit = (p: Product) => {
    setEditingId(p.id);
    setForm({
      name: p.name, description: p.description, price: String(p.price), category: p.category, type: p.type,
      condition: p.condition, rarity: p.rarity, setName: p.setName, stock: String(p.stock),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const payload = {
      name: form.name,
      description: form.description,
      price: Number(form.price),
      category: form.category,
      type: form.type,
      condition: form.condition,
      rarity: form.rarity,
      setName: form.setName,
      stock: Number(form.stock),
    };
    try {
      if (editingId) {
        await api.updateProduct(editingId, payload);
        setNotice('Anúncio atualizado.');
      } else {
        await api.createProduct(payload);
        setNotice('Anúncio enviado para aprovação.');
      }
      cancelEdit();
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar o anúncio.');
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (id: string) => {
    await api.deleteProduct(id).catch(() => undefined);
    load();
  };

  const active = products.filter((p) => p.status === 'ativo').length;
  const pending = products.filter((p) => p.status === 'pendente').length;
  const sold = products.reduce((n, p) => n + p.soldCount, 0);

  return (
    <section className="section">
      <PageTitle icon={<ShopIcon />} title="Painel de Vendedor" subtitle={`Loja: ${seller.name} · ${seller.city}`} />

      <div className="stats seller-stats">
        <div className="stat"><span className="stat-head">Produtos ativos</span><strong>{active}</strong></div>
        <div className="stat"><span className="stat-head">Aguardando aprovação</span><strong>{pending}</strong></div>
        <div className="stat"><span className="stat-head">Unidades vendidas</span><strong>{sold}</strong></div>
      </div>

      <SellerLogoPanel seller={seller} onSaved={setSeller} />

      <PixSettingsPanel seller={seller} onSaved={setSeller} />

      <div className="panel">
        <div className="panel-head">
          <h3>{editingId ? 'Editar anúncio' : 'Novo anúncio'}</h3>
          {editingId && <button className="link plain" onClick={cancelEdit}>cancelar edição</button>}
        </div>
        <form onSubmit={submit} className="form seller-form">
          <div className="form-grid">
            <label>
              Nome
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>
              Preço (R$)
              <input required type="number" min="0.01" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </label>
            <label>
              Categoria
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label>
              Tipo
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CardType })}>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label>
              Condição
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as Condition })}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{c} · {CONDITION_LABEL[c]}</option>)}
              </select>
            </label>
            <label>
              Raridade
              <select value={form.rarity} onChange={(e) => setForm({ ...form, rarity: e.target.value as Rarity })}>
                {RARITIES.map((r) => <option key={r} value={r}>{RARITY_LABEL[r]}</option>)}
              </select>
            </label>
            <label>
              Coleção/Set
              <input value={form.setName} onChange={(e) => setForm({ ...form, setName: e.target.value })} />
              <small className="muted">(opcional)</small>
            </label>
            <label>
              Estoque
              <input required type="number" min="1" step="1" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
            </label>
          </div>
          <label>
            Descrição
            <textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          {error && <p className="error">{error}</p>}
          {notice && <p className="success">{notice}</p>}
          <button className="btn btn-blue" disabled={busy}>
            <PackagePlusIcon /> {busy ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Publicar anúncio'}
          </button>
        </form>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>Meus anúncios</h3></div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Produto</th><th>Preço</th><th>Estoque</th><th>Vendidos</th><th>Status</th><th>Ação</th></tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <ProductRow key={p.id} product={p} onEdit={() => startEdit(p)} onDelete={() => deactivate(p.id)} />
              ))}
              {products.length === 0 && <tr><td colSpan={6} className="empty">Nenhum anúncio ainda.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
