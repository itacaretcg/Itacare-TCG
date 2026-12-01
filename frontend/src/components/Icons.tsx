import type { ReactNode, SVGProps } from 'react';
import type { CardType } from '../lib/api';

export const TYPE_META: Record<string, { label: string; color: string }> = {
  grass: { label: 'Grama', color: '#4caf50' },
  fire: { label: 'Fogo', color: '#f0642a' },
  water: { label: 'Água', color: '#1e88d5' },
  lightning: { label: 'Elétrico', color: '#f2b705' },
  psychic: { label: 'Psíquico', color: '#a45fc4' },
  fighting: { label: 'Lutador', color: '#b5673a' },
  darkness: { label: 'Sombrio', color: '#3d4457' },
  metal: { label: 'Metal', color: '#8b98a6' },
  colorless: { label: 'Incolor', color: '#7d7d7d' },
};

/** Símbolos de energia do TCG (viewBox 24). `bg` é a cor do fundo, usada nos recortes. */
export function Glyph({ type, bg }: { type: CardType; bg: string }) {
  switch (type) {
    case 'grass':
      return (
        <>
          <path d="M4 20C4 10 9 4 20 4c0 11-6 16-16 16z" />
          <path d="M4 20L15 9" stroke={bg} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </>
      );
    case 'fire':
      return (
        <path d="M12.5 2c.6 3.4 4.5 5 4.5 10a5 5 0 0 1-10 0c0-2 .8-3.4 2-4.5.2 1.7.9 2.6 1.8 3C10.5 7.5 11 4.5 12.5 2z" />
      );
    case 'water':
      return <path d="M12 2.5C9 7 6 10 6 14.5a6 6 0 0 0 12 0C18 10 15 7 12 2.5z" />;
    case 'lightning':
      return <path d="M13.5 2L5 13.5h5.5L9.5 22 19 10h-5.5z" />;
    case 'psychic':
      return (
        <>
          <path d="M1.5 12C4.5 7 8 5 12 5s7.5 2 10.500 7c-3 5-6.500 7-10.500 7S4.500 17 1.500 12z" />
          <circle cx="12" cy="12" r="3.6" fill={bg} />
          <circle cx="13" cy="11" r="1.2" />
        </>
      );
    case 'fighting':
      return (
        <>
          <rect x="5" y="9" width="14" height="11" rx="3" />
          <circle cx="7.5" cy="8" r="2" />
          <circle cx="11" cy="7" r="2" />
          <circle cx="14.5" cy="7" r="2" />
          <circle cx="17.5" cy="8.5" r="1.8" />
          <path d="M7 14.500h10" stroke={bg} strokeWidth="1.2" />
        </>
      );
    case 'darkness':
      return <path d="M15 3a9 9 0 1 0 6 14 7.5 7.5 0 0 1-6-14z" />;
    case 'metal':
      return (
        <>
          <path d="M12 2.5l8 4.5v9l-8 4.5-8-4.5V7z" />
          <path d="M12 8l4 2.300v4.400L12 17l-4-2.300v-4.400z" fill={bg} />
        </>
      );
    default:
      return <path d="M12 2.5l2.900 6 6.600.9-4.800 4.600 1.200 6.500L12 17.400 6.100 20.500l1.200-6.500L2.500 9.400l6.600-.9z" />;
  }
}

/** Círculo colorido de energia (como nos cantos da logo). `gold` = só o glifo dourado, sem círculo. */
export function EnergyIcon({
  type,
  size = 34,
  gold = false,
  active = true,
}: {
  type: CardType;
  size?: number;
  gold?: boolean;
  active?: boolean;
}) {
  const meta = TYPE_META[type] || TYPE_META.colorless;
  const color = meta.color;
  if (gold) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#e0a95f" aria-hidden>
        <Glyph type={type} bg="#f8eedd" />
      </svg>
    );
  }
  return (
    <span
      className="energy"
      style={{ width: size, height: size, background: color, opacity: active ? 1 : 0.55 }}
      title={meta.label}
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="#fff" aria-hidden>
        <Glyph type={type} bg={color} />
      </svg>
    </span>
  );
}

