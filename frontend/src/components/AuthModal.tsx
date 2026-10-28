import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { safeNext, useAuth } from '../lib/auth';
import Modal from './Modal';
import PasswordField from './PasswordField';
import { ArrowLeftIcon, CheckIcon, MailIcon, UserIcon } from './Icons';

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface LocationState {
  backgroundLocation?: { pathname: string; search: string; hash: string };
}

/**
 * Um único modal para entrar, criar conta, "esqueci a senha" e redefinir senha.
 * A logo fica centralizada no topo do cartão. Fechar (X, fundo ou Esc) volta para a página
 * de onde o modal foi aberto (quando existe) ou para o início.
 */
export default function AuthModal({ mode }: { mode: AuthMode }) {
  const { user, loading, login, register, setUser } = useAuth();
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const bg = state?.backgroundLocation;
  const next = safeNext(params.get('next'));
  const nextQS = params.get('next') ? `?next=${encodeURIComponent(next)}` : '';

  const close = () => navigate(bg ? `${bg.pathname}${bg.search}` : '/', { replace: true });
  const switchTo = (path: string) => navigate(`${path}${nextQS}`, { replace: true, state: state ?? undefined });

  // 'register' fica de fora: o próprio RegisterView mostra a confirmação de sucesso e só então
  // navega — se não excluíssemos aqui, este redirecionamento automático dispararia antes de ela aparecer.
  if (!loading && user && mode !== 'reset' && mode !== 'register') return <Navigate to={next} replace />;

  return (
    <Modal onClose={close} labelledBy="auth-modal-title">
      <div className="auth-logo">
        <img src="/logo.webp" alt="Itacaré TCG" />
      </div>
      {mode === 'login' && <LoginView next={next} onDone={() => navigate(next, { replace: true })} onSwitch={switchTo} login={login} />}
      {mode === 'register' && <RegisterView onDone={() => navigate(next, { replace: true })} onSwitch={switchTo} register={register} />}
      {mode === 'forgot' && <ForgotView onSwitch={switchTo} />}
      {mode === 'reset' && (
        <ResetView
          token={token}
          onDone={(u) => {
            setUser(u);
            navigate(next === '/' ? '/perfil' : next, { replace: true });
          }}
        />
      )}
    </Modal>
  );
}

function LoginView({
  next: _next,
  onDone,
  onSwitch,
  login,
}: {
  next: string;
  onDone: () => void;
  onSwitch: (path: string) => void;
  login: (email: string, password: string) => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="auth-form" noValidate>
      <h1 id="auth-modal-title">Bem-vindo de volta!</h1>
      <p className="auth-sub">Entre para comprar, vender e acompanhar seus pedidos.</p>
      <label className="field-label" htmlFor="login-email">
        E-mail
        <div className="text-field">
          <MailIcon />
          <input id="login-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      </label>
      <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="current-password" />
      <button type="button" className="link plain forgot-link" onClick={() => onSwitch('/esqueci-senha')}>
        Esqueci minha senha
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-blue btn-block" disabled={busy}>{busy ? 'Entrando...' : 'Entrar'}</button>
      <p className="muted small auth-switch">
        Ainda não tem conta?{' '}
        <button type="button" className="link plain" onClick={() => onSwitch('/cadastro')}>Criar conta</button>
      </p>
    </form>
  );
}

