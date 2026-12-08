// Tâches, registre et résumé des quêtes reliées aux projets du site Trois-Tiers.
// Utilisé par guild-quest-sync, avec la clé du site seule.
//
// Process des chantiers du 8/12/2026 (remplace le 4/12) : une fois la quête activée, c'est elle qui fait foi.
// - tasks_push déménage : il crée les tâches qui ne sont pas encore dans la quête (repérées par leur origine, jamais
//   en double si l'appel est rejoué) et ne modifie ni ne supprime jamais une tâche qui y est déjà. Les changements
//   suivants passent par la validation du référent, au nom de la personne.
// - register_push ajoute : les parties prenantes ajoutées sur le site entrent dans la quête ; personne n'en est retiré,
//   aucun niveau n'est changé et aucune classe n'est imposée. Ce qui est fait sur CTG n'est jamais écrasé.
//   L'intention et la version du cadre acceptée sur le site entrent avec la personne ; pour qui est déjà inscrit,
//   l'intention ne remplit qu'une intention vide et la version ne fait que monter.
// - Une personne qui s'est retirée elle-même d'une quête n'y est jamais réinscrite.
// - changesSince ne lit que les quêtes que cette fonction a reliées aux projets du site, dans sa guilde. Chaque élément
//   porte le niveau à partir duquel il se lit (suivi, contributeur, equipe) : le site filtre son résumé avec.
import { questOf } from "./guild-quest-needs.ts";
import { SOURCE, SyncError } from "./guild-quest-sync.ts";

type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[0-9a-zA-Z_-]{1,120}$/;
export const STATUTS_TACHE = new Set(["BACKLOG", "TODO", "IN_PROGRESS", "DONE"]);
export const VISIBILITES = new Set(["interne", "ouverte"]);
export const NIVEAUX = new Set(["suivi", "contributeur", "equipe", "lead"]);
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const LIMITE = 500;

export interface TacheSite {
  id?: unknown; titre?: unknown; description?: unknown; statut?: unknown; visibilite?: unknown;
  sous_taches?: unknown; ordre?: unknown; echeance?: unknown; assignes?: unknown; supprime?: unknown;
  estimation_minutes?: unknown;
}

/** Les sous-tâches de la base (deux niveaux) deviennent des lignes de la tâche (un seul niveau sur CTG). */
export function taskDescription(description: unknown, sousTaches: unknown): string | null {
  const lignes = Array.isArray(sousTaches)
    ? sousTaches.slice(0, 50).map((s) => {
      const titre = typeof s === "string" ? s : (s as Row)?.titre;
      const faite = typeof s === "object" && (s as Row)?.faite === true;
      const t = txt(titre, 200);
      return t ? `- [${faite ? "x" : " "}] ${t}` : "";
    }).filter(Boolean)
    : [];
  return [txt(description, 4000), lignes.join("\n")].filter(Boolean).join("\n\n").slice(0, 6000) || null;
}

/** Personnes que le site peut assigner : inscrites au registre de la quête, ou membres de la guilde. */
async function assignables(admin: any, guildId: string, questId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data: reg } = await admin.from("quest_participants").select("user_id").eq("quest_id", questId).in("user_id", ids);
  const { data: mem } = await admin.from("guild_members").select("user_id").eq("guild_id", guildId).in("user_id", ids);
  return new Set([...(reg ?? []), ...(mem ?? [])].map((r: Row) => r.user_id));
}

/**
 * Déménage les tâches envoyées par le site dans la quête : une tâche absente est créée, reliée à son identifiant dans
 * la base (external_ref) ; une tâche déjà dans la quête n'est jamais modifiée ni supprimée (la quête fait foi).
 * `supprime` est ignoré pour la même raison.
 */