const line = (children: ReactNode, props: SVGProps<SVGSVGElement> = {}) => (
  <svg
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    {...props}
  >
    {children}
  </svg>
);

export const SearchIcon = () => line(<><circle cx="10.500" cy="10.500" r="6" /><path d="M15 15l5.500 5.500" /></>);
export const UserIcon = () => line(<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>);
export const CartIcon = () =>
  line(<><path d="M3 4h2.500l2.400 11h10.200l2-8H6.500" /><circle cx="9.500" cy="19.500" r="1.400" /><circle cx="17" cy="19.500" r="1.400" /></>);
export const TruckIcon = () =>
  line(<><path d="M2 7h11v9H2z" /><path d="M13 10h4l3 3v3h-7" /><circle cx="6.500" cy="18" r="2" /><circle cx="16.500" cy="18" r="2" /><path d="M4 10h5" /></>);
export const MapIcon = () => line(<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />);
export const PinTruckIcon = () =>
  line(<><path d="M2 12h9v6H2z" /><path d="M11 14h3l2 2v2h-5" /><circle cx="5" cy="19" r="1.500" /><circle cx="13.500" cy="19" r="1.500" /><path d="M17 11s-4-3-4-6a4 4 0 0 1 8 0c0 3-4 6-4 6z" /><circle cx="17" cy="5" r="1.300" /></>);
