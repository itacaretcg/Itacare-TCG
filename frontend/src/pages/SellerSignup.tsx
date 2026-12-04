import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, type PixKeyType } from '../lib/api';
import { useAuth } from '../lib/auth';
import SellerHowItWorks from '../components/SellerHowItWorks';
import { BoltIcon, CardPayIcon, CheckIcon, DecorIcon, HandshakeIcon, PackageIcon, ScaleIcon, ShieldIcon, ShopIcon, TruckIcon } from '../components/Icons';

const COMMISSION_TIERS = [
  { range: '0–9 unidades vendidas', rate: '10%' },
  { range: '10–24 unidades', rate: '9%' },
  { range: '25–49 unidades', rate: '8%' },
  { range: '50–99 unidades', rate: '7%' },
  { range: '100–199 unidades', rate: '6%' },
  { range: '200+ unidades', rate: '5%' },
];

const PIX_KEY_TYPE_LABEL: Record<PixKeyType, string> = {
  cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', phone: 'Telefone', random: 'Chave aleatória',
};

const PIX_KEY_PLACEHOLDER: Record<PixKeyType, string> = {
  cpf: '000.000.000-00',
  cnpj: '00.000.000/0000-00',
  email: 'seuemail@exemplo.com',
  phone: '(73) 99999-8888 (com DDD)',
  random: 'Chave aleatória (UUID)',
};

/**
 * Abrir loja exige conta (protegida pelo <RequireAuth> em App.tsx): a loja fica vinculada
 * ao usuário logado e vira o dono do painel de vendedor.
 *
 * Quem já tem loja não vê esse formulário de novo: o botão "Vender" do menu sempre aponta
 * pra cá (ele não sabe se o usuário já é vendedor), então essa página checa sozinha e manda
 * quem já tem loja direto pro painel — sem isso, clicar em "Vender" de novo caía num
 * "abra sua loja" sem sentido pra quem já vende.
 */
export default function SellerSignup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ city: 'Itacaré', state: '', bio: '', whatsapp: user?.phone ?? '', pixKey: '', pixKeyType: 'random' as PixKeyType });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingSeller, setCheckingSeller] = useState(true);

  useEffect(() => {
    if (!user) return;
    api.mySeller()
      .then(() => navigate('/vender/painel', { replace: true }))
      .catch(() => setCheckingSeller(false));
  }, [user, navigate]);

  if (!user || checkingSeller) return null;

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
      <section className="sell-page">
        <div className="sell-signup-hero">
          <span className="sell-signup-icon"><ShopIcon /></span>
          <h1>Venda Seus Cards</h1>
          <p>Abra sua loja com a conta <strong>{user.name}</strong> e comece a anunciar para colecionadores de Itacaré e de toda a costa da Bahia.</p>
          <ul className="benefits">
            <li><DecorIcon icon={ShieldIcon} color="#1e88d5" size={24} /> Anúncios aprovados pela nossa equipe</li>
            <li><DecorIcon icon={BoltIcon} color="#ff7a2f" size={24} /> Entrega local rápida em Itacaré</li>
            <li><DecorIcon icon={CheckIcon} color="#22c58b" size={24} /> Sem mensalidade para começar</li>
          </ul>
        </div>
        <form onSubmit={submit} className="form card">
          <label>
            Cidade
            <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </label>
          <label>
            Estado (UF)
            <input required maxLength={2} style={{ textTransform: 'uppercase' }} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })} placeholder="BA" />
          </label>
          <label>
            Sobre a loja
            <textarea rows={3} maxLength={400} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Conte o que você vende e desde quando." />
            <small className="muted">(opcional)</small>
          </label>
          <label>
            WhatsApp de atendimento
            <input type="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="(73) 99999-8888" />
            <small className="muted">Liberado ao comprador após o pagamento para combinar entrega e pedir fotos reais dos cards.</small>
          </label>
          <div className="form-grid">
            <label>
              Tipo de chave Pix
              <select value={form.pixKeyType} onChange={(e) => setForm({ ...form, pixKeyType: e.target.value as PixKeyType })}>
                {(Object.keys(PIX_KEY_TYPE_LABEL) as PixKeyType[]).map((t) => <option key={t} value={t}>{PIX_KEY_TYPE_LABEL[t]}</option>)}
              </select>
            </label>
            <label>
              Chave Pix
              <input value={form.pixKey} onChange={(e) => setForm({ ...form, pixKey: e.target.value })} placeholder={PIX_KEY_PLACEHOLDER[form.pixKeyType]} />
            </label>
          </div>
          <small className="muted">Pra receber o Pix de carta avulsa direto na sua conta — se preferir, configure depois no seu painel.</small>
          <button className="btn btn-gold" disabled={busy}>{busy ? 'Abrindo...' : 'Abrir minha loja'}</button>
          {error && <p className="error">{error}</p>}
        </form>
      </section>

      <SellerHowItWorks />

      <section className="section">
        <div className="grid-2">
          <div className="card seller-info-card">
            <span className="seller-info-icon"><ScaleIcon /></span>
            <h3>Comissão por volume</h3>
            <p className="muted">Carta avulsa <strong>nunca paga comissão</strong> — é o nosso diferencial frente a outras plataformas. Produto lacrado e deck pagam uma taxa que cai conforme você vende mais (contagem vitalícia, nunca zera).</p>
            <ul className="tier-list">
              {COMMISSION_TIERS.map((t) => (
                <li key={t.range}><span>{t.range}</span><strong>{t.rate}</strong></li>
              ))}
            </ul>
          </div>
          <div className="card seller-info-card">
            <span className="seller-info-icon"><TruckIcon /></span>
            <h3>Envio e pagamento</h3>
            <ul className="benefits">
              <li><DecorIcon icon={BoltIcon} color="#ff7a2f" size={22} /> Entrega local em Itacaré: combinada direto com o comprador.</li>
              <li><DecorIcon icon={PackageIcon} color="#0b6fd6" size={22} /> Região &amp; costa da Bahia: a etiqueta dos Correios é gerada depois do pagamento confirmado — você só precisa levar na agência.</li>
              <li><DecorIcon icon={CardPayIcon} color="#22c58b" size={22} /> Carta avulsa: o Pix cai direto na sua própria conta, a plataforma não participa.</li>
              <li><DecorIcon icon={HandshakeIcon} color="#7b5cff" size={22} /> Produto lacrado: saldo liberado quando o pedido é confirmado como entregue — você solicita o saque via Pix quando quiser.</li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
