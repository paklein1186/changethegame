// Perméabilité Trois-Tiers ↔ ChangeTheGame, étape 2 (décision de PA du 2026-12-04) : le site envoie, sur une quête
// reliée à un de ses projets, la classe de la quête, ses tâches (internes ou ouvertes) et son registre de personnes.
// La base Trois-Tiers reste maîtresse : ce qu'elle envoie l'emporte, avec trois exceptions tant que le retour (étape 3)
// n'existe pas, pour ne rien perdre de ce qui s'est passé ici :
//   - une tâche cochée ici (DONE) le reste, sauf si le site la renvoie elle-même faite ;
//   - les personnes qui ont pris une tâche ici restent assignées, en plus de celles du site ;
//   - une personne de la quête arrivée ici (sans niveau au registre) n'est jamais rétrogradée par le site.
// Visibilité des tâches : appliquée par la base (politique « Quest access: subtasks », can_read_quest_task).
import { linkedQuest, SOURCE, SyncError } from "./guild-quest-sync.ts";

type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[0-9A-Za-z_:.-]{1,120}$/;
export const NIVEAUX = ["suivi", "contributeur", "equipe", "lead"] as const;
const RANG: Record<string, number> = { suivi: 2, contributeur: 3, equipe: 4, lead: 5 };
// Statuts de la base Trois-Tiers → statuts des sous-tâches de CTG.
const STATUTS: Record<string, string> = { a_faire: "TODO", en_cours: "IN_PROGRESS", fait: "DONE", bloque: "TODO" };
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** La quête est celle reliée à ce projet, dans la guilde, non supprimée. */
export async function linkedQuestRow(admin: any, guildId: string, projetId: string, questId: string) {
  if ((await linkedQuest(admin, projetId)) !== questId) throw new SyncError("not_linked", "quête non reliée à ce projet", 409);
  const { data: q } = await admin.from("quests").select("id, guild_id, is_deleted").eq("id", questId).maybeSingle();
  if (!q || q.is_deleted) throw new SyncError("gone", "quête supprimée", 410);
  if (q.guild_id !== guildId) throw new SyncError("forbidden", "quête hors de la guilde", 403);
  return q;
}

/** Classe de la quête (code de la guilde) ; null la retire. Une classe archivée ou inconnue est refusée. */
export async function setQuestClass(admin: any, guildId: string, projetId: string, questId: string, code: unknown) {
  await linkedQuestRow(admin, guildId, projetId, questId);
  let classId: string | null = null;
  if (code !== null && code !== undefined && code !== "") {
    const { data: c } = await admin.from("guild_quest_classes").select("id, archived_at")
      .eq("guild_id", guildId).eq("code", String(code)).maybeSingle();
    if (!c || c.archived_at) throw new SyncError("unknown_class", `classe inconnue : ${String(code)}`, 422);
    classId = c.id;
  }
  await admin.from("quests").update({ class_id: classId }).eq("id", questId);
  return { quest_id: questId, class_id: classId };
}

export interface TacheSite {
  ref?: unknown; titre?: unknown; visibilite?: unknown; statut?: unknown; echeance?: unknown; ordre?: unknown;
  responsables?: unknown;
}

/** Valide une tâche du site ; ne garde que titre, visibilité, statut, échéance, ordre et responsables. */
export function taskFields(t: TacheSite) {
  const ref = txt(t?.ref, 120);
  if (!REF.test(ref)) throw new SyncError("invalid_tasks", "référence de tâche attendue");
  const titre = txt(t?.titre, 300);
  if (!titre) throw new SyncError("invalid_tasks", "titre de tâche attendu");
  const visibilite = t?.visibilite === "ouverte" ? "ouverte" : t?.visibilite === "interne" ? "interne" : null;
  if (!visibilite) throw new SyncError("invalid_tasks", "visibilité interne ou ouverte attendue");
  const statut = STATUTS[String(t?.statut ?? "a_faire")] ?? "TODO";
  const echeance = typeof t?.echeance === "string" && /^\d{4}-\d{2}-\d{2}/.test(t.echeance) ? t.echeance.slice(0, 10) : null;
  const ordre = Number.isInteger(t?.ordre) ? Math.max(0, Math.min(100000, t.ordre as number)) : 0;
  const responsables = Array.isArray(t?.responsables)
    ? [...new Set((t.responsables as unknown[]).filter((u): u is string => typeof u === "string" && UUID.test(u)))].slice(0, 20)
    : [];
  return { ref, titre, visibilite, statut, echeance, ordre, responsables };
}

/**
 * Écrit toutes les tâches d'un projet sur sa quête (la liste est complète : une tâche du site absente est retirée).
 * Les tâches nées sur CTG (sans référence externe) ne sont jamais touchées.
 */
