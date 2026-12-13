import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Modal from './Modal';
import { CheckIcon } from './Icons';

export interface SaveSuccessModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  detail?: ReactNode;
  kicker?: string;
  durationSeconds?: number;
}

/**
 * Modal padronizado de confirmação de salvamento no DNA visual do Itacaré TCG
 * (oceano profundo + brilho solar dourado), 100% centralizado, com barra regressiva
 * e fechamento automático em 5 segundos.
 */
export default function SaveSuccessModal({
  open,
  onClose,
  title,
  subtitle,
  detail,
  kicker = 'SALVO COM SUCESSO',
  durationSeconds = 5,
}: SaveSuccessModalProps) {
  const titleId = useId();
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setSecondsLeft(durationSeconds);
    const tick = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    const closeTimer = window.setTimeout(() => {
      onCloseRef.current();
    }, durationSeconds * 1000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(closeTimer);
    };
  }, [open, durationSeconds]);

  if (!open) return null;

  return (
    <Modal
      onClose={onClose}
      labelledBy={titleId}
      panelClassName="confirm-delivery-modal-panel ssm-modal-panel"
    >
      <div className="cdm-wrap">
        <div className="ssm-hero">
          <div className="ssm-hero-glow" aria-hidden="true" />
          <div className="cdm-hero-icon-wrap">
            <span className="ssm-hero-icon" aria-hidden="true">
              <CheckIcon />
            </span>
          </div>
          <span className="ssm-kicker">{kicker}</span>
          <h2 id={titleId} className="ssm-title">{title}</h2>
          {subtitle && <p className="ssm-sub">{subtitle}</p>}
        </div>
        <div className="ssm-body">
          {detail && <div className="ssm-summary">{detail}</div>}
          <div className="ssm-timer-wrap" aria-live="polite">
            <div className="ssm-timer-track" aria-hidden="true">
              <span
                className="ssm-timer-fill"
                style={{ animationDuration: `${durationSeconds}s` }}
              />
            </div>
            <span className="muted small">
              Fechando automaticamente em <strong>{secondsLeft}s</strong>…
            </span>
          </div>
          <button type="button" className="btn btn-blue ssm-close-btn" onClick={onClose}>
            Entendi
          </button>
        </div>
      </div>
    </Modal>
  );
}
