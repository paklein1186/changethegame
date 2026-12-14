/**
 * Mentions légales (lot 6 de l'audit « À propos ») : la seule source de ce que la page dit de l'éditeur du site.
 * Poiethic édite le site en attendant la constitution de la coopérative (décision de PA). Le dépôt est public et ne
 * connaît de Poiethic que son nom : les autres champs restent `null` tant qu'ils ne sont pas fournis, et la page
 * n'affiche que les champs remplis, sans texte d'attente. Aucun nom de personne n'entre ici sans son accord.
 */
import { CONTACT_EMAIL } from "@/lib/contactMail";

export const PRIVACY_EMAIL = "privacy@changethegame.xyz";

/**
 * Les prestataires que le code appelle vraiment (vérifiés dans `supabase/functions`, `src` et la configuration le
 * 2026-12-14). Le rôle est un texte traduit (`legalNotice.processors.<id>`) ; on n'écrit ni région ni adresse que le
 * dépôt ne permet pas de vérifier.
 */
export const LEGAL_PROCESSORS = [
  // Publication du site (README : « Share → Publish »), passerelle d'IA (ai.gateway.lovable.dev), connexion Google.
  { id: "lovable", name: "Lovable" },
  // Base de données, comptes, fichiers et fonctions serveur (VITE_SUPABASE_URL en *.supabase.co).
  { id: "supabase", name: "Supabase" },
  // Stripe Checkout (cartes) et Stripe Connect (prestataires) : *-checkout, stripe-webhook, stripe-connect-*.
  { id: "stripe", name: "Stripe" },
  // api.resend.com : send-notification-email, send-digest, send-invite-email…
  { id: "resend", name: "Resend" },
  // Modèles appelés par la passerelle de Lovable : google/gemini-*, openai/text-embedding-3-small.
  { id: "aiModels", name: "Google (Gemini), OpenAI" },
  // 8x8.vc (Jitsi as a Service, jaas-token) pour les rencontres, meet.jit.si pour les évènements.
  { id: "video", name: "8x8 (Jitsi as a Service), Jitsi Meet" },
  // tile.openstreetmap.org et nominatim.openstreetmap.org (cartes, adresses), photon.komoot.io (recherche de lieux).
  { id: "maps", name: "OpenStreetMap, Photon (komoot)" },
  // calendar-oauth / calendar-sync : googleapis.com et graph.microsoft.com, seulement si la personne les connecte.
  { id: "calendars", name: "Google Agenda, Microsoft Outlook" },
  // src/index.css charge ses polices depuis fonts.googleapis.com.
  { id: "fonts", name: "Google Fonts" },
] as const;

export type LegalProcessorId = (typeof LEGAL_PROCESSORS)[number]["id"];

export interface LegalEntity {
  name: string;
  legalForm: string | null;
  companyNumber: string | null;
  registeredOffice: string | null;
  publicationDirector: string | null;
  contactEmail: string;
  privacyEmail: string;
  processors: readonly { id: string; name: string }[];
}

export const LEGAL_ENTITY: LegalEntity = {
  name: "Poiethic",
  // À fournir par PA : forme juridique, numéro d'entreprise (BCE), siège, directeur ou directrice de la publication.
  legalForm: null,
  companyNumber: null,
  registeredOffice: null,
  publicationDirector: null,
  contactEmail: CONTACT_EMAIL,
  privacyEmail: PRIVACY_EMAIL,
  processors: LEGAL_PROCESSORS,
};

/** Les champs de l'éditeur, dans l'ordre d'affichage, avec la clé i18n de leur libellé. */
const EDITOR_FIELDS = [
  ["name", "legalNotice.fields.name"],
  ["legalForm", "legalNotice.fields.legalForm"],
  ["companyNumber", "legalNotice.fields.companyNumber"],
  ["registeredOffice", "legalNotice.fields.registeredOffice"],
  ["publicationDirector", "legalNotice.fields.publicationDirector"],
] as const;

export interface LegalNoticeRow {
  field: (typeof EDITOR_FIELDS)[number][0];
  labelKey: string;
  value: string;
}

/** Les lignes « éditeur » à afficher : seulement les champs remplis (un champ vide ou blanc n'est jamais rendu). */
export function editorRows(entity: LegalEntity = LEGAL_ENTITY): LegalNoticeRow[] {
  return EDITOR_FIELDS.flatMap(([field, labelKey]) => {
    const value = (entity[field] ?? "").trim();
    return value ? [{ field, labelKey, value }] : [];
  });
}