function RegisterView({
  onDone,
  onSwitch,
  register,
}: {
  onDone: () => void;
  onSwitch: (path: string) => void;
  register: (name: string, email: string, password: string) => Promise<void>;
}) {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // Mostra a confirmação por um instante antes de seguir para a página de destino sozinho.
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(onDone, 6000);
    return () => clearTimeout(t);
  }, [done, onDone]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.password.length < 8) return setError('A senha precisa ter ao menos 8 caracteres');
    if (form.password !== form.confirm) return setError('As senhas não conferem');
    setBusy(true);
    setError('');
    try {
      await register(form.name, form.email, form.password);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível criar a conta.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const firstName = form.name.trim().split(/\s+/)[0] || form.name;
    return (
      <div className="auth-form">
        <span className="auth-icon-circle success"><CheckIcon /></span>
        <h1 id="auth-modal-title">Conta criada com sucesso!</h1>
        <p className="auth-sub">
          Bem-vindo(a), {firstName}! Você já está logado(a) — te levando para o início...
        </p>
        <button type="button" className="btn btn-blue btn-block" onClick={onDone}>Continuar agora</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="auth-form" noValidate>
      <h1 id="auth-modal-title">Crie sua conta</h1>
      <p className="auth-sub">Faça parte do marketplace de TCG de Itacaré.</p>
      <label className="field-label" htmlFor="reg-name">
        Nome
        <div className="text-field">
          <UserIcon />
          <input id="reg-name" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
      </label>
      <label className="field-label" htmlFor="reg-email">
        E-mail
        <div className="text-field">
          <MailIcon />
          <input id="reg-email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
      </label>
      <PasswordField label="Senha" hint="(mínimo 8 caracteres)" value={form.password} onChange={(v) => setForm({ ...form, password: v })} autoComplete="new-password" showStrength />
      <PasswordField label="Confirmar senha" value={form.confirm} onChange={(v) => setForm({ ...form, confirm: v })} autoComplete="new-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-blue btn-block" disabled={busy}>{busy ? 'Criando...' : 'Criar conta'}</button>
      <p className="muted small auth-switch">
        Já tem conta?{' '}
        <button type="button" className="link plain" onClick={() => onSwitch('/entrar')}>Entrar</button>
      </p>
    </form>
  );
}

function ForgotView({ onSwitch }: { onSwitch: (path: string) => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (err) {
      // Erros aqui são só de validação/limite — o servidor nunca revela se o e-mail existe.
      setError(err instanceof ApiError ? err.message : 'Não foi possível enviar o link.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="auth-form">
        <span className="auth-icon-circle"><MailIcon /></span>
        <h1 id="auth-modal-title">Confira seu e-mail</h1>
        <p className="auth-sub">
          Se <strong>{email}</strong> tiver uma conta, você vai receber um link para redefinir a senha em alguns instantes.
          O link vale por 30 minutos.
        </p>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => onSwitch('/entrar')}>
          <ArrowLeftIcon /> Voltar para o login
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="auth-form" noValidate>
      <h1 id="auth-modal-title">Esqueceu sua senha?</h1>
      <p className="auth-sub">Informe seu e-mail e enviaremos um link para você criar uma nova senha.</p>
      <label className="field-label" htmlFor="forgot-email">
        E-mail
        <div className="text-field">
          <MailIcon />
          <input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-blue btn-block" disabled={busy}>{busy ? 'Enviando...' : 'Enviar link'}</button>
      <p className="muted small auth-switch">
        <button type="button" className="link plain" onClick={() => onSwitch('/entrar')}><ArrowLeftIcon /> Voltar para o login</button>
      </p>
    </form>
  );
}

function ResetView({ token, onDone }: { token: string; onDone: (user: import('../lib/api').User) => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError('A senha precisa ter ao menos 8 caracteres');
    if (password !== confirm) return setError('As senhas não conferem');
    setBusy(true);
    setError('');
    try {
      const { user } = await api.resetPassword(token, password);
      onDone(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível redefinir a senha.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="auth-form" noValidate>
      <h1 id="auth-modal-title">Crie uma nova senha</h1>
      <p className="auth-sub">Escolha uma senha forte, diferente das que você já usou aqui.</p>
      <PasswordField label="Nova senha" hint="(mínimo 8 caracteres)" value={password} onChange={setPassword} autoComplete="new-password" showStrength />
      <PasswordField label="Confirmar nova senha" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-blue btn-block" disabled={busy}>{busy ? 'Salvando...' : 'Salvar nova senha'}</button>
    </form>
  );
}
