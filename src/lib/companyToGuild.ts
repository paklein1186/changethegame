/**
 * Transformer une organisation en guilde (Admin › Organisations, admins de la plateforme). La base décide de tout :
 * `admin_company_to_guild_preview` dit ce qui bougerait, ce qui resterait et ce qui bloque (argent, engagements),
 * `admin_company_to_guild` fait la transformation en une transaction. Ce fichier met l'aperçu et le compte rendu en
 * forme pour l'écran.
 */

/** Ce que devient l'organisation : réseau, lieu (guilde, lieu physique), collectif ou guilde. */
export const GUILD_KINDS = ["network", "place", "collective", "guild"] as const;
export type GuildKind = (typeof GUILD_KINDS)[number];

export type CompanyToGuildPreview = {
  company: {
    id: string;
    name: string;
    is_deleted: boolean;
    merged_into_id: string | null;
    converted_to_guild_id: string | null;
    awaiting_claim: boolean;
  };
  blockers: string[];
  /** Sans responsable, personne ne crée la guilde : `user_id` est vide et la guilde sera à revendiquer. */
  creator: { user_id: string | null; awaiting_claim: boolean; name: string | null };
  moves: Record<string, number>;
  stays: Record<string, number>;
  unmapped_fields: string[];
};

type MoveCount = { moved?: number; removed?: number; left?: number; co_hosted?: number };
export type CompanyToGuildResult = {
  company_id: string;
  guild_id: string;
  kind: GuildKind;
  /** Guilde sans créateur, à revendiquer (l'organisation n'avait pas de responsable). */
  awaiting_claim: boolean;
  counts: Record<string, MoveCount | number>;
};

/** Le type de guilde et la marque « lieu physique » que la base écrit pour chaque choix. */
export function guildTypeForKind(kind: GuildKind): { type: "NETWORK" | "COLLECTIVE" | "GUILD"; isPhysicalPlace: boolean } {
  if (kind === "network") return { type: "NETWORK", isPhysicalPlace: false };
  if (kind === "collective") return { type: "COLLECTIVE", isPhysicalPlace: false };
  return { type: "GUILD", isPhysicalPlace: kind === "place" };
}

/** Lignes non nulles d'un compte par table, la plus grosse d'abord (puis par nom, pour rester stable). */
export function countRows(counts: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(counts ?? {})
    .filter(([, n]) => typeof n === "number" && n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Pourquoi le bouton est fermé : déjà fait, supprimée ou fusionnée, ou argent et engagements. */
export function conversionBlock(preview: CompanyToGuildPreview | null | undefined):
  | { kind: "converted"; guildId: string }
  | { kind: "deleted" }
  | { kind: "blockers"; blockers: string[] }
  | null {
  if (!preview) return null;
  if (preview.company.converted_to_guild_id) return { kind: "converted", guildId: preview.company.converted_to_guild_id };
  if (preview.company.is_deleted || preview.company.merged_into_id) return { kind: "deleted" };
  if ((preview.blockers ?? []).length > 0) return { kind: "blockers", blockers: preview.blockers };
  return null;
}

/** Total de ce qui a bougé et de ce qui est resté, d'après le compte rendu de la base. */
export function summarizeConversion(result: CompanyToGuildResult): { moved: number; left: number } {
  let moved = 0;
  let left = 0;
  for (const [key, value] of Object.entries(result.counts ?? {})) {
    if (typeof value === "number") {
      if (key.endsWith(".left")) left += value;
      else moved += value;
      continue;
    }
    moved += (value.moved ?? 0) + (value.co_hosted ?? 0);
    left += value.left ?? 0;
  }
  return { moved, left };
}

/**
 * Libellés des tables et des causes de refus les plus courantes ; une clé absente s'affiche telle quelle (écran
 * d'administration). Chaque libellé existe en français et en anglais (vérifié par companyToGuild.test.ts).
 */
export const REF_LABEL_KEYS: Record<string, string> = {
  "company_members.admins": "uiAdminCompanyToGuild.ref.admins",
  "company_members.members": "uiAdminCompanyToGuild.ref.members",
  company_territories: "uiAdminCompanyToGuild.ref.territories",
  company_topics: "uiAdminCompanyToGuild.ref.topics",
  "company_applications.pending": "uiAdminCompanyToGuild.ref.pendingApplications",
  "company_applications.decided": "uiAdminCompanyToGuild.ref.decidedApplications",
  "quests.company_id": "uiAdminCompanyToGuild.ref.quests",
  "quests.co_hosted": "uiAdminCompanyToGuild.ref.coHostedQuests",
  "quests.owner_id": "uiAdminCompanyToGuild.ref.ownedQuests",
  services: "uiAdminCompanyToGuild.ref.services",
  follows: "uiAdminCompanyToGuild.ref.follows",
  guild_entity_links: "uiAdminCompanyToGuild.ref.guildLinks",
  "partnerships.from_entity_id": "uiAdminCompanyToGuild.ref.partnerships",
  "partnerships.to_entity_id": "uiAdminCompanyToGuild.ref.partnerships",
  methodologies: "uiAdminCompanyToGuild.ref.methodologies",
  courses: "uiAdminCompanyToGuild.ref.courses",
  "feed_posts.context_id": "uiAdminCompanyToGuild.ref.wallPosts",
  "feed_posts.posted_as_entity_id": "uiAdminCompanyToGuild.ref.postsAs",
  entity_roles: "uiAdminCompanyToGuild.ref.badges",
  entity_member_roles: "uiAdminCompanyToGuild.ref.badgeHolders",
  activity_log: "uiAdminCompanyToGuild.ref.activity",
  job_positions: "uiAdminCompanyToGuild.ref.jobs",
  "companies.coins_balance": "uiAdminCompanyToGuild.block.coins",
  "companies.credits_balance": "uiAdminCompanyToGuild.block.credits",
  "bookings.company_id": "uiAdminCompanyToGuild.block.bookings",
  guild_seat_orders: "uiAdminCompanyToGuild.block.seatOrders",
  "guild_membership_codes.payer": "uiAdminCompanyToGuild.block.seats",
  "guild_membership_codes.occupant": "uiAdminCompanyToGuild.block.seats",
  guild_affiliations: "uiAdminCompanyToGuild.block.affiliations",
  shareholdings: "uiAdminCompanyToGuild.block.shares",
  college_seats: "uiAdminCompanyToGuild.block.collegeSeats",
  cooperative_designations: "uiAdminCompanyToGuild.block.designation",
  "guild_entity_links.holder": "uiAdminCompanyToGuild.block.holder",
  "company_claim_requests.pending": "uiAdminCompanyToGuild.block.pendingClaim",
};

/** Libellé traduit d'une table ou d'une cause, sinon la clé de la base. */
export function refLabel(t: (key: string) => string, key: string): string {
  const k = REF_LABEL_KEYS[key];
  return k ? t(k) : key;
}
