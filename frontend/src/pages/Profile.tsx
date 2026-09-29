import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LogoutIcon, ShieldIcon } from '../components/Icons';

type Feedback = { ok: boolean; msg: string } | null;

// Protegida pelo <RequireAuth> em App.tsx: ao chegar aqui, já há sessão.
export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? '');
  const [info, setInfo] = useState<Feedback>(null);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwInfo, setPwInfo] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  // A sessão carrega de forma assíncrona: preenche o formulário quando o usuário chegar.
  useEffect(() => {
    if (user) {
      setName(user.name);
      setCity(user.city);
    }
  }, [user?.id]);

  if (!user) return null;

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      setUser((await api.updateProfile({ name, city })).user);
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
    setBusy(true);
    try {
      await api.changePassword({ current: pw.current, next: pw.next });
      setPw({ current: '', next: '', confirm: '' });
      setPwInfo({ ok: true, msg: 'Senha alterada.' });
    } catch (err) {
      setPwInfo({ ok: false, msg: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const onLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <section className="section profile">
      <header className="profile-head card">
        <span className="avatar-big">{user.name.trim().charAt(0).toUpperCase()}</span>
        <div>
          <h1>{user.name}</h1>
          <p className="muted">{user.email}</p>
          <span className={`pill ${user.role === 'admin' ? 'ativo' : 'pendente'}`}>{user.role === 'admin' ? 'Administrador' : 'Cliente'}</span>
        </div>
        <div className="profile-actions">
          {user.role === 'admin' && (
            <Link to="/admin" className="btn btn-blue"><ShieldIcon /> Painel admin</Link>
          )}
          <button className="btn btn-ghost" onClick={onLogout}><LogoutIcon /> Sair</button>
        </div>
      </header>

      <div className="grid-2">
        <form className="form card" onSubmit={saveProfile}>
          <h3>Meus dados</h3>
          <label>
            Nome
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            E-mail
            <input value={user.email} disabled />
          </label>
          <label>
            Cidade
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Itacaré" />
          </label>
          {info && <p className={info.ok ? 'success' : 'error'} role="status">{info.msg}</p>}
          <button className="btn btn-blue" disabled={busy}>Salvar</button>
        </form>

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
          {pwInfo && <p className={pwInfo.ok ? 'success' : 'error'} role="status">{pwInfo.msg}</p>}
          <button className="btn btn-blue" disabled={busy}>Alterar senha</button>
        </form>
      </div>
    </section>
  );
}
