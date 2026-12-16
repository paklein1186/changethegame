/**
 * Résumé d'un territoire (`territory_highlights`) : les guildes, organisations, quêtes et systèmes naturels actifs
 * d'abord, puis ceux qui ont déjà une vraie présentation sans activité encore (PA, 2026-12-14). La base décide qui
 * figure ; ces fonctions disent seulement comment l'afficher.
 */
import { cleanDescription, realLogo } from "@/lib/guildCard";

interface HighlightBase { id: string; name: string; description: string | null; active: boolean }
export interface HighlightGuild extends HighlightBase {
  logo_url: string | null; banner_url: string | null; quests: number; updates: number; awaiting_claim: boolean;
}
export type HighlightOrganisation = HighlightGuild;
export interface HighlightQuest {
  id: string; title: string; description: string | null; status: string; cover_image_url: string | null;
  updates: number; participants: number; open_needs: number; guild_name: string | null; active: boolean;
}
export interface HighlightSystem extends HighlightBase {
  picture_url: string | null; system_type: string | null; quests: number; allies: number;
}
export interface Highlights {
  guilds: HighlightGuild[];
  organisations: HighlightOrganisation[];
  quests: HighlightQuest[];
  natural_systems: HighlightSystem[];
}

/** Marque à afficher sur une carte : une fiche sans gestionnaire appelle d'abord à être revendiquée. */
export type HighlightChip = "toClaim" | "noActivity" | null;

export function highlightChip(item: { active?: boolean | null; awaiting_claim?: boolean | null }): HighlightChip {
  if (item.awaiting_claim) return "toClaim";
  if (item.active === false) return "noActivity";
  return null;
}

/** Les descriptions s'écrivent en markdown : une carte montre le texte, pas les « ** » ni les « # ». */
export function withoutMarkdown(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/(\*\*|__|~~)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/(^|[\s(«"'])\*(?=\S)([^*\n]*\S)\*(?=$|[\s).,;:!?»"'])/gm, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    // Une description coupée par la base peut laisser un gras ouvert.
    .replace(/\*\*/g, "");
}

/** Une ligne de présentation : la première phrase, coupée à un mot près au-delà de `max` caractères. */
export function highlightExcerpt(text: string | null | undefined, max = 140): string {
  const flat = withoutMarkdown(cleanDescription(text)).replace(/\s+/g, " ").trim();
  if (!flat) return "";
  const sentence = flat.match(/^.+?[.!?…](?=\s|$)/)?.[0] ?? flat;
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:–—-]+$/, "")}…`;
}

/** Le titre « les plus actives » ne vaut que si toute la section l'est. */
export function allActive(items: { active?: boolean | null }[]): boolean {
  return items.every((i) => i.active !== false);
}

/** Image d'une guilde ou d'une organisation : son logo réel, sinon sa couverture. */
export function highlightImage(item: { logo_url?: string | null; banner_url?: string | null }): string | null {
  return realLogo(item.logo_url) ?? (item.banner_url || null);
}

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/**
 * Réponse de `territory_highlights`. Avant 20270117214500, la fonction ne rendait que des éléments actifs, sans
 * `active` ni section « organisations » : l'écran reste juste tant que la migration n'est pas appliquée.
 */
export function normalizeHighlights(data: unknown): Highlights {
  const h = (data ?? {}) as Record<string, unknown>;
  const withActive = <T extends { active?: boolean | null }>(rows: T[]) => rows.map((r) => ({ ...r, active: r.active !== false }));
  return {
    guilds: withActive(list<HighlightGuild>(h.guilds)).map((g) => ({ ...g, banner_url: g.banner_url ?? null, awaiting_claim: !!g.awaiting_claim })),
    organisations: withActive(list<HighlightOrganisation>(h.organisations)).map((o) => ({ ...o, banner_url: o.banner_url ?? null, awaiting_claim: !!o.awaiting_claim })),
    quests: withActive(list<HighlightQuest>(h.quests)),
    natural_systems: withActive(list<HighlightSystem>(h.natural_systems)),
  };
}
