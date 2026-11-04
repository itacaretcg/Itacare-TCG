import { useId } from 'react';
import type { CardType, Category } from '../lib/api';
import { Glyph, TYPE_META } from './Icons';

const mix = (hex: string, target: number, t: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (target - c) * t));
  return `rgb(${ch.join(',')})`;
};
const light = (hex: string, t = 0.45) => mix(hex, 255, t);
const dark = (hex: string, t = 0.35) => mix(hex, 0, t);

function Gradient({ id, color }: { id: string; color: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={light(color, 0.55)} />
      <stop offset="0.55" stopColor={color} />
      <stop offset="1" stopColor={dark(color, 0.3)} />
    </linearGradient>
  );
}

function Symbol({ type, x, y, size }: { type: CardType; x: number; y: number; size: number }) {
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" fill="#fff">
      <Glyph type={type} bg={(TYPE_META[type] || TYPE_META.colorless).color} />
    </svg>
  );
}

const zigzag = (x0: number, x1: number, yA: number, yB: number, reverse = false) => {
  const pts: string[] = [];
  for (let x = x0, i = 0; x <= x1; x += 4, i++) pts.push(`${x} ${i % 2 ? yA : yB}`);
  if (reverse) pts.reverse();
  return pts.join(' L');
};

function Booster({ type }: { type: CardType }) {
  const id = useId();
  const c = (TYPE_META[type] || TYPE_META.colorless).color;
  return (
    <svg viewBox="0 0 100 140" role="img" aria-label="Booster">
      <defs>
        <Gradient id={`${id}g`} color={c} />
      </defs>
      <path
        d={`M8 4 L${zigzag(8, 92, 4, 8)} L92 132 L${zigzag(8, 92, 132, 136, true)} L8 8 Z`}
        fill={`url(#${id}g)`}
        stroke={dark(c, 0.4)}
        strokeWidth="1"
      />
      <rect x="14" y="16" width="72" height="108" rx="6" fill={dark(c, 0.15)} opacity="0.55" />
      <circle cx="50" cy="62" r="24" fill="#fff" />
      <path d="M26 62a24 24 0 0 1 48 0z" fill="#e5473a" />
      <rect x="26" y="59.500" width="48" height="5" fill="#2b2f3a" />
      <circle cx="50" cy="62" r="8" fill="#fff" stroke="#2b2f3a" strokeWidth="3" />
      <rect x="20" y="96" width="60" height="12" rx="6" fill="#fff" opacity="0.92" />
      <text x="50" y="105" textAnchor="middle" fontSize="8" fontWeight="700" fill={dark(c, 0.4)} fontFamily="Roboto,sans-serif">
        BOOSTER
      </text>
      <Symbol type={type} x={39} y={112} size={22} />
      <path d="M8 4 L38 4 L8 60Z" fill="#fff" opacity="0.18" />
    </svg>
  );
}

function SingleCard({ type }: { type: CardType }) {
  const id = useId();
  const c = (TYPE_META[type] || TYPE_META.colorless).color;
  return (
    <svg viewBox="0 0 100 140" role="img" aria-label="Carta">
      <defs>
        <Gradient id={`${id}g`} color={c} />
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x="6" y="6" width="88" height="128" rx="6" />
        </clipPath>
      </defs>
      <rect x="2" y="2" width="96" height="136" rx="8" fill="#e6b93f" />
      <rect x="6" y="6" width="88" height="128" rx="6" fill="#fdf3d5" />
      <text x="12" y="19" fontSize="8" fontWeight="700" fill="#2b2f3a" fontFamily="Roboto,sans-serif">CARTA</text>
      <circle cx="84" cy="15" r="7" fill={c} />
      <Symbol type={type} x={78.500} y={9.500} size={11} />
      <rect x="11" y="26" width="78" height="56" rx="3" fill={`url(#${id}g)`} stroke="#c9a134" strokeWidth="1.5" />
      <circle cx="50" cy="54" r="19" fill="#fff" opacity="0.25" />
      <Symbol type={type} x={34} y={38} size={32} />
      <rect x="11" y="88" width="78" height="4" rx="2" fill="#c9a86a" opacity="0.7" />
      <rect x="11" y="96" width="60" height="3" rx="1.500" fill="#c9a86a" opacity="0.55" />
      <rect x="11" y="102" width="66" height="3" rx="1.500" fill="#c9a86a" opacity="0.55" />
      <rect x="11" y="108" width="50" height="3" rx="1.500" fill="#c9a86a" opacity="0.55" />
      <text x="12" y="127" fontSize="6" fill="#7a6a3c" fontFamily="Roboto,sans-serif">Itacaré TCG</text>
      <g clipPath={`url(#${id}c)`}>
        <rect x="-20" y="-10" width="60" height="180" fill={`url(#${id}h)`} transform="rotate(25 50 70)" opacity="0.8" />
      </g>
    </svg>
  );
}

function Box({ type }: { type: CardType }) {
  const id = useId();
  const c = (TYPE_META[type] || TYPE_META.colorless).color;
  return (
    <svg viewBox="0 0 150 120" role="img" aria-label="Box">
      <defs>
        <Gradient id={`${id}g`} color={c} />
      </defs>
      <path d="M22 30 L128 30 L142 12 L36 12 Z" fill={light(c, 0.5)} />
      <path d="M22 30 L128 30 L128 108 L22 108 Z" fill={`url(#${id}g)`} />
      <path d="M128 30 L142 12 L142 90 L128 108 Z" fill={dark(c, 0.35)} />
      <rect x="22" y="30" width="106" height="14" fill={dark(c, 0.25)} opacity="0.7" />
      <circle cx="75" cy="72" r="24" fill="#fff" opacity="0.92" />
      <circle cx="75" cy="72" r="19" fill={c} />
      <Symbol type={type} x={62} y={59} size={26} />
      <text x="75" y="102" textAnchor="middle" fontSize="7" fontWeight="700" fill="#fff" fontFamily="Roboto,sans-serif">
        TREINADOR ELITE
      </text>
      <path d="M22 30 L60 30 L22 70Z" fill="#fff" opacity="0.14" />
    </svg>
  );
}

function Accessory({ type }: { type: CardType }) {
  const id = useId();
  const c = (TYPE_META[type] || TYPE_META.colorless).color;
  return (
    <svg viewBox="0 0 100 120" role="img" aria-label="Acessório">
      <defs>
        <Gradient id={`${id}g`} color={c} />
      </defs>
      <rect x="14" y="10" width="72" height="100" rx="10" fill={`url(#${id}g)`} stroke={dark(c, 0.4)} strokeWidth="1.500" />
      <rect x="14" y="10" width="72" height="26" rx="10" fill={dark(c, 0.25)} opacity="0.6" />
      <rect x="42" y="30" width="16" height="10" rx="3" fill="#e6b93f" />
      <circle cx="50" cy="72" r="18" fill="#fff" opacity="0.9" />
      <Symbol type={type} x={38} y={60} size={24} />
    </svg>
  );
}

export default function ProductArt({ category, type }: { category: Category; type: CardType }) {
  switch (category) {
    case 'booster':
      return <Booster type={type} />;
    case 'box':
      return <Box type={type} />;
    case 'acessorio':
      return <Accessory type={type} />;
    case 'deck':
      return <Box type={type} />;
    default:
      return <SingleCard type={type} />;
  }
}
