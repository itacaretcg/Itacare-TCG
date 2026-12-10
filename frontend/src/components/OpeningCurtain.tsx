import { useEffect, useState } from 'react';

// Roda a cortina de abertura uma única vez por aba (ou reload/F5),
// marcada como concluída apenas quando termina para ser segura com StrictMode.
let curtainPlayedInTab = false;

export default function OpeningCurtain() {
  const [visible, setVisible] = useState<boolean>(() => {
    if (curtainPlayedInTab) return false;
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
      {/* Brilho subaquático e microbolhas sutis subindo */}
      <div className="itacare-curtain__caustics" />
      <div className="itacare-curtain__bubbles">
        <span className="itacare-curtain__bubble b1" />
        <span className="itacare-curtain__bubble b2" />
        <span className="itacare-curtain__bubble b3" />
        <span className="itacare-curtain__bubble b4" />
        <span className="itacare-curtain__bubble b5" />
        <span className="itacare-curtain__bubble b6" />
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

      {/* Borda inferior líquida: 3 camadas de ondas animadas que sobem revelando o site */}
      <div className="itacare-curtain__waves">
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--back"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,68 C1260,132 1080,22 900,82 C720,142 540,26 360,86 C180,146 90,54 0,94 Z" />
        </svg>
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--mid"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,84 C1290,34 1110,136 930,78 C750,20 570,134 390,74 C210,14 90,110 0,68 Z" />
        </svg>
        <svg
          className="itacare-curtain__wave itacare-curtain__wave--front"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path d="M0,0 L1440,0 L1440,56 C1260,118 1080,18 900,72 C720,126 540,14 360,76 C180,138 72,38 0,72 Z" />
        </svg>
      </div>
    </div>
  );
}
