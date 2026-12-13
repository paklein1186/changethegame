/**
 * Doublons parmi les compétences d'une personne : le moteur les reformule d'une analyse à l'autre (« Collaborative
 * governance design », « Collaborative governance model design »…). On propose des groupes, la personne choisit
 * ce qu'elle garde ; la base fusionne (merge_capabilities). Rien n'est fusionné sans elle.
 */

// Mots qui ne distinguent pas une compétence d'une autre.
const STOP = new Set([
  "and", "for", "of", "the", "a", "an", "in", "to", "with", "on", "by",
  "et", "de", "des", "du", "la", "le", "les", "pour", "en", "au", "aux", "d", "l", "un", "une", "sur", "avec",
]);
// Formes proches ramenées à une seule (sans dépendre d'une langue complète).
// Le connecteur MCP réutilise capabilitySimilarity : esbuild efface les annotations, d'où Object() et les valeurs
// par défaut typées.
const SAME: Record<string, string> = Object({
  thirdplace: "thirdspace", thirdplaces: "thirdspace", thirdspaces: "thirdspace", tierslieu: "thirdspace", tierslieux: "thirdspace",
  eu: "europe", european: "europe", europeen: "europe", europeenne: "europe", europe: "europe",
  ai: "ia", ia: "ia", storycrafting: "narrative", storytelling: "narrative", narratives: "narrative", narrative: "narrative", recit: "narrative", recits: "narrative",
  realestate: "realestate", immobilier: "realestate",
});

export function capabilityTokens(label = ""): Set<string> {
  const plain = label.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ").replace(/real[\s-]*estate/g, "realestate").replace(/third[\s-]*(place|space)s?/g, "thirdspace")
    .replace(/tiers[\s-]*lieux?/g, "thirdspace").replace(/[^a-z0-9+]+/g, " ");
  const out = new Set<string>();
  for (const w of plain.split(" ")) {
    if (!w || STOP.has(w)) continue;
    const base = SAME[w] ?? w;
    // Racine courte : « facilitation » et « facilitator », « strategic » et « strategy ».
    out.add(SAME[w] ? base : base.slice(0, 6));
  }
  return out;
}

/** Proximité de deux libellés : part des mots du plus court que l'autre contient aussi. */
export function capabilitySimilarity(a = "", b = ""): number {
  const ta = capabilityTokens(a), tb = capabilityTokens(b);
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  return common / Math.min(ta.size, tb.size);
}

export const MERGE_THRESHOLD = 0.67;

/**
 * Groupes de doublons probables. Chaque groupe part de la compétence la plus sûre (ordre reçu) et n'accueille que
 * celles proches d'elle : pas d'enchaînement de proche en proche qui finirait par tout réunir.
 */
export function suggestMergeGroups<T extends { id: string; label: string }>(caps: T[], threshold = MERGE_THRESHOLD): T[][] {
  const used = new Set<string>();
  const groups: T[][] = [];
  for (const seed of caps) {
    if (used.has(seed.id)) continue;
    const group = [seed];
    for (const other of caps) {
      if (other.id === seed.id || used.has(other.id)) continue;
      if (capabilitySimilarity(seed.label, other.label) >= threshold) group.push(other);
    }
    if (group.length > 1) {
      for (const c of group) used.add(c.id);
      groups.push(group);
    }
  }
  return groups;
}
