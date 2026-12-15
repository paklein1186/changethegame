/**
 * Les pods sont masqués partout (décision de PA du 2026-12-15) : leurs données restent, mais plus aucun écran ne les
 * montre ni n'en crée. Une ancienne adresse `/pods/…` (lien partagé, notification envoyée) mène à la quête du pod
 * quand il en avait une, sinon à « Mon espace ».
 */
export const POD_FALLBACK_PATH = "/work";

/** Identifiant de pod lu dans une adresse `/pods/<id>` ou `/pods/<id>/settings` ; null pour `/pods` seul. */
export function podIdFromPath(pathname: string): string | null {
  const m = /^\/pods\/([^/?#]+)/.exec(pathname);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Où envoyer une ancienne adresse de pod, selon la quête liée au pod (si on la connaît). */
export function podRedirectTarget(questId: string | null | undefined): string {
  return questId ? `/quests/${questId}` : POD_FALLBACK_PATH;
}

/** Vrai pour un type d'entité ou de contexte de pod (« pod », « POD »), quelle que soit la casse. */
export function isPodType(type: string | null | undefined): boolean {
  return (type ?? "").toLowerCase() === "pod";
}

/** Vrai pour une ligne d'activité liée à un pod (« a rejoint le pod », cible pod) : les fils ne la montrent plus. */
export function isPodActivity(row: { action_type?: string | null; target_type?: string | null }): boolean {
  return row.action_type === "pod_joined" || isPodType(row.target_type);
}
