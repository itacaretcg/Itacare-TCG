import { CardPayIcon, PinTruckIcon, SearchIcon, UserCheckIcon } from './Icons';

const steps = [
  { icon: <UserCheckIcon />, label: 'Cadastre-se', text: 'Crie sua conta em menos de um minuto.' },
  { icon: <SearchIcon />, label: 'Encontre itens', text: 'Filtre por tipo, raridade, condição e preço.' },
  { icon: <CardPayIcon />, label: 'Faça a compra', text: 'Feche o pedido e combine o pagamento.' },
  { icon: <PinTruckIcon />, label: 'Receba em Itacaré', text: 'Entrega rápida ou retirada com o vendedor.' },
];

export default function HowItWorks() {
  return (
    <section className="section center">
      <h2 className="section-title">Como funciona</h2>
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
