/**
 * Présentation d'un lieu reçu d'un agent externe (flux GET /lieux, contrat « Space2 »), écrite dans
 * guilds.description par agent-sync. Sans dépendance : testé par src/lib/__tests__/placeDescription.test.ts.
 *
 * Règle : un champ de contenu ne reçoit que du vrai contenu. Jamais de phrase type (« fiche en cours de
 * complétion »…) : elle se répète sur toutes les fiches, se recopie partout (recherche, Pi, agents) et
 * cache le fait que le lieu n'a pas de présentation. Sans synthèse, la description reste vide et
 * l'interface montre l'absence (commune, thèmes, statut « fiche importée »).
 */

export function fmt(v: unknown): string {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map((x) => fmt(x)).filter(Boolean).join(", ");
  if (typeof v === "object") return Object.values(v as Record<string, unknown>).map(fmt).filter(Boolean).join(", ");
  return String(v).trim();
}

// Présentation du lieu : uniquement ce que l'agent en dit. Sans synthèse, pas de description du tout plutôt
// qu'une phrase type répétée sur toutes les fiches : la commune, les thèmes et le statut « fiche importée »
// sont déjà affichés à part (territoires, thèmes, bandeau de revendication).
export function describeLieu(lieu: any, agentName: string): string | null {
  const parts: string[] = [];
  if (fmt(lieu.resume)) parts.push(fmt(lieu.resume));
  const lines: [string, unknown][] = [
    ["Activités", lieu.activites], ["Publics", lieu.publics], ["Territoire", lieu.territoire],
    ["Projets", lieu.projets], ["Compétences", lieu.competences], ["Partenaires", lieu.partenaires],
    ["Besoins", lieu.besoins], ["Enjeux", lieu.enjeux],
  ];
  const detail = lines.filter(([, v]) => fmt(v)).map(([k, v]) => `${k} : ${fmt(v)}`);
  if (detail.length) parts.push(detail.join("\n"));
  if (!parts.length) return null;
  parts.push(`Source : ${agentName}.`);
  return parts.join("\n\n").slice(0, 4000);
}
