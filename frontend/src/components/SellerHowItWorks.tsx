import { CardPayIcon, ShopIcon, TagIcon, TruckIcon } from './Icons';

const steps = [
  { icon: <ShopIcon />, label: 'Abra sua loja', text: 'Cadastro rápido, vinculado à sua própria conta.' },
  { icon: <TagIcon />, label: 'Anuncie seus produtos', text: 'Carta avulsa, booster, box, deck ou acessório — aprovado pela nossa equipe antes de ir ao ar.' },
  { icon: <CardPayIcon />, label: 'Receba pedidos', text: 'Carta avulsa: Pix direto, cai na sua conta. Produto lacrado: Mercado Pago, com comissão por volume.' },
  { icon: <TruckIcon />, label: 'Envie e receba', text: 'Entrega local ou Correios — o saldo é liberado quando o comprador confirma que recebeu.' },
];

export default function SellerHowItWorks() {
  return (
    <section className="section center">
      <h2 className="section-title">Como funciona pra vender</h2>
      <ol className="how">
        {steps.map((s, i) => (
          <li key={s.label} className={`how-step hs-${i + 1}`}>
            <span className="how-num">{i + 1}</span>
            <span className="how-icon">{s.icon}</span>
            <strong>{s.label}</strong>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