export async function pushTasks(admin: any, guildId: string, projetId: string, questId: string, liste: TacheSite[]) {
  await questOf(admin, guildId, projetId, questId);
  if (!Array.isArray(liste) || liste.length > 200) throw new SyncError("invalid_tasks", "liste de tâches attendue (200 au plus)");
  const out: Row[] = [];
  for (const t of liste) {
    const ref = txt(t?.id, 120);
    if (!REF.test(ref)) throw new SyncError("invalid_tasks", "identifiant de tâche de la base attendu");
    const { data: existante } = await admin.from("quest_subtasks").select("id")
      .eq("quest_id", questId).eq("external_source", SOURCE).eq("external_ref", ref).maybeSingle();
    if (existante) { out.push({ id: ref, subtask_id: existante.id, etat: "deja_dans_la_quete" }); continue; }
    if (t?.supprime === true) { out.push({ id: ref, subtask_id: null, etat: "ignoree" }); continue; }
    const titre = txt(t?.titre, 200);
    if (!titre) throw new SyncError("invalid_tasks", "titre de la tâche attendu");
    const statut = String(t?.statut ?? "TODO").toUpperCase();
    if (!STATUTS_TACHE.has(statut)) throw new SyncError("invalid_tasks", "statut inconnu (BACKLOG, TODO, IN_PROGRESS, DONE)");
    const visibilite = String(t?.visibilite ?? "");
    if (!VISIBILITES.has(visibilite)) throw new SyncError("invalid_tasks", "visibilite : interne ou ouverte");
    const echeance = typeof t?.echeance === "string" && /^\d{4}-\d{2}-\d{2}/.test(t.echeance) ? t.echeance.slice(0, 10) : null;
    const maj = new Date().toISOString();
    const ligne: Row = {
      quest_id: questId, external_source: SOURCE, external_ref: ref,
      title: titre, description: taskDescription(t?.description, t?.sous_taches), status: statut, visibility: visibilite,
      due_date: echeance, external_synced_at: maj,
    };
    if (Number.isInteger(t?.ordre)) ligne.order_index = t.ordre;
    if (Number.isInteger(t?.estimation_minutes) && (t.estimation_minutes as number) > 0) ligne.estimated_minutes = t.estimation_minutes;
    if (statut === "DONE") ligne.completed_at = maj;
    if (Array.isArray(t?.assignes)) {
      const demandes = [...new Set(t.assignes.filter((a: unknown) => typeof a === "string" && UUID.test(a)))] as string[];
      const ok = await assignables(admin, guildId, questId, demandes);
      const gardes = demandes.filter((a) => ok.has(a));
      ligne.assignee_user_ids = gardes;
      ligne.assignee_user_id = gardes[0] ?? null;
    }
    const { data: cree, error } = await admin.from("quest_subtasks").insert(ligne).select("id").single();
    if (error?.code === "23505") {
      // Créée en même temps par un autre appel : on renvoie la gagnante.
      const { data: g } = await admin.from("quest_subtasks").select("id")
        .eq("quest_id", questId).eq("external_source", SOURCE).eq("external_ref", ref).maybeSingle();
      out.push({ id: ref, subtask_id: g?.id ?? null, etat: "deja_dans_la_quete" });
      continue;
    }
    if (error || !cree) throw new SyncError("db", error?.message ?? "insert failed", 500);
    out.push({ id: ref, subtask_id: cree.id, etat: "creee" });
  }
  return { quest_id: questId, taches: out };
}

export interface PersonneSite {
  profil_id?: unknown; niveau?: unknown; fin?: unknown;
  intention?: unknown; cadre_version?: unknown; accepte_le?: unknown; cadre_accepte_le?: unknown;
}

/**
 * Ajoute au registre les parties prenantes venues du site, avec leur intention (300 caractères au plus) et la version
 * du cadre qu'elles ont acceptée sur le site. Personne n'est retiré ni changé de niveau. Pour qui est déjà inscrit :
 * l'intention ne remplit qu'une intention vide (jamais ce que la personne a écrit sur CTG) ; la version acceptée ne
 * fait que monter, jamais redescendre sous ce que la personne a accepté sur CTG.
 * Tout est vérifié avant d'écrire : une personne mal décrite refuse tout l'appel.
 */
