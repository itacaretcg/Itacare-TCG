import { useEffect, useState } from 'react';
import { api, type DeliveryOption } from './api';

export type SiteInfo = {
  contactEmail: string;
  contactWhatsapp: string;
  city: string;
  instagramUrl: string;
  whatsappCommunityUrl: string;
  pickupAddress?: string;
  pickupInstructions?: string;
  minOrderSubtotal?: number;
};

const FALLBACK: SiteInfo = { contactEmail: 'itacaretcg@gmail.com', contactWhatsapp: '', city: 'Itacaré, Bahia', instagramUrl: '', whatsappCommunityUrl: '', minOrderSubtotal: 10 };
let cached: Promise<SiteInfo> | null = null;

/** Contato e cidade configurados no admin. Enquanto carrega (ou se falhar), usa o valor padrão. */
export function useSite(): SiteInfo {
  const [site, setSite] = useState<SiteInfo>(FALLBACK);
  useEffect(() => {
    cached ??= api.site().catch(() => FALLBACK);
    cached.then(setSite);
  }, []);
  return site;
}

let cachedDelivery: Promise<DeliveryOption[]> | null = null;

/** Opções de entrega configuradas no admin. Cacheado em memória (mesmo padrão de useSite) pra
 * não repetir a mesma chamada quando Footer e a página atual pedem os dois ao mesmo tempo. */
export function useDelivery(): DeliveryOption[] {
  const [delivery, setDelivery] = useState<DeliveryOption[]>([]);
  useEffect(() => {
    // Ao contrário de useSite (fallback vazio é inofensivo), aqui uma falha transitória (cold
    // start do Render, rede) sem limpar o cache travaria o carrinho até um reload completo —
    // sem opção de entrega selecionável, botão de finalizar some. Limpa o cache na falha pra
    // cada novo componente que monta tentar de novo.
    cachedDelivery ??= api.delivery().catch(() => {
      cachedDelivery = null;
      return [];
    });
    cachedDelivery.then(setDelivery);
  }, []);
  return delivery;
}
