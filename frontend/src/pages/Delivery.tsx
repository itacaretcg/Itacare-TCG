import { useEffect, useState } from 'react';
import { api, brl, type DeliveryOption } from '../lib/api';
import HowItWorks from '../components/HowItWorks';
import { MapIcon, TruckIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';

export default function Delivery() {
  const [options, setOptions] = useState<DeliveryOption[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.delivery().then(setOptions).catch((e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <section className="section">
        <PageTitle icon={<TruckIcon />} title="Opções de entrega" subtitle="Receba suas cartas em Itacaré e em toda a costa da Bahia." />
        {error && <p className="error">{error}</p>}
        <div className="grid-2">
          {options.map((d, i) => (
            <article key={d.id} className="card delivery-card">
              <span className="delivery-icon big">{i === 0 ? <TruckIcon /> : <MapIcon />}</span>
              <h3>{d.region}</h3>
              <p className="muted">{d.description}</p>
              <dl>
                <div><dt>Tempo</dt><dd>{d.time}</dd></div>
                <div><dt>Frete</dt><dd>{d.quotedByCep ? 'Calculado pelo CEP no carrinho' : brl(d.fee)}</dd></div>
                {d.freeAbove != null && <div><dt>Frete grátis</dt><dd>acima de {brl(d.freeAbove)}</dd></div>}
              </dl>
            </article>
          ))}
        </div>
      </section>
      <HowItWorks />
    </>
  );
}
