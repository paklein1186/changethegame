/**
 * Personnes qui peuvent signer le contrat d'une quête : ses membres actifs, contributeur et plus au registre.
 * Le suivi ne voit que la face de la quête et la base refuse de l'ajouter comme signataire ; l'envoyer ferait
 * échouer tout l'envoi. Une ligne d'avant le registre (sans niveau) compte, comme dans la base.
 */
type ParticipantLike = { user_id?: string | null; status?: string | null; access_level?: string | null; ends_at?: string | null };

const ACTIVE = new Set(["ACCEPTED", "ACTIVE", "APPROVED", "COMPLETED"]);

export function contractSignatoryIds(rows: ParticipantLike[] | null | undefined, now: number = Date.now()): string[] {
  const ids = new Set<string>();
  for (const r of rows ?? []) {
    if (!r.user_id || !ACTIVE.has(String(r.status ?? "ACTIVE").toUpperCase())) continue;
    if (r.access_level === "suivi") continue;
    if (r.ends_at && Date.parse(r.ends_at) <= now) continue;
    ids.add(r.user_id);
  }
  return [...ids];
}
