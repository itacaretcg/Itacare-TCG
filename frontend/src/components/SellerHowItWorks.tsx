import { CardPayIcon, ShopIcon, TagIcon, TruckIcon } from './Icons';

const steps = [
  {
    num: '01',
    icon: <ShopIcon />,
    label: 'Abra sua loja',
    text: 'Cadastro rápido vinculado à sua conta, sem mensalidade para começar.',
  },
  {
    num: '02',
    icon: <TagIcon />,
    label: 'Anuncie ou importe do MYP',
    text: 'Cadastre avulsas, sets ou lacrados — ou puxe seu estoque direto da sua loja no MYP Cards.',
  },
  {
    num: '03',
    icon: <CardPayIcon />,
    label: 'Receba na sua conta',
    text: 'Conecte seu Mercado Pago em 1 clique (dinheiro direto + baixa automática) ou use Pix direto com 0% de taxa.',
  },
  {
    num: '04',
    icon: <TruckIcon />,
    label: 'Envie com segurança',
    text: 'Retirada/entrega em Itacaré ou etiqueta dos Correios pelo Melhor Envio, com reputação real.',
  },
];

export default function SellerHowItWorks() {
  return (
    <section className="section center sell-maison-how">
      <div className="sell-maison-section-head">
        <span className="sell-guest-kicker">Jornada do lojista</span>
        <h2 className="section-title">Como funciona pra vender</h2>
        <p className="muted sell-maison-sub">Do cadastro à primeira venda em poucos minutos, com controle total do seu estoque.</p>
      </div>
      <ol className="sell-maison-steps">
        {steps.map((s, i) => (
          <li key={s.label} className="sell-maison-step" style={{ animationDelay: `${0.06 * (i + 1)}s` }}>
            <span className="sell-step-ghost" aria-hidden="true">{s.num}</span>
            <span className="sell-step-icon">{s.icon}</span>
            <span className="sell-step-num">Passo {s.num}</span>
            <strong>{s.label}</strong>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
