import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, brl, type AccountType, type Address, type Order } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatCep, formatCnpj, formatCpf, isValidCnpj, isValidCpf } from '../lib/cpf';
import OrderList from '../components/OrderList';
import SaveSuccessModal from '../components/SaveSuccessModal';
import { EditIcon, HeartIcon, LogoutIcon, PackageIcon, ShieldIcon, ShopIcon, TrashIcon } from '../components/Icons';

type Feedback = { ok: boolean; msg: string } | null;
type Tab = 'geral' | 'dados' | 'seguranca';

const TABS: { id: Tab; label: string }[] = [
  { id: 'geral', label: 'Visão geral' },
  { id: 'dados', label: 'Dados pessoais' },
  { id: 'seguranca', label: 'Segurança' },
];

const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR',
  'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

const emptyAddress: Address = { street: '', number: '', complement: '', neighborhood: '', state: '', zip: '' };

const emptyForm = {
  name: '', nickname: '', city: '', phone: '', birthDate: '', bio: '',
  accountType: 'fisica' as AccountType, cpf: '', cnpj: '', companyName: '',
};

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('aba');
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? (tabParam as Tab) : 'geral';
  const setTab = (next: Tab) => setSearchParams(next === 'geral' ? {} : { aba: next }, { replace: true });

  const [form, setForm] = useState(emptyForm);
  const [address, setAddress] = useState<Address>(emptyAddress);
  const [info, setInfo] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwInfo, setPwInfo] = useState<Feedback>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  const [orders, setOrders] = useState<Order[] | null>(null);
  const [wishlistCount, setWishlistCount] = useState<number | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  // A sessão carrega de forma assíncrona: preenche o formulário quando o usuário chegar.
  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name,
      nickname: user.nickname,
      city: user.city,
      phone: user.phone,
      birthDate: user.birthDate ? user.birthDate.slice(0, 10) : '',
      bio: user.bio,
      accountType: user.accountType,
      cpf: formatCpf(user.cpf),
      cnpj: formatCnpj(user.cnpj),
      companyName: user.companyName,
    });
    setAddress(user.address ?? emptyAddress);
  }, [user?.id]);

  useEffect(() => {
    api.myOrders().then(setOrders).catch(() => setOrders([]));
    api.wishlist().then((w) => setWishlistCount(w.length)).catch(() => setWishlistCount(0));
  }, []);

  if (!user) return null;

  const buildPayload = () => ({
    name: form.name,
    nickname: form.nickname,
    city: form.city,
    phone: form.phone,
    birthDate: form.birthDate,
    bio: form.bio,
    accountType: form.accountType,
    cpf: form.cpf,
    cnpj: form.accountType === 'juridica' ? form.cnpj : '',
    companyName: form.accountType === 'juridica' ? form.companyName : '',
    address,
  });

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (form.cpf && !isValidCpf(form.cpf)) return setInfo({ ok: false, msg: 'CPF inválido. Confira os números digitados.' });
    if (form.accountType === 'juridica' && !isValidCnpj(form.cnpj)) {
      return setInfo({ ok: false, msg: 'CNPJ inválido. Confira os números digitados.' });
    }
    setBusy(true);
    try {
      setUser((await api.updateProfile(buildPayload())).user);
      setInfo({ ok: true, msg: 'Dados atualizados.' });
    } catch (err) {
      setInfo({ ok: false, msg: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return setPwInfo({ ok: false, msg: 'As senhas não conferem' });
    setPwBusy(true);
    try {
      await api.changePassword({ current: pw.current, next: pw.next });
      setPw({ current: '', next: '', confirm: '' });
      setPwInfo({ ok: true, msg: 'Senha alterada.' });
    } catch (err) {
      setPwInfo({ ok: false, msg: (err as Error).message });
    } finally {
      setPwBusy(false);
    }
  };

  const onAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError('');
    setAvatarBusy(true);
    try {
      const { url } = await api.uploadAvatar(file);
      setUser((await api.updateAvatar(url)).user);
    } catch (err) {
      setAvatarError(err instanceof ApiError ? err.message : 'Não foi possível trocar a foto.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const onLogout = async () => {
    await logout();
    navigate('/');
  };

  const onDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    setDeleteBusy(true);
    try {
      await api.deleteAccount(deletePw);
      await logout();
      navigate('/');
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Não foi possível excluir a conta.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const totalSpent = (orders ?? []).reduce((n, o) => n + o.total, 0);

  return (
    <section className="section profile">
      <header className="profile-head card">
        <div className="avatar-wrap">
          <span className="avatar-big">
            {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.name.trim().charAt(0).toUpperCase()}
          </span>
          <label className="avatar-edit-btn" aria-label="Trocar foto do perfil">
            <EditIcon />
            <input type="file" accept="image/*" onChange={onAvatarChange} disabled={avatarBusy} />
          </label>
        </div>
        <div>
          <h1>{user.nickname || user.name}</h1>
          <p className="muted">{user.email}</p>
          <span className={`pill ${user.role === 'admin' ? 'ativo' : 'pendente'}`}>{user.role === 'admin' ? 'Administrador' : 'Cliente'}</span>
          {avatarBusy && <p className="muted small">Enviando foto...</p>}
          {avatarError && <p className="error small" role="alert">{avatarError}</p>}
        </div>
        <div className="profile-actions">
          <Link to="/favoritos" className="btn btn-ghost"><HeartIcon /> Favoritos</Link>
          <Link to="/vender/painel" className="btn btn-ghost"><ShopIcon /> Minha loja</Link>
          {user.role === 'admin' && (
            <Link to="/admin" className="btn btn-blue"><ShieldIcon /> Painel admin</Link>
          )}
          <button className="btn btn-ghost" onClick={onLogout}><LogoutIcon /> Sair</button>
        </div>
      </header>

      <nav className="tabs profile-tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'geral' && (
        <div className="tab-panel">
          <div className="stats">
            <div className="stat"><span className="stat-head">Pedidos feitos</span><strong>{orders?.length ?? '—'}</strong></div>
            <div className="stat"><span className="stat-head">Total gasto</span><strong>{orders ? brl(totalSpent) : '—'}</strong></div>
            <div className="stat"><span className="stat-head">Favoritos</span><strong>{wishlistCount ?? '—'}</strong></div>
            <div className="stat"><span className="stat-head">Cliente desde</span><strong>{new Date(user.createdAt).getFullYear()}</strong></div>
          </div>
          <div className="panel panel-highlight">
            <div className="panel-head">
              <h3><PackageIcon /> Pedidos recentes</h3>
            </div>
            {orders === null ? <p className="empty">Carregando...</p> : <OrderList orders={orders.slice(0, 3)} />}
            {orders && orders.length > 3 && (
              <p className="panel-foot-link"><Link to="/pedidos" className="link plain">ver todos os pedidos →</Link></p>
            )}
          </div>
        </div>
      )}

      {tab === 'dados' && (
        <form className="tab-panel" onSubmit={saveProfile}>
          <div className="card form">
            <h3>Dados pessoais</h3>
            <div className="form-grid">
              <label>
                Nome completo
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label>
                Apelido
                <input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
                <small className="muted">(como prefere ser chamado)</small>
              </label>
              <label>
                E-mail
                <input value={user.email} disabled />
              </label>
              <label>
                Telefone
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(73) 90000-0000" />
              </label>
              <label>
                Data de nascimento
                <input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
              </label>
            </div>
            <label>
              Sobre você
              <textarea rows={2} maxLength={300} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
              <small className="muted">(opcional)</small>
            </label>

            <h3>Documento</h3>
            <div className="account-type-toggle" role="radiogroup" aria-label="Tipo de conta">
              <button type="button" role="radio" aria-checked={form.accountType === 'fisica'} className={`tab${form.accountType === 'fisica' ? ' on' : ''}`} onClick={() => setForm({ ...form, accountType: 'fisica' })}>
                Pessoa física
              </button>
              <button type="button" role="radio" aria-checked={form.accountType === 'juridica'} className={`tab${form.accountType === 'juridica' ? ' on' : ''}`} onClick={() => setForm({ ...form, accountType: 'juridica' })}>
                Pessoa jurídica
              </button>
            </div>
            {form.accountType === 'fisica' ? (
              <label>
                CPF
                <input value={form.cpf} onChange={(e) => setForm({ ...form, cpf: formatCpf(e.target.value) })} placeholder="000.000.000-00" inputMode="numeric" maxLength={14} />
              </label>
            ) : (
              <div className="form-grid">
                <label>
                  CNPJ
                  <input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: formatCnpj(e.target.value) })} placeholder="00.000.000/0000-00" inputMode="numeric" maxLength={18} />
                </label>
                <label>
                  Razão social
                  <input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
                </label>
              </div>
            )}
            <p className="muted small">Necessário para pagamentos com cartão.</p>
          </div>

          <div className="card form">
            <h3>Endereço</h3>
            <div className="address-grid">
              <label className="span-2">
                CEP
                <input value={address.zip} onChange={(e) => setAddress({ ...address, zip: formatCep(e.target.value) })} placeholder="00000-000" inputMode="numeric" maxLength={9} />
              </label>
              <label className="span-4">
                Rua
                <input value={address.street} onChange={(e) => setAddress({ ...address, street: e.target.value })} />
              </label>
              <label className="span-2">
                Número
                <input value={address.number} onChange={(e) => setAddress({ ...address, number: e.target.value })} />
              </label>
              <label className="span-2">
                Complemento
                <input value={address.complement} onChange={(e) => setAddress({ ...address, complement: e.target.value })} />
                <small className="muted">(opcional)</small>
              </label>
              <label className="span-2">
                Bairro
                <input value={address.neighborhood} onChange={(e) => setAddress({ ...address, neighborhood: e.target.value })} />
              </label>
              <label className="span-3">
                Cidade
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Itacaré" />
              </label>
              <label className="span-3">
                Estado
                <select value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value })}>
                  <option value="">Selecione</option>
                  {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </label>
            </div>
          </div>

          {info && !info.ok && <p className="error" role="status">{info.msg}</p>}
          <button className="btn btn-blue" disabled={busy}>{busy ? 'Salvando...' : 'Salvar alterações'}</button>
        </form>
      )}

      <SaveSuccessModal
        open={Boolean(info?.ok)}
        onClose={() => setInfo(null)}
        kicker="PERFIL ATUALIZADO"
        title="Dados atualizados!"
        subtitle="Suas informações pessoais e endereço de entrega já foram salvos."
      />
      <SaveSuccessModal
        open={Boolean(pwInfo?.ok)}
        onClose={() => setPwInfo(null)}
        kicker="SEGURANÇA"
        title="Senha alterada!"
        subtitle="Sua nova senha já está ativa para os próximos acessos."
      />

      {tab === 'seguranca' && (
        <div className="grid-2">
          <form className="form card" onSubmit={savePassword}>
            <h3>Alterar senha</h3>
            <label>
              Senha atual
              <input type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            </label>
            <label>
              Nova senha
              <input type="password" autoComplete="new-password" required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            </label>
            <label>
              Confirmar nova senha
              <input type="password" autoComplete="new-password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </label>
            {pwInfo && !pwInfo.ok && <p className="error" role="status">{pwInfo.msg}</p>}
            <button className="btn btn-blue" disabled={pwBusy}>{pwBusy ? 'Salvando...' : 'Alterar senha'}</button>
          </form>

          <div className="card danger-zone">
            <h3>Excluir minha conta</h3>
            <p className="muted">Isso apaga seu login e seus dados pessoais permanentemente. Pedidos já feitos continuam registrados na loja, mas você perde o acesso a eles.</p>
            {!deleteConfirm ? (
              <button type="button" className="btn btn-ghost btn-danger" onClick={() => setDeleteConfirm(true)}>
                <TrashIcon /> Quero excluir minha conta
              </button>
            ) : (
              <form className="form" onSubmit={onDeleteAccount}>
                <label>
                  Confirme sua senha para excluir
                  <input type="password" required autoFocus value={deletePw} onChange={(e) => setDeletePw(e.target.value)} />
                </label>
                {deleteError && <p className="error" role="alert">{deleteError}</p>}
                <div className="confirm-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => { setDeleteConfirm(false); setDeletePw(''); setDeleteError(''); }}>
                    Cancelar
                  </button>
                  <button className="btn btn-danger" disabled={deleteBusy}>{deleteBusy ? 'Excluindo...' : 'Excluir definitivamente'}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

    </section>
  );
}
