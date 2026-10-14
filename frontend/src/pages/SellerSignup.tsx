import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import HowItWorks from '../components/HowItWorks';
import { EnergyIcon } from '../components/Icons';

/**
 * Abrir loja exige conta (protegida pelo <RequireAuth> em App.tsx): a loja fica vinculada
 * ao usuário logado e vira o dono do painel de vendedor.
 */
export default function SellerSignup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ city: 'Itacaré', bio: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.registerSeller(form);
      navigate('/vender/painel', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível abrir a loja.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="sell-box sell-page">
        <div>
          <h1>Venda Seus Cards</h1>
          <p>Abra sua loja com a conta <strong>{user.name}</strong> e comece a anunciar para colecionadores de Itacaré e de toda a costa da Bahia.</p>
          <ul className="benefits">
            <li><EnergyIcon type="water" size={24} /> Anúncios aprovados pela nossa equipe</li>
            <li><EnergyIcon type="lightning" size={24} /> Entrega local rápida em Itacaré</li>
            <li><EnergyIcon type="grass" size={24} /> Sem mensalidade para começar</li>
          </ul>
        </div>
        <form onSubmit={submit} className="form">
          <label>
            Cidade
            <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </label>
          <label>
            Sobre a loja
            <textarea rows={3} maxLength={400} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Conte o que você vende e desde quando." />
            <small className="muted">(opcional)</small>
          </label>
          <button className="btn btn-gold" disabled={busy}>{busy ? 'Abrindo...' : 'Abrir minha loja'}</button>
          {error && <p className="error">{error}</p>}
        </form>
      </section>
      <HowItWorks />
    </>
  );
}