export async function pushRegister(admin: any, guildId: string, projetId: string, questId: string,
  personnes: PersonneSite[] | undefined, _classe?: unknown, now = Date.now()) {
  await questOf(admin, guildId, projetId, questId);
  const liste = personnes ?? [];
  if (!Array.isArray(liste) || liste.length > 300) throw new SyncError("invalid_register", "liste de personnes attendue (300 au plus)");
  const { data: cadres } = await admin.from("quest_cadres").select("version").eq("quest_id", questId);
  const versions = new Set((cadres ?? []).map((c: Row) => c.version));
  const prevues = liste.map((p) => {
    const id = String(p?.profil_id ?? "");
    if (!UUID.test(id)) throw new SyncError("invalid_register", "profil_id attendu pour chaque personne");
    const niveau = p?.niveau ?? null;
    if (niveau !== null && !NIVEAUX.has(String(niveau))) throw new SyncError("invalid_register", "niveau : suivi, contributeur, equipe, lead ou null");
    let intention: string | null = null;
    if (p?.intention !== undefined && p?.intention !== null) {
      if (typeof p.intention !== "string" || p.intention.trim().length > 300) {
        throw new SyncError("invalid_register", "intention : une phrase de 300 caractères au plus");
      }
      intention = p.intention.trim() || null;
    }
    let cadre: number | null = null;
    let accepte: string | null = null;
    if (p?.cadre_version !== undefined && p?.cadre_version !== null) {
      if (!Number.isInteger(p.cadre_version) || !versions.has(p.cadre_version)) {
        throw new SyncError("invalid_register", "cadre_version : une version du cadre versé dans la quête", 422);
      }
      cadre = p.cadre_version as number;
      const brut = p?.accepte_le ?? p?.cadre_accepte_le;
      const t = typeof brut === "string" ? Date.parse(brut) : brut == null ? now : NaN;
      if (Number.isNaN(t) || t > now + 5 * 60_000) throw new SyncError("invalid_register", "accepte_le : date ISO passée");
      accepte = new Date(t).toISOString();
    }
    const fin = typeof p?.fin === "string" && !Number.isNaN(Date.parse(p.fin)) ? new Date(p.fin).toISOString() : null;
    return { id, niveau, intention, cadre, accepte, fin };
  });
  const ids = prevues.map((p) => p.id);
  const { data: retraits } = ids.length
    ? await admin.from("quest_register_optouts").select("user_id").eq("quest_id", questId).in("user_id", ids) : { data: [] };
  const retires = new Set((retraits ?? []).map((r: Row) => r.user_id));
  const { data: lignes } = ids.length
    ? await admin.from("quest_participants").select("user_id, intention, cadre_version").eq("quest_id", questId).in("user_id", ids) : { data: [] };
  const inscrites = new Map<string, Row>((lignes ?? []).map((l: Row) => [l.user_id, l]));
  const out: Row[] = [];
  for (const p of prevues) {
    const { id, niveau } = p;
    const ligne = inscrites.get(id);
    if (ligne) {
      const complete: Row = {};
      if (p.intention && !ligne.intention) complete.intention = p.intention;
      if (p.cadre && p.cadre > Number(ligne.cadre_version ?? 0)) { complete.cadre_version = p.cadre; complete.cadre_accepted_at = p.accepte; }
      if (Object.keys(complete).length) {
        const { error } = await admin.from("quest_participants").update(complete).eq("quest_id", questId).eq("user_id", id);
        if (error) throw new SyncError("db", error.message ?? "update failed", 500);
      }
      out.push({ profil_id: id, niveau, etat: "deja_inscrit", ...(Object.keys(complete).length ? { mis_a_jour: Object.keys(complete).filter((k) => k !== "cadre_accepted_at") } : {}) });
      continue;
    }
    if (niveau === null) { out.push({ profil_id: id, niveau: null, etat: "ignore" }); continue; }
    if (retires.has(id)) { out.push({ profil_id: id, niveau, etat: "retire_par_la_personne" }); continue; }
    const { data: lien } = await admin.rpc("guild_member_level", { _guild_id: guildId, _user_id: id });
    if (Number(lien ?? 0) < 1) { out.push({ profil_id: id, niveau, etat: "hors_guilde" }); continue; }
    const { error } = await admin.from("quest_participants").insert({
      quest_id: questId, user_id: id, access_level: niveau, ends_at: p.fin, status: "ACCEPTED",
      role: niveau === "lead" ? "LEAD" : "COLLABORATOR",
      intention: p.intention, cadre_version: p.cadre, cadre_accepted_at: p.accepte,
    });
    if (error && error.code !== "23505") throw new SyncError("db", error.message ?? "insert failed", 500);
    out.push({ profil_id: id, niveau, fin: p.fin, etat: "inscrit" });
  }
  return { quest_id: questId, personnes: out };
}

/** Identifiant d'une classe de la guilde, par son code (missions, projet_structurant, groupe_de_travail, socle…). */
export async function classId(admin: any, guildId: string, code: unknown): Promise<string> {
  const c = typeof code === "string" ? code.trim() : "";
  if (!/^[a-z0-9_]{2,40}$/.test(c)) throw new SyncError("invalid_class", "code de classe attendu");
  const { data } = await admin.from("guild_quest_classes").select("id, archived_at").eq("guild_id", guildId).eq("code", c).maybeSingle();
  if (!data || data.archived_at) throw new SyncError("invalid_class", `classe inconnue dans la guilde : ${c}`, 422);
  return data.id;
}

/** Date « depuis » acceptée : passée, et pas plus de 92 jours en arrière (un résumé, pas un export). */
export function parseSince(v: unknown, now = Date.now()): string {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  if (Number.isNaN(t) || t > now || t < now - 92 * 86400_000) throw new SyncError("invalid_since", "depuis : date ISO des 92 derniers jours");
  return new Date(t).toISOString();
}

