/**
 * Appartenances déjà déclarées dans une guilde (ex. /rejoindre depuis Trois-Tiers) : l'onboarding complet de
 * changethegame les propose d'emblée, sauf celles dont la personne est déjà membre (rien à redemander).
 */
export interface DeclaredAffiliation { entity_type: "GUILD" | "COMPANY"; entity_id: string; status: string }

export function affiliationsToPrefill(
  declared: DeclaredAffiliation[],
  memberOf: { guilds: string[]; companies: string[] },
): { id: string; type: "GUILD" | "COMPANY" }[] {
  const already = new Set([...memberOf.guilds, ...memberOf.companies]);
  const seen = new Set<string>();
  return declared
    .filter((a) => a.status !== "refused" && !already.has(a.entity_id))
    .filter((a) => !seen.has(a.entity_id) && !!seen.add(a.entity_id))
    .map((a) => ({ id: a.entity_id, type: a.entity_type }));
}
