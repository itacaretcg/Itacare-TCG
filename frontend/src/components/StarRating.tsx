import { useState } from 'react';
import { StarIcon } from './Icons';

/** Só mostra a nota (média ou a de uma avaliação específica) — sem interação. */
export function StarDisplay({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span className="star-display" style={{ fontSize: size }} aria-label={`${value.toFixed(1)} de 5 estrelas`}>
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={i < Math.round(value) ? 'on' : ''}><StarIcon filled={i < Math.round(value)} /></span>
      ))}
    </span>
  );
}

/** Seletor de 1 a 5 estrelas (clique pra escolher, hover pra pré-visualizar) — usado no formulário
 * de avaliação do vendedor. */
export function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <span className="star-picker" role="radiogroup" aria-label="Nota de 1 a 5 estrelas">
      {Array.from({ length: 5 }, (_, i) => {
        const star = i + 1;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
            className={star <= shown ? 'on' : ''}
            onMouseEnter={() => setHover(star)}
            onMouseLeave={() => setHover(0)}
            onClick={() => onChange(star)}
          >
            <StarIcon filled={star <= shown} />
          </button>
        );
      })}
    </span>
  );
}
