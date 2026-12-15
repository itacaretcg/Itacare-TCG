import { useEffect, useState } from 'react';

// Roda a cortina de abertura uma única vez por aba (ou reload/F5),
// marcada como concluída apenas quando termina para ser segura com StrictMode.
let curtainPlayedInTab = false;

const CRAWLER_UA_RE = /bot|googlebot|bingbot|crawler|spider|lighthouse|pagespeed|slurp|duckduckbot|yandex|baiduspider|facebookexternalhit|twitterbot|whatsapp|applebot/i;

export default function OpeningCurtain() {
  const [visible, setVisible] = useState<boolean>(() => {
    if (curtainPlayedInTab) return false;
    if (typeof navigator !== 'undefined' && (navigator.webdriver || CRAWLER_UA_RE.test(navigator.userAgent))) {
      curtainPlayedInTab = true;
      return false;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      curtainPlayedInTab = true;
      return false;
    }
    return true;
  });

  const isSlowReel =
    typeof window !== 'undefined' &&
    window.location.search.includes('reelcurtain=1');

  useEffect(() => {
    if (!visible) return;

    // Fallback de segurança caso animationend não dispare (ex.: aba em segundo plano).
    const fallbackMs = isSlowReel ? 8200 : 3400;
    const timer = window.setTimeout(() => {
      curtainPlayedInTab = true;
      setVisible(false);
    }, fallbackMs);

    return () => window.clearTimeout(timer);
  }, [visible, isSlowReel]);

  if (!visible) return null;

  return (
    <div
      className={isSlowReel ? 'itacare-curtain itacare-curtain--slow' : 'itacare-curtain'}
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'itacare-curtain-water-lift') {
          curtainPlayedInTab = true;
          setVisible(false);
        }
      }}
    >
      {/* Brilho subaquático e bolhas subindo com força */}
      <div className="itacare-curtain__caustics" />
      <div className="itacare-curtain__bubbles">
        <span className="itacare-curtain__bubble b1" />
        <span className="itacare-curtain__bubble b2" />
        <span className="itacare-curtain__bubble b3" />
        <span className="itacare-curtain__bubble b4" />
        <span className="itacare-curtain__bubble b5" />
        <span className="itacare-curtain__bubble b6" />
        <span className="itacare-curtain__bubble b7" />
        <span className="itacare-curtain__bubble b8" />
        <span className="itacare-curtain__bubble b9" />
        <span className="itacare-curtain__bubble b10" />
        <span className="itacare-curtain__bubble b11" />
        <span className="itacare-curtain__bubble b12" />
      </div>

      <div className="itacare-curtain__stage">
        <img
          src="/logo.webp"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallback) {
              img.dataset.fallback = '1';
              img.src = '/logo.png';
            }
          }}
          alt=""
          className="itacare-curtain__logo"
          decoding="async"
        />
        <span className="itacare-curtain__word">Itacaré TCG</span>
        <span className="itacare-curtain__sub">Card Games · Itacaré, BA</span>
        <div className="itacare-curtain__bar">
          <div className="itacare-curtain__fill" />
        </div>
      </div>

      {/* Borda inferior líquida: 4 camadas de ondas + crista de espuma subindo com movimento real */}
      <div className="itacare-curtain__waves">
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--foam"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,126 C1320,224 1140,42 960,148 C780,248 600,48 420,152 C240,244 120,76 0,142 Z" />
        </svg>
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--back"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,104 C1260,210 1080,28 900,132 C720,234 540,38 360,138 C180,228 90,64 0,126 Z" />
        </svg>
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--mid"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,118 C1290,34 1110,208 930,112 C750,22 570,204 390,108 C210,18 90,174 0,98 Z" />
        </svg>
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--front"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,86 C1260,186 1080,18 900,110 C720,198 540,22 360,116 C180,204 72,54 0,104 Z" />
        </svg>
      </div>
    </div>
  );
}
