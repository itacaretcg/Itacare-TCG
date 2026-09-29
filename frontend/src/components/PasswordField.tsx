import { useId, useState } from 'react';
import { EyeIcon, EyeOffIcon } from './Icons';

function scorePassword(pw: string) {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(4, score);
}

const LEVELS = ['Muito fraca', 'Fraca', 'Razoável', 'Boa', 'Forte'];

/** Campo de senha com botão de olho (mostrar/ocultar) e, opcionalmente, medidor de força. */
export default function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  hint,
  showStrength = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
  hint?: string;
  showStrength?: boolean;
  error?: string;
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  const score = showStrength ? scorePassword(value) : 0;

  return (
    <label htmlFor={id} className="password-label">
      <span className="field-label">
        {label} {hint && <small className="muted">{hint}</small>}
      </span>
      <div className={`password-field${error ? ' has-error' : ''}`}>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="eye-btn"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={show}
        >
          {show ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {showStrength && value && (
        <div className="pw-meter" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={i < score ? `on s${score}` : ''} />
          ))}
          <small>{LEVELS[score]}</small>
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </label>
  );
}
