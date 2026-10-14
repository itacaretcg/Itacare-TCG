import { useEffect, useState } from 'react';
import { api } from './api';

export type SiteInfo = { contactEmail: string; contactWhatsapp: string; city: string; instagramUrl: string; whatsappCommunityUrl: string };

const FALLBACK: SiteInfo = { contactEmail: 'itacaretcg@gmail.com', contactWhatsapp: '', city: 'Itacaré, Bahia', instagramUrl: '', whatsappCommunityUrl: '' };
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