export const UserCheckIcon = () =>
  line(<><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6 1.500 0 2.800.3 3.800.9M15 17l2.500 2.500L22 14.500" /></>);
export const CardPayIcon = () =>
  line(<><rect x="2.500" y="5.500" width="19" height="13" rx="2" /><path d="M2.500 10h19M6 15h4" /><circle cx="17.500" cy="15.500" r="2.200" /></>);
export const BellIcon = () => line(<><path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15z" /><path d="M10 21h4" /></>);
export const GridIcon = () => line(<><rect x="3.500" y="3.500" width="7" height="7" rx="1.500" /><rect x="13.500" y="3.500" width="7" height="7" rx="1.500" /><rect x="3.500" y="13.500" width="7" height="7" rx="1.500" /><rect x="13.500" y="13.500" width="7" height="7" rx="1.500" /></>);
export const CardsIcon = () => line(<><rect x="3" y="6" width="11" height="15" rx="2" /><path d="M7 6V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-2" /></>);
export const UsersIcon = () => line(<><circle cx="9" cy="8" r="3.500" /><path d="M2.500 20c0-3.500 3-5.500 6.500-5.500s6.500 2 6.500 5.500" /><path d="M16 5a3.500 3.500 0 0 1 0 6.500M18.500 14.800c2 .7 3 2.500 3 5.200" /></>);
export const WhatsAppIcon = () =>
  line(
    <path
      d="M17.472 14.382c-.297-.149-1.758-.868-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.372-.01-.571-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347M12.05 21.785h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884"
      fill="currentColor"
      stroke="none"
    />,
  );
export const InstagramIcon = () => line(<><rect x="3" y="3" width="18" height="18" rx="5.500" /><circle cx="12" cy="12" r="4.200" /><circle cx="17.300" cy="6.700" r="0.900" fill="currentColor" stroke="none" /></>);
export const TagIcon = () => line(<><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.500" cy="8.500" r="1.200" /></>);
export const TicketIcon = () => line(<><path d="M3 7.500A1.500 1.500 0 0 1 4.500 6h15A1.500 1.500 0 0 1 21 7.500V10a2 2 0 0 0 0 4v2.500a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 16.500V14a2 2 0 0 0 0-4z" /><path d="M9.500 14.500l5-5" /><circle cx="9.700" cy="9.700" r="0.900" /><circle cx="14.300" cy="14.300" r="0.900" /></>);
export const ChevronRight = () => line(<path d="M9 5l7 7-7 7" />, { strokeWidth: 2 });
export const LogoutIcon = () => line(<><path d="M9 4H5v16h4" /><path d="M16 8l4 4-4 4M20 12H9" /></>);
export const LoginIcon = () => line(<><path d="M15 4h4v16h-4" /><path d="M8 8l-4 4 4 4M4 12h11" /></>);
export const ShieldIcon = () => line(<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z" />);
export const GearIcon = () => line(<><circle cx="12" cy="12" r="3" /><path d="M12 2.5v2.6M12 18.9v2.6M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.5 12h2.6M18.9 12h2.6M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></>);
export const PlusIcon = () => line(<path d="M12 5v14M5 12h14" />, { strokeWidth: 2 });
export const MinusIcon = () => line(<path d="M5 12h14" />, { strokeWidth: 2 });
export const TrashIcon = () => line(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>);
export const HeartIcon = ({ filled = false }: { filled?: boolean }) =>
  line(<path d="M12 20.5S3.5 15.2 3.5 9.200A4.700 4.700 0 0 1 12 6.400a4.700 4.700 0 0 1 8.500 2.800C20.500 15.2 12 20.5 12 20.5z" fill={filled ? 'currentColor' : 'none'} />);
export const PackageIcon = () =>
  line(<><path d="M3.500 7.500 12 3l8.500 4.500V16.5L12 21l-8.500-4.5z" /><path d="M3.500 7.500 12 12l8.500-4.500M12 12v9" /></>);
export const InfoIcon = () => line(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5" /><circle cx="12" cy="7.6" r="1" fill="currentColor" stroke="none" /></>, { strokeWidth: 2 });
export const ShopIcon = () =>
  line(<><path d="M3 9.500 4.500 3.500h15L21 9.500" /><path d="M3.500 9.500v11h17v-11" /><path d="M9 20.500v-6h6v6" /><path d="M3 9.500a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /></>);
export const FilterIcon = () => line(<path d="M4 6h16M7 12h10M10 18h4" />);
export const ChevronDown = () => line(<path d="M6 9l6 6 6-6" />, { strokeWidth: 2 });
export const CheckIcon = () => line(<path d="M5 12l5 5L19 7" />, { strokeWidth: 2 });
export const ClockIcon = () => line(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.500 2" /></>);
export const StarIcon = ({ filled = false }: { filled?: boolean }) =>
  line(<path d="M12 3.200l2.700 5.700 6.100.7-4.500 4.300 1.100 6.1-5.400-3-5.400 3 1.100-6.1-4.500-4.300 6.100-.7z" fill={filled ? 'currentColor' : 'none'} />);
export const PackagePlusIcon = () =>
  line(<><path d="M3.500 7.500 12 3l8.500 4.500V16.5L12 21l-8.500-4.5z" /><path d="M3.500 7.500 12 12l8.500-4.500M12 12v9" /><path d="M12 8v4m-2-2h4" stroke="#fff" /></>);
export const EditIcon = () => line(<><path d="M4 20h4L18.500 9.500a2.121 2.121 0 0 0-3-3L5.500 16z" /><path d="M13 6.500L17.500 11" /></>);
export const SlidersIcon = () => line(<><path d="M4 21v-7M4 10V3M12 21v-4M12 13V3M20 21v-9M20 8V3" /><path d="M1 14h6M9 9h6M17 12h6" /></>);
export const EyeIcon = () => line(<><path d="M1.500 12S5 5 12 5s10.500 7 10.500 7-3.500 7-10.500 7S1.500 12 1.500 12z" /><circle cx="12" cy="12" r="3.200" /></>);
export const EyeOffIcon = () =>
  line(<><path d="M3 3l18 18" /><path d="M10.600 5.100A10.700 10.700 0 0 1 12 5c7 0 10.500 7 10.500 7a13.200 13.200 0 0 1-3.100 3.900M6.500 6.600C3.400 8.400 1.500 12 1.500 12S5 19 12 19a10.500 10.500 0 0 0 4-1M9.500 9.700a3.200 3.200 0 0 0 4.500 4.300" /></>);
export const CloseIcon = () => line(<path d="M6 6l12 12M18 6L6 18" />, { strokeWidth: 2 });
export const MailIcon = () =>
  line(<><rect x="2.500" y="4.500" width="19" height="15" rx="2.500" /><path d="M3.500 6.500 12 13l8.500-6.500" /></>);
export const LockIcon = () => line(<><rect x="4.500" y="10.500" width="15" height="10" rx="2.500" /><path d="M7.500 10.500V7.500a4.500 4.500 0 0 1 9 0v3" /></>);
export const ArrowLeftIcon = () => line(<path d="M19 12H5M11 6l-6 6 6 6" />);
export const HomeIcon = () => line(<><path d="M3.500 11 12 3.500 20.500 11" /><path d="M5.500 9.500V20h13V9.500" /><path d="M10 20v-5.500h4V20" /></>);
export const SparkleIcon = () => line(<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16l.8 2.200L22 19l-2.200.8L19 22l-.8-2.200L16 19l2.200-.8z" />);
export const BoltIcon = () => line(<path d="M13.500 2 5 13.500h5.500L9.500 22 19 10h-5.500z" />);
export const HandshakeIcon = () => line(<><path d="M2.500 12 7 7.500l4 1.500 3-2 3.500 1L21.500 12" /><path d="m7 15 3 3a1.800 1.800 0 0 0 2.600-2.400M9.500 12.500l4 3.500a1.800 1.800 0 0 0 2.500-2.500L13 10" /></>);
export const ArchiveIcon = () => line(<><rect x="3" y="4" width="18" height="4" rx="1.200" /><path d="M5 8v10.500a1.500 1.500 0 0 0 1.500 1.500h11a1.500 1.500 0 0 0 1.500-1.500V8" /><path d="M10 13h4" /></>);
export const MenuIcon = () => line(<path d="M4 7h16M4 12h16M4 17h16" />, { strokeWidth: 2 });
export const ScaleIcon = () =>
  line(<><path d="M12 3v18M7 21h10M5 7h14M5 7 2 13a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z" /></>);
export const CopyIcon = () => line(<><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>);
export const CookieIcon = () =>
  line(<><path d="M20.500 13.200A8.500 8.500 0 1 1 10.800 3.500a3 3 0 0 0 4 4 3 3 0 0 0 4 4 3 3 0 0 0 1.700 1.700z" /><circle cx="9" cy="10" r="1" fill="currentColor" /><circle cx="13.500" cy="14.500" r="1" fill="currentColor" /><circle cx="9.500" cy="15.500" r="1" fill="currentColor" /></>);
export const BarChartIcon = () => line(<path d="M12 20V10M18 20V4M6 20v-4" />, { strokeWidth: 2 });

/** Círculo colorido genérico (mesmo visual do EnergyIcon) pra qualquer ícone de linha — usado nos
 * símbolos decorativos que não têm relação com tipos de Pokémon. */
export function DecorIcon({ icon: Icon, color, size = 34, label }: { icon: () => ReactNode; color: string; size?: number; label?: string }) {
  return (
    <span className="energy" style={{ width: size, height: size, background: color, fontSize: size * 0.55, color: '#fff' }} title={label}>
      <Icon />
    </span>
  );
}

/** Símbolos decorativos variados (não ligados a um jogo específico) — só estilo, sem link/clique,
 * pra não sugerir que o marketplace é só de Pokémon. */
const TCG_SYMBOLS: { Icon: () => ReactNode; color: string; label: string }[] = [
  { Icon: () => StarIcon({}), color: '#f2b705', label: 'Raridade' },
  { Icon: ShieldIcon, color: '#1e88d5', label: 'Procedência' },
  { Icon: SparkleIcon, color: '#a45fc4', label: 'Edição especial' },
  { Icon: BoltIcon, color: '#ff7a2f', label: 'Poder de jogo' },
  { Icon: HandshakeIcon, color: '#22c58b', label: 'Troca' },
  { Icon: ScaleIcon, color: '#7d7d7d', label: 'Avaliação justa' },
];

export function TcgSymbolStrip() {
  return (
    <div className="type-strip" aria-hidden>
      <span className="line" />
      {TCG_SYMBOLS.map(({ Icon, color, label }, i) => <DecorIcon key={i} icon={Icon} color={color} size={40} label={label} />)}
      <span className="line" />
    </div>
  );
}
