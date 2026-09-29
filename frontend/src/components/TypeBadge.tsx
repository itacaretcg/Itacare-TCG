import type { CardType } from '../lib/api';
import { EnergyIcon, TYPE_META } from './Icons';

export const TYPES = (Object.keys(TYPE_META) as CardType[]).map((id) => ({ id, ...TYPE_META[id] }));

export const typeInfo = (id: CardType) => TYPE_META[id] ?? TYPE_META.colorless;

export function TypeBadge({ type, size = 30 }: { type: CardType; size?: number }) {
  return <EnergyIcon type={type} size={size} />;
}