export async function pushTasks(admin: any, guildId: string, projetId: string, questId: string, liste: unknown) {
  await linkedQuestRow(admin, guildId, projetId, questId);
  if (!Array.isArray(liste) || liste.length > 500) throw new SyncError("invalid_tasks", "liste de tâches attendue (500 au plus)");
  const taches = liste.map((t) => taskFields(t as TacheSite));
  if (new Set(taches.map((t) => t.ref)).size !== taches.length) throw new SyncError("invalid_tasks", "référence de tâche en double");
  const { data: existantes } = await admin.from("quest_subtasks")
    .select("id, external_ref, status, assignee_user_ids, assignee_user_id")
    .eq("quest_id", questId).eq("external_source", SOURCE);
  const parRef = new Map<string, Row>(((existantes ?? []) as Row[]).filter((s) => s.external_ref).map((s) => [s.external_ref, s]));
  let creees = 0, maj = 0, retirees = 0;
  const out: Row[] = [];
  for (const t of taches) {
    const s = parRef.get(t.ref);
    const commun = { title: t.titre, visibility: t.visibilite, due_date: t.echeance, order_index: t.ordre };
    if (!s) {
      const { data: n, error } = await admin.from("quest_subtasks").insert({
        ...commun, quest_id: questId, status: t.statut, external_source: SOURCE, external_ref: t.ref,
        assignee_user_ids: t.responsables, assignee_user_id: t.responsables[0] ?? null,
      }).select("id").single();
      if (error || !n) throw new SyncError("db", error?.message ?? "insert failed", 500);
      creees++;
      out.push({ ref: t.ref, subtask_id: n.id, statut: t.statut });
      continue;
    }
    // Cochée ici : reste faite tant que l'étape 3 ne l'a pas ramenée dans la base.
    const statut = t.statut === "DONE" || s.status !== "DONE" ? t.statut : "DONE";
    const ici = ((s.assignee_user_ids ?? []) as string[]).filter((u) => !t.responsables.includes(u));
    const assignes = [...t.responsables, ...ici];
    await admin.from("quest_subtasks").update({
      ...commun, status: statut, assignee_user_ids: assignes, assignee_user_id: assignes[0] ?? null,
      updated_at: new Date().toISOString(),
    }).eq("id", s.id);
    maj++;
    out.push({ ref: t.ref, subtask_id: s.id, statut });
  }
  const gardees = new Set(taches.map((t) => t.ref));
  for (const [ref, s] of parRef) {
    if (gardees.has(ref)) continue;
    // Les heures déjà déclarées restent (contribution_logs.subtask_id passe à vide).
    await admin.from("quest_subtasks").delete().eq("id", s.id);
    retirees++;
  }
  return { quest_id: questId, creees, maj, retirees, taches: out };
}

export interface EntreeRegistre { user_id?: unknown; niveau?: unknown; fin?: unknown }

/**
 * Écrit le registre envoyé par le site : niveaux suivi, contributeur, équipe, lead, avec date de fin ;
 * `retires` : personnes que le site avait envoyées et qui n'y sont plus. Seules des personnes qui ont un compte.
 */
export async function pushRegister(admin: any, guildId: string, projetId: string, questId: string, entrees: unknown, retires: unknown = []) {
  await linkedQuestRow(admin, guildId, projetId, questId);
  if (!Array.isArray(entrees) || entrees.length > 500 || !Array.isArray(retires) || retires.length > 500) {
    throw new SyncError("invalid_register", "registre attendu (500 personnes au plus)");
  }
  const liste = (entrees as EntreeRegistre[]).map((e) => {
    const user = String(e?.user_id ?? "");
    const niveau = String(e?.niveau ?? "");
    if (!UUID.test(user) || !(niveau in RANG)) throw new SyncError("invalid_register", "personne ou niveau inconnu");
    const fin = typeof e?.fin === "string" && !Number.isNaN(Date.parse(e.fin)) ? new Date(e.fin).toISOString() : null;
    return { user, niveau, fin };
  });
  const ids = liste.map((e) => e.user);
  const { data: comptes } = ids.length ? await admin.from("profiles").select("id").in("id", ids) : { data: [] };
  const connus = new Set(((comptes ?? []) as Row[]).map((p) => p.id));
  const { data: deja } = await admin.from("quest_participants").select("id, user_id, access_level, role").eq("quest_id", questId);
  const parUser = new Map<string, Row>(((deja ?? []) as Row[]).map((p) => [p.user_id, p]));
  let ecrits = 0, gardes = 0, inconnus = 0, retire = 0;
  for (const e of liste) {
    if (!connus.has(e.user)) { inconnus++; continue; }
    const p = parUser.get(e.user);
    if (!p) {
      await admin.from("quest_participants").insert({
        quest_id: questId, user_id: e.user, role: "COLLABORATOR", status: "ACCEPTED", access_level: e.niveau, ends_at: e.fin,
      });
      ecrits++;
      continue;
    }
    // Arrivée ici sans niveau (équipe, ou lead pour un rôle d'administration) : jamais rétrogradée par le site.
    const rangIci = p.access_level ? RANG[p.access_level] : (["ADMIN", "OWNER", "HOST", "CO_HOST"].includes(String(p.role ?? "").toUpperCase()) ? 5 : 4);
    if (!p.access_level && RANG[e.niveau] <= rangIci) { gardes++; continue; }
    await admin.from("quest_participants").update({ access_level: e.niveau, ends_at: e.fin }).eq("id", p.id);
    ecrits++;
  }
  const envoyes = new Set(ids);
  for (const u of retires as unknown[]) {
    if (typeof u !== "string" || !UUID.test(u) || envoyes.has(u)) continue;
    const p = parUser.get(u);
    // Seulement une personne que le site avait inscrite (avec un niveau) ; pas quelqu'un arrivé ici.
    if (!p || !p.access_level) continue;
    await admin.from("quest_participants").delete().eq("id", p.id);
    retire++;
  }
  return { quest_id: questId, ecrits, gardes, inconnus, retires: retire };
}