const after = (d: unknown, depuis: string) => typeof d === "string" && Date.parse(d) > Date.parse(depuis);
const extrait = (s: unknown, n = 500) => (typeof s === "string" ? (s.length > n ? `${s.slice(0, n)}…` : s) : null);

/**
 * Ce qui a changé depuis une date, par quête reliée au site : tâches prises ou cochées sur CTG, heures déclarées,
 * décisions, nouvelles, messages et réponses. Jamais d'adresse e-mail. Chaque élément dit à partir de quel niveau il
 * se lit ; le site ne montre à chacun que ce que son niveau permet.
 */
export async function changesSince(admin: any, guildId: string, depuisBrut: unknown, projetId?: string, questId?: string) {
  const depuis = parseSince(depuisBrut);
  let liens: Row[];
  if (projetId || questId) {
    if (!projetId || !questId) throw new SyncError("invalid_scope", "projet_id et quest_id ensemble, ou aucun des deux");
    await questOf(admin, guildId, projetId, questId);
    liens = [{ quest_id: questId, external_id: projetId }];
  } else {
    const { data } = await admin.from("quest_external_links").select("quest_id, external_id").eq("source", SOURCE);
    liens = data ?? [];
  }
  const { data: quetes } = liens.length
    ? await admin.from("quests").select("id, title, status, guild_id, is_deleted, closed_at").in("id", liens.map((l) => l.quest_id))
    : { data: [] };
  const valides = (quetes ?? []).filter((q: Row) => q.guild_id === guildId && !q.is_deleted);
  const ids = valides.map((q: Row) => q.id);
  if (!ids.length) return { depuis, quetes: [] };

  const { data: taches } = await admin.from("quest_subtasks")
    .select("id, quest_id, external_ref, title, status, visibility, assignee_user_ids, completed_at, completed_by_user_id, updated_at, external_synced_at")
    .in("quest_id", ids).gt("updated_at", depuis);
  const tachesMod = (taches ?? []).filter((t: Row) => (!t.external_synced_at || Date.parse(t.updated_at) > Date.parse(t.external_synced_at)));

  const { data: heures } = await admin.from("contribution_logs")
    .select("id, quest_id, subtask_id, user_id, hours_logged, status, title, created_at").in("quest_id", ids).gt("created_at", depuis);
  const heuresMod = (heures ?? []).filter((h: Row) => Number(h.hours_logged ?? 0) > 0);
  const sansRef = [...new Set(heuresMod.map((h: Row) => h.subtask_id).filter(Boolean))] as string[];
  const { data: tachesHeures } = sansRef.length
    ? await admin.from("quest_subtasks").select("id, external_ref").in("id", sansRef) : { data: [] };
  const refs = new Map([...(tachesHeures ?? []), ...(taches ?? [])].map((t: Row) => [t.id, t.external_ref ?? null]));

  const { data: decisions } = await admin.from("decision_polls")
    .select("id, entity_id, question, status, closes_at, outcome_summary, created_by, created_at, updated_at")
    .eq("entity_type", "QUEST").in("entity_id", ids);
  const decisionsMod = (decisions ?? []).filter((d: Row) => after(d.created_at, depuis) || after(d.updated_at, depuis));

  const { data: nouvelles } = await admin.from("quest_updates")
    .select("id, quest_id, author_id, title, visibility, is_draft, is_deleted, created_at").in("quest_id", ids).gt("created_at", depuis);
  const nouvellesMod = (nouvelles ?? []).filter((n: Row) => !n.is_draft && !n.is_deleted);

  const { data: messages } = await admin.from("feed_posts")
    .select("id, context_id, context_type, author_user_id, content, room_id, visibility, is_deleted, created_at")
    .in("context_type", ["QUEST", "QUEST_DISCUSSION"]).in("context_id", ids).gt("created_at", depuis);
  const messagesMod = (messages ?? []).filter((m: Row) => !m.is_deleted);
  // Réponses récentes, y compris à des messages plus anciens : on retrouve la quête de chaque message répondu.
  const { data: reponses } = await admin.from("comments").select("id, target_id, author_id, content, is_deleted, created_at")
    .eq("target_type", "FEED_POST").gt("created_at", depuis);
  const repondus = [...new Set((reponses ?? []).filter((c: Row) => !c.is_deleted && UUID.test(String(c.target_id))).map((c: Row) => c.target_id))] as string[];
  const { data: messagesRepondus } = repondus.length
    ? await admin.from("feed_posts").select("id, context_id, context_type, is_deleted").in("id", repondus) : { data: [] };
  const questeDuMessage = new Map((messagesRepondus ?? [])
    .filter((m: Row) => !m.is_deleted && ["QUEST", "QUEST_DISCUSSION"].includes(String(m.context_type).toUpperCase()) && ids.includes(m.context_id))
    .map((m: Row) => [m.id, m.context_id]));
  const reponsesMod = (reponses ?? []).filter((c: Row) => !c.is_deleted && questeDuMessage.has(c.target_id));

  const personnes = new Set<string>();
  for (const t of tachesMod) { (t.assignee_user_ids ?? []).forEach((a: string) => personnes.add(a)); if (t.completed_by_user_id) personnes.add(t.completed_by_user_id); }
  heuresMod.forEach((h: Row) => personnes.add(h.user_id));
  messagesMod.forEach((m: Row) => personnes.add(m.author_user_id));
  reponsesMod.forEach((c: Row) => personnes.add(c.author_id));
  nouvellesMod.forEach((n: Row) => personnes.add(n.author_id));
  const { data: profils } = personnes.size
    ? await admin.from("profiles").select("user_id, name").in("user_id", [...personnes].filter(Boolean)) : { data: [] };
  const nom = new Map<string, string | null>((profils ?? []).map((p: Row) => [p.user_id, p.name ?? null]));
  const qui = (id: string | null | undefined) => (id ? { profil_id: id, nom: nom.get(id) ?? null } : null);
  const borne = (xs: Row[]): Row[] => xs.slice(0, LIMITE);

  return {
    depuis,
    quetes: valides.map((q: Row) => {
      const tq = tachesMod.filter((t: Row) => t.quest_id === q.id);
      const hq = heuresMod.filter((h: Row) => h.quest_id === q.id);
      const dq = decisionsMod.filter((d: Row) => d.entity_id === q.id);
      const nq = nouvellesMod.filter((n: Row) => n.quest_id === q.id);
      const mq = messagesMod.filter((m: Row) => m.context_id === q.id);
      const rq = reponsesMod.filter((c: Row) => questeDuMessage.get(c.target_id) === q.id);
      const tronque = [tq, hq, dq, nq, mq, rq].some((xs) => xs.length > LIMITE);
      return {
        quest_id: q.id,
        projet_id: liens.find((l) => l.quest_id === q.id)?.external_id ?? null,
        titre: q.title, statut: q.status, close_le: q.closed_at ?? null,
        taches: borne(tq).map((t: Row) => ({
          subtask_id: t.id, id: t.external_ref ?? null, titre: t.title, statut: t.status,
          visibilite: t.visibility ?? null, niveau: t.visibility === "ouverte" ? "suivi" : "equipe",
          assignes: (t.assignee_user_ids ?? []).map(qui), cochee_par: qui(t.completed_by_user_id),
          cochee_le: t.completed_at ?? null, maj_le: t.updated_at,
        })),
        heures: borne(hq).map((h: Row) => ({
          id: h.id, tache: h.subtask_id ? (refs.get(h.subtask_id) ?? null) : null, subtask_id: h.subtask_id ?? null,
          personne: qui(h.user_id), heures: Number(h.hours_logged), statut: h.status, titre: h.title ?? null,
          declare_le: h.created_at, niveau: "contributeur",
        })),
        decisions: borne(dq).map((d: Row) => ({
          id: d.id, question: d.question, statut: d.status, cloture_le: d.closes_at ?? null,
          resultat: d.outcome_summary ?? null, creee_le: d.created_at, niveau: "contributeur",
        })),
        nouvelles: borne(nq).map((n: Row) => ({
          id: n.id, titre: n.title, auteur: qui(n.author_id), publiee_le: n.created_at,
          niveau: String(n.visibility ?? "").toUpperCase() === "PUBLIC" ? "suivi" : "contributeur",
        })),
        messages: borne(mq).map((m: Row) => ({
          id: m.id, auteur: qui(m.author_user_id), extrait: extrait(m.content), salon_id: m.room_id ?? null,
          ecrit_le: m.created_at, niveau: String(m.visibility ?? "").toLowerCase() === "admins" ? "lead" : "contributeur",
        })),
        reponses: borne(rq).map((c: Row) => ({
          id: c.id, message_id: c.target_id, auteur: qui(c.author_id), extrait: extrait(c.content),
          ecrite_le: c.created_at, niveau: "contributeur",
        })),
        tronque,
      };
    }),
  };
}
