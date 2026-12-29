/**
 * Fiches à reprendre (PA, 2026-12-28) : un admin de la plateforme tient une guilde « en intendant » pour Pi, en
 * attendant qu'une personne la revendique. Il garde ses droits, mais la guilde et ses quêtes sortent de ses vues
 * personnelles ; à la revendication acceptée, il redevient simple membre. Écritures : `release_guild_to_pi` et
 * `restore_guild_from_pi` seulement (migration 20270119590000).
 */
export interface StewardableGuild {
  guild_id: string;
  name: string;
  logo_url: string | null;
  stewarded: boolean;
  claimable_elsewhere: boolean;
  paid: boolean;
  members: number;
  quests: number;
  open_needs: number;
  pending_claims: number;
  created_at: string;
}

export type StewardshipState = "stewarded" | "mine" | "paid" | "claimable_elsewhere";

export function stewardshipState(g: Pick<StewardableGuild, "stewarded" | "claimable_elsewhere" | "paid">): StewardshipState {
  if (g.stewarded) return "stewarded";
  if (g.claimable_elsewhere) return "claimable_elsewhere";
  if (g.paid) return "paid";
  return "mine";
}

/** Une organisation que l'admin gère (my_stewardable_companies, 20270119710000) : mêmes champs, autre identifiant. */
export interface StewardableCompany extends Omit<StewardableGuild, "guild_id"> {
  company_id: string;
}

export type StewardableEntity = StewardableGuild | StewardableCompany;

export function stewardableId(e: StewardableEntity): string {
  return "guild_id" in e ? e.guild_id : e.company_id;
}

/** Ce qui changerait si l'on enregistrait les cases cochées : à passer à Pi, à reprendre pour soi. */
export function stewardshipChanges(items: StewardableEntity[], wanted: ReadonlySet<string>) {
  const release: string[] = [];
  const restore: string[] = [];
  for (const g of items) {
    const id = stewardableId(g);
    const state = stewardshipState(g);
    if (state === "mine" && wanted.has(id)) release.push(id);
    if (state === "stewarded" && !wanted.has(id) && g.pending_claims === 0) restore.push(id);
  }
  return { release, restore };
}

export const STEWARDSHIP_ERRORS = ["not_allowed", "not_found", "already_claimable", "paid_members", "pending_claims"] as const;

export function stewardshipErrorKey(message: string | null | undefined): (typeof STEWARDSHIP_ERRORS)[number] | null {
  const m = /stewardship\.([a-z_]+)/.exec(message ?? "");
  return m && (STEWARDSHIP_ERRORS as readonly string[]).includes(m[1]) ? (m[1] as (typeof STEWARDSHIP_ERRORS)[number]) : null;
}

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> };

/**
 * Création « au nom de Pi » (lot 2, PA 28/12) : la guilde est créée normalement, avec les droits de l'admin, puis passée
 * à Pi. Ni suivi automatique ni $CTG de création : ce que l'on tient pour d'autres ne rapporte rien à soi.
 */
export async function holdGuildForPi(client: RpcClient, guildId: string): Promise<string | null> {
  const { error } = await client.rpc("release_guild_to_pi", { p_guild_id: guildId });
  return error ? (stewardshipErrorKey(error.message) ?? "not_allowed") : null;
}
