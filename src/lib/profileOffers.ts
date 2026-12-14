import { SERVICE_FORMATS, serviceFormat, type ServiceFormat } from "@/lib/serviceFormats";

/**
 * Onglet « Compétences et services » du profil (décision de PA, 2026-12-13) : en haut les deux formats (échange
 * découverte, accompagnement), puis les compétences par secteur (réservables sur ce sujet), puis les offres à part.
 * Un visiteur ne voit que ce qui se réserve ; la personne voit aussi l'état de chaque offre (en pause, prix à fixer,
 * brouillon) pour savoir quoi régler.
 */
export interface ProfileService {
  id: string;
  title: string;
  description?: string | null;
  price_amount?: number | null;
  price_currency?: string | null;
  is_active?: boolean | null;
  is_draft?: boolean | null;
  image_url?: string | null;
  format?: string | null;
  duration_minutes?: number | null;
  source_capability_id?: string | null;
}

export type OfferState = "bookable" | "paused" | "priceToSet" | "draft";

export interface Offer { service: ProfileService; format: ServiceFormat | null; state: OfferState }

export function offerState(s: ProfileService): OfferState {
  const format = serviceFormat(s);
  // L'accompagnement reste éteint tant que la personne n'a pas fixé son prix (décision du 12/12).
  if (format === "accompagnement" && (s.is_active === false || s.is_draft) && !s.price_amount) return "priceToSet";
  if (s.is_draft) return "draft";
  if (s.is_active === false) return "paused";
  return "bookable";
}

export function arrangeProfileOffers(services: ProfileService[], isOwner: boolean): { formats: Offer[]; others: Offer[] } {
  const offers = services
    .map((service) => ({ service, format: serviceFormat(service), state: offerState(service) }))
    .filter((o) => isOwner || o.state === "bookable");
  const formats = SERVICE_FORMATS.flatMap((f) => offers.filter((o) => o.format === f).slice(0, 1));
  const others = offers.filter((o) => !o.format);
  return { formats, others };
}

/** Où réserver sur un sujet : l'échange découverte s'il se réserve, avec la compétence en `?sujet=`. */
export function topicBookingHref(formats: Offer[], capabilityId: string): string | null {
  const discovery = formats.find((o) => o.format === "decouverte" && o.state === "bookable");
  return discovery ? `/services/${discovery.service.id}?${new URLSearchParams({ sujet: capabilityId })}` : null;
}

export function formatPrice(amount: number | null | undefined, currency: string | null | undefined, locale: string): string | null {
  if (amount == null) return null;
  if (amount === 0) return "free";
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: (currency || "EUR").toUpperCase(), maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount} ${currency ?? ""}`.trim();
  }
}
