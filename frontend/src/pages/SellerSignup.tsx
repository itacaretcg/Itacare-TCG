import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
  const location = useLocation();
  const [form, setForm] = useState({ city: 'Itacaré', state: '', bio: '', whatsapp: user?.phone ?? '', pixKey: '', pixKeyType: 'random' as PixKeyType });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingSeller, setCheckingSeller] = useState(Boolean(user));

  useEffect(() => {
    if (!user) {
      setCheckingSeller(false);
      return;
    }
    setCheckingSeller(true);
    api.mySeller()
      .then(() => navigate('/vender/painel', { replace: true }))
      .catch(() => setCheckingSeller(false));
  }, [user, navigate]);

  if (checkingSeller) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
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
    <div className="sell-maison-page">
      <div className="lugia-mp-callout is-public" role="region" aria-label="Novidade: Mercado Pago na sua conta">
        <div className="lugia-mp-avatar-wrap" aria-hidden="true">
          <span className="lugia-mp-ring" />
          <img src="/logo.webp" alt="" className="lugia-mp-avatar" decoding="async" />
        </div>
        <div className="lugia-mp-bubble">
          <span className="lugia-mp-pill">✦ Novidade exclusiva</span>
          <strong>Receba suas vendas direto no seu Mercado Pago!</strong>
          <p>
            Conecte sua conta MP em 1 clique no painel: o dinheiro cai <strong>direto na sua conta sem retenção</strong> e a carta sai automaticamente do estoque quando o comprador paga por Pix ou Cartão.
          </p>
        </div>
        {!user && (
          <Link
            to="/entrar?next=/vender"
            state={{ backgroundLocation: location }}
            className="lugia-mp-cta"
          >
            Quero abrir minha loja →
          </Link>
        )}
      </div>

      <section className="sell-page sell-maison-grid">
        <div className="sell-signup-hero sell-maison-hero">
          <span className="sell-maison-kicker">Marketplace de TCG · Bahia &amp; Brasil</span>
          <span className="sell-signup-icon"><ShopIcon /></span>
          <h1>Venda Seus Cards</h1>
          {user ? (
            <p>Abra sua loja com a conta <strong>{user.name}</strong> e comece a anunciar para colecionadores de todo o Brasil.</p>
          ) : (
            <p>Crie sua loja, importe seu estoque do MYP Cards e receba suas vendas direto na sua conta.</p>
          )}
          <div className="sell-maison-perks">
            <div className="sell-perk-item">
              <DecorIcon icon={CardPayIcon} color="#38bdf8" size={20} />
              <strong>MP direto em 1 clique</strong>
              <span>Sem retenção + baixa automática</span>
            </div>
            <div className="sell-perk-item">
              <DecorIcon icon={CheckIcon} color="#34d399" size={20} />
              <strong>0% em cartas avulsas</strong>
              <span>Sem mensalidade pra começar</span>
            </div>
            <div className="sell-perk-item">
              <DecorIcon icon={BoltIcon} color="#fbbf24" size={20} />
              <strong>Entrega local &amp; Correios</strong>
              <span>Retirada em Itacaré ou etiqueta</span>
            </div>
            <div className="sell-perk-item">
              <DecorIcon icon={ShieldIcon} color="#60a5fa" size={20} />
              <strong>Lojas verificadas</strong>
              <span>Reputação em 3 critérios reais</span>
            </div>
          </div>
        </div>
        {user ? (
          <form onSubmit={submit} className="form card sell-maison-form">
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
            <small className="muted">Pra receber o Pix de carta avulsa direto na sua conta — ou conecte seu Mercado Pago em 1 clique logo após abrir a loja.</small>
            <button className="btn btn-gold" disabled={busy}>{busy ? 'Abrindo...' : 'Abrir minha loja'}</button>
            {error && <p className="error">{error}</p>}
          </form>
        ) : (
          <div className="card sell-guest-card">
            <span className="sell-guest-kicker">Comece em 2 minutos</span>
            <h3>Entre para abrir sua loja</h3>
            <p className="muted">
              Acesse sua conta gratuita para cadastrar sua loja, importar suas cartas do MYP e conectar seu Mercado Pago.
            </p>
            <div className="sell-guest-highlights">
              <div>
                <strong>0%</strong>
                <span>Avulsas</span>
              </div>
              <div>
                <strong>1 clique</strong>
                <span>MP direto</span>
              </div>
              <div>
                <strong>R$ 0</strong>
                <span>Mensalidade</span>
              </div>
            </div>
            <div className="sell-guest-actions">
              <Link
                to="/entrar?next=/vender"
                state={{ backgroundLocation: location }}
                className="btn btn-gold btn-lg"
              >
                Entrar na minha conta
              </Link>
              <Link
                to="/cadastro?next=/vender"
                state={{ backgroundLocation: location }}
                className="btn btn-outline btn-lg"
              >
                Criar conta grátis
              </Link>
            </div>
          </div>
        )}
      </section>

      <SellerHowItWorks />

      <section className="section sell-maison-bottom">
        <div className="grid-2 sell-maison-info-grid">
          <div className="card seller-info-card sell-maison-card">
            <span className="sell-guest-kicker">Transparência</span>
            <span className="seller-info-icon"><ScaleIcon /></span>
            <h3>Comissão por volume</h3>
            <p className="muted">Carta avulsa <strong>nunca paga comissão</strong>. Produtos lacrados e decks têm taxa decrescente vitalícia conforme você vende mais.</p>
            <ul className="tier-list">
              {COMMISSION_TIERS.map((t) => (
                <li key={t.range}><span>{t.range}</span><strong>{t.rate}</strong></li>
              ))}
            </ul>
          </div>
          <div className="card seller-info-card sell-maison-card">
            <span className="sell-guest-kicker">Logística &amp; Fluxo</span>
            <span className="seller-info-icon"><TruckIcon /></span>
            <h3>Envio e pagamento</h3>
            <ul className="sell-maison-list">
              <li><DecorIcon icon={CardPayIcon} color="#009ee3" size={20} /> <span><strong>Novo · Mercado Pago próprio:</strong> conecte em 1 clique — dinheiro direto na sua conta sem retenção e baixa automática de estoque.</span></li>
              <li><DecorIcon icon={BoltIcon} color="#ff7a2f" size={20} /> <span><strong>Entrega local em Itacaré:</strong> retirada ou entrega combinada direto com o comprador.</span></li>
              <li><DecorIcon icon={PackageIcon} color="#0b6fd6" size={20} /> <span><strong>Envio Correios:</strong> etiqueta gerada após pagamento confirmado — só levar na agência.</span></li>
              <li><DecorIcon icon={CardPayIcon} color="#22c58b" size={20} /> <span><strong>Pix direto em avulsas:</strong> cai na sua conta com taxa zero e sem intermediação.</span></li>
              <li><DecorIcon icon={HandshakeIcon} color="#7b5cff" size={20} /> <span><strong>Lacrados pela plataforma:</strong> saldo liberado na entrega com saque via Pix quando quiser.</span></li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
