/**
 * Domaines de compétences (PA, 2026-12-13, migration 20270116150000_capability_domains.sql) : des compétences proches
 * rangées sous un domaine (« Stratégie territoriale ») plutôt que fusionnées, pour garder leurs nuances. Le profil
 * montre le domaine et ses compétences en dessous ; c'est le domaine qui se réserve.
 */
export interface DomainFields {
  id: string;
  is_domain?: boolean | null;
  domain_id?: string | null;
  proposed_members?: string[] | null;
}

/** Les domaines avec leurs compétences, et les compétences hors domaine, dans l'ordre reçu. */
export function arrangeByDomain<T extends DomainFields & { ids?: string[] }>(caps: T[]): { domains: { domain: T; members: T[] }[]; loose: T[] } {
  const domains = caps.filter((c) => c.is_domain);
  const known = new Set(domains.flatMap((d) => [d.id, ...(d.ids ?? [])]));
  const membersOf = (d: T) => caps.filter((c) => !c.is_domain && c.domain_id && (c.domain_id === d.id || (d.ids ?? []).includes(c.domain_id)));
  return {
    domains: domains.map((domain) => ({ domain, members: membersOf(domain) })),
    // Une compétence dont le domaine n'est pas affiché (retiré, pas encore lu) reste visible seule.
    loose: caps.filter((c) => !c.is_domain && !(c.domain_id && known.has(c.domain_id))),
  };
}

/** Ce qu'un groupe de la fenêtre « Regrouper » peut devenir : fusion (un libellé) ou domaine (les nuances restent). */
export type GroupMode = "merge" | "domain";
export const NEW_DOMAIN = "new";

/** Un groupe est prêt : fusion de 2 compétences au moins, nouveau domaine nommé de 2 compétences, ou ajout à un domaine. */
export function groupReady(g: { mode: GroupMode; size: number; name: string; target: string }): boolean {
  if (g.mode === "merge") return g.size > 1;
  if (g.target !== NEW_DOMAIN) return g.size > 0;
  return g.size > 1 && g.name.trim().length >= 2;
}
