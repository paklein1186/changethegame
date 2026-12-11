import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { changesSince, parseSince, pushRegister, pushTasks, taskDescription } from "./guild-quest-tasks.ts";
import { SOURCE, SyncError } from "./guild-quest-sync.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const G = "4964c699-4684-43a9-b508-cee21c77e24e";
const P = "2cf01a9b-a263-440d-b877-8dc91dad79f7";
const Q = "aaaaaaaa-0000-0000-0000-000000000001";
const AUTRE_Q = "aaaaaaaa-0000-0000-0000-000000000002";
const CREATEUR = "00000000-0000-0000-0000-0000000000c1";
const MEMBRE = "00000000-0000-0000-0000-0000000000d1";
const PARTI = "00000000-0000-0000-0000-0000000000d2";
const DEHORS = "00000000-0000-0000-0000-0000000000e9";
const il_y_a = (jours: number) => new Date(Date.now() - jours * 86400_000).toISOString();

const base = () => {
  const a = fakeAdmin({
    quests: [{ id: Q, guild_id: G, is_deleted: false, created_by_user_id: CREATEUR, title: "Mission", status: "OPEN" },
             { id: AUTRE_Q, guild_id: "autre-guilde", is_deleted: false, title: "Ailleurs" }],
    quest_external_links: [{ quest_id: Q, source: SOURCE, external_id: P }, { quest_id: AUTRE_Q, source: SOURCE, external_id: "p-ailleurs" }],
    quest_subtasks: [],
    quest_participants: [{ quest_id: Q, user_id: CREATEUR, role: "OWNER", status: "ACTIVE" }],
    quest_register_optouts: [{ quest_id: Q, user_id: PARTI }],
    guild_members: [{ guild_id: G, user_id: MEMBRE }, { guild_id: G, user_id: PARTI }],
    guild_quest_classes: [{ id: "classe-missions", guild_id: G, code: "missions", archived_at: null }],
    contribution_logs: [], decision_polls: [], quest_updates: [], feed_posts: [], comments: [],
    profiles: [{ user_id: MEMBRE, name: "Camille", email: "camille@ex.org" }],
  }, { quest_subtasks: ["quest_id", "external_source", "external_ref"], quest_participants: ["quest_id", "user_id"] });
  // Niveau dans la guilde : membres connus seulement.
  a.rpc = (name: string, args: any) => Promise.resolve({
    data: name === "guild_member_level" ? (a.tables.guild_members.some((m: any) => m.user_id === args._user_id) ? 2 : 0) : null, error: null,
  });
  return a;
};

Deno.test("sous-tâches de la base : lignes de la tâche", () => {
  assertEquals(taskDescription("Préparer", ["Salle", { titre: "Affiche", faite: true }, ""]), "Préparer\n\n- [ ] Salle\n- [x] Affiche");
  assertEquals(taskDescription("", []), null);
});

Deno.test("tâches : déménagées une fois, jamais modifiées ensuite (la quête fait foi)", async () => {
  const a = base();
  const r = await pushTasks(a, G, P, Q, [
    { id: "t1", titre: "Ouvrir la salle", visibilite: "ouverte", estimation_minutes: 90, assignes: [DEHORS, MEMBRE] },
    { id: "t2", titre: "Budget", visibilite: "interne", statut: "DONE" },
  ]);
  assertEquals(r.taches.map((t: any) => t.etat), ["creee", "creee"]);
  assertEquals(a.tables.quest_subtasks.length, 2);
  const t1 = a.tables.quest_subtasks.find((t: any) => t.external_ref === "t1")!;
  assertEquals([t1.visibility, t1.status, t1.external_source, t1.estimated_minutes, t1.assignee_user_ids],
    ["ouverte", "TODO", SOURCE, 90, [MEMBRE]]);
  assert(a.tables.quest_subtasks.find((t: any) => t.external_ref === "t2")!.completed_at);
  // Cochée et prise sur CTG : un nouvel envoi de la base ne l'écrase pas, ne la duplique pas.
  t1.status = "DONE"; t1.assignee_user_ids = [CREATEUR];
  const r2 = await pushTasks(a, G, P, Q, [{ id: "t1", titre: "Ouvrir la grande salle", visibilite: "ouverte", statut: "TODO", assignes: [] }]);
  assertEquals(r2.taches[0].etat, "deja_dans_la_quete");
  assertEquals([a.tables.quest_subtasks.length, t1.title, t1.status, t1.assignee_user_ids], [2, "Ouvrir la salle", "DONE", [CREATEUR]]);
});

Deno.test("tâches : visibilité et statut obligatoires et connus ; quête d'un autre projet refusée", async () => {
  await assertRejects(() => pushTasks(base(), G, P, Q, [{ id: "t1", titre: "X" }]), SyncError);
  await assertRejects(() => pushTasks(base(), G, P, Q, [{ id: "t1", titre: "X", visibilite: "ouverte", statut: "FINI" }]), SyncError);
  await assertRejects(() => pushTasks(base(), G, P, AUTRE_Q, [{ id: "t1", titre: "X", visibilite: "ouverte" }]), SyncError);
});

Deno.test("tâches : une demande de suppression ne retire rien de la quête", async () => {
  const a = base();
  await pushTasks(a, G, P, Q, [{ id: "t1", titre: "A", visibilite: "ouverte" }]);
  const r = await pushTasks(a, G, P, Q, [{ id: "t1", supprime: true }, { id: "t9", supprime: true }]);
  assertEquals(r.taches.map((t: any) => t.etat), ["deja_dans_la_quete", "ignoree"]);
  assertEquals(a.tables.quest_subtasks.map((t: any) => t.external_ref), ["t1"]);
});

Deno.test("registre : ajout seul ; jamais qui s'est retiré ni qui est hors de la guilde ; aucune classe imposée", async () => {
  const a = base();
  const r = await pushRegister(a, G, P, Q, [
    { profil_id: MEMBRE, niveau: "contributeur", fin: "2027-06-30" },
    { profil_id: PARTI, niveau: "equipe" },
    { profil_id: DEHORS, niveau: "suivi" },
    { profil_id: CREATEUR, niveau: "suivi" },
  ], "missions");
  assertEquals(r.personnes.map((p: any) => p.etat), ["inscrit", "retire_par_la_personne", "hors_guilde", "deja_inscrit"]);
  const m = a.tables.quest_participants.find((p: any) => p.user_id === MEMBRE)!;
  assertEquals([m.access_level, m.role, m.status, m.ends_at.slice(0, 10)], ["contributeur", "COLLABORATOR", "ACCEPTED", "2027-06-30"]);
  const c = a.tables.quest_participants.find((p: any) => p.user_id === CREATEUR)!;
  assertEquals([c.role, c.access_level], ["OWNER", undefined]);
  assert(!a.tables.quest_participants.some((p: any) => p.user_id === PARTI || p.user_id === DEHORS));
  assertEquals(a.tables.quests.find((q: any) => q.id === Q)!.class_id, undefined);
  // Niveau changé sur CTG : la base ne le baisse pas ; niveau null : personne n'est retiré.
  m.access_level = "equipe";
  const r2 = await pushRegister(a, G, P, Q, [{ profil_id: MEMBRE, niveau: "suivi" }, { profil_id: CREATEUR, niveau: null }]);
  assertEquals(r2.personnes.map((p: any) => p.etat), ["deja_inscrit", "deja_inscrit"]);
  assertEquals([m.access_level, a.tables.quest_participants.length], ["equipe", 2]);
  await assertRejects(() => pushRegister(a, G, P, Q, [{ profil_id: MEMBRE, niveau: "admin" }]), SyncError);
});

Deno.test("registre : intention et cadre accepté sur le site entrent avec la personne, sans écraser CTG", async () => {
  const a = base();
  a.tables.quest_cadres = [{ quest_id: Q, version: 2, source: "site" }];
  const r = await pushRegister(a, G, P, Q, [
    { profil_id: MEMBRE, niveau: "contributeur", intention: "  Je tiens la cartographie  ", cadre_version: 2, accepte_le: "2026-12-07T09:00:00Z" },
    { profil_id: CREATEUR, niveau: null, intention: "Je coordonne", cadre_version: 2 },
  ]);
  assertEquals(r.personnes.map((p: any) => p.etat), ["inscrit", "deja_inscrit"]);
  assertEquals(r.personnes[1].mis_a_jour, ["intention", "cadre_version"]);
  const m = a.tables.quest_participants.find((p: any) => p.user_id === MEMBRE)!;
  assertEquals([m.intention, m.cadre_version, m.cadre_accepted_at], ["Je tiens la cartographie", 2, "2026-12-07T09:00:00.000Z"]);
  // Changée sur CTG par la personne : un nouvel envoi du site ne la remplace pas.
  m.intention = "Écrite sur CTG";
  const r2 = await pushRegister(a, G, P, Q, [{ profil_id: MEMBRE, niveau: "contributeur", intention: "Ancienne", cadre_version: 2 }]);
  assertEquals([r2.personnes[0].mis_a_jour, m.intention], [undefined, "Écrite sur CTG"]);
  // Version : monte seulement (v3 publiée sur CTG et acceptée là-bas ; le site renvoie v2 : rien ne change).
  a.tables.quest_cadres.push({ quest_id: Q, version: 3, source: "ctg" });
  m.cadre_version = 3;
  const r3 = await pushRegister(a, G, P, Q, [{ profil_id: MEMBRE, niveau: "contributeur", cadre_version: 2 }]);
  assertEquals([r3.personnes[0].mis_a_jour, m.cadre_version], [undefined, 3]);
  // Tout est vérifié avant d'écrire : intention trop longue ou version inconnue refusent l'appel entier.
  const NOUVELLE = "00000000-0000-0000-0000-0000000000d3";
  a.tables.guild_members.push({ guild_id: G, user_id: NOUVELLE });
  const avant = a.tables.quest_participants.length;
  await assertRejects(() => pushRegister(a, G, P, Q, [
    { profil_id: NOUVELLE, niveau: "contributeur" }, { profil_id: DEHORS, niveau: "suivi", intention: "x".repeat(301) },
  ]), SyncError);
  await assertRejects(() => pushRegister(a, G, P, Q, [{ profil_id: MEMBRE, niveau: "contributeur", cadre_version: 9 }]), SyncError);
  assertEquals(a.tables.quest_participants.length, avant);
});

Deno.test("depuis : passé, 92 jours au plus", () => {
  assertThrows(() => parseSince("demain"), SyncError);
  assertThrows(() => parseSince(il_y_a(-1)), SyncError);
  assertThrows(() => parseSince(il_y_a(100)), SyncError);
  assertEquals(parseSince("2026-12-01T00:00:00Z", Date.parse("2026-12-04T00:00:00Z")), "2026-12-01T00:00:00.000Z");
});

Deno.test("ce qui a changé : quêtes reliées de la guilde seulement, sans ce que le site a lui-même écrit", async () => {
  const a = base();
  const depuis = il_y_a(7);
  const synchro = il_y_a(3);
  a.tables.quest_subtasks.push(
    { id: "s1", quest_id: Q, external_ref: "t1", title: "Prise sur CTG", status: "IN_PROGRESS", visibility: "ouverte",
      assignee_user_ids: [MEMBRE], updated_at: il_y_a(1), external_synced_at: synchro },
    { id: "s2", quest_id: Q, external_ref: "t2", title: "Écrite par le site", status: "TODO", visibility: "interne",
      assignee_user_ids: [], updated_at: synchro, external_synced_at: synchro },
    { id: "s3", quest_id: Q, external_ref: "t3", title: "Ancienne", status: "DONE", visibility: "interne", updated_at: il_y_a(20) },
    { id: "s4", quest_id: AUTRE_Q, title: "Ailleurs", status: "DONE", updated_at: il_y_a(1) },
  );
  a.tables.contribution_logs.push({ id: "h1", quest_id: Q, subtask_id: "s3", user_id: MEMBRE, hours_logged: 3, status: "pending", created_at: il_y_a(2) });
  a.tables.feed_posts.push(
    { id: "11111111-0000-0000-0000-000000000001", context_type: "QUEST", context_id: Q, author_user_id: MEMBRE, content: "Bonjour", is_deleted: false, created_at: il_y_a(20) },
    { id: "11111111-0000-0000-0000-000000000002", context_type: "QUEST_DISCUSSION", context_id: Q, author_user_id: MEMBRE, content: "Réunion lundi", visibility: "admins", is_deleted: false, created_at: il_y_a(1) },
    { id: "11111111-0000-0000-0000-000000000003", context_type: "QUEST", context_id: AUTRE_Q, author_user_id: MEMBRE, content: "Ailleurs", is_deleted: false, created_at: il_y_a(1) },
  );
  a.tables.comments.push(
    { id: "c1", target_type: "FEED_POST", target_id: "11111111-0000-0000-0000-000000000001", author_id: MEMBRE, content: "Réponse", is_deleted: false, created_at: il_y_a(1) },
    { id: "c2", target_type: "FEED_POST", target_id: "11111111-0000-0000-0000-000000000003", author_id: MEMBRE, content: "Ailleurs", is_deleted: false, created_at: il_y_a(1) },
  );
  a.tables.quest_updates.push({ id: "n1", quest_id: Q, author_id: CREATEUR, title: "Étape franchie", visibility: "PUBLIC", is_draft: false, is_deleted: false, created_at: il_y_a(1) });
  a.tables.decision_polls.push({ id: "d1", entity_type: "QUEST", entity_id: Q, question: "Quel lieu ?", status: "OPEN", created_at: il_y_a(1), updated_at: il_y_a(1) });

  const r = await changesSince(a, G, depuis);
  assertEquals(r.quetes.map((q: any) => q.quest_id), [Q]);
  const q = r.quetes[0];
  assertEquals(q.projet_id, P);
  assertEquals(q.taches.map((t: any) => [t.id, t.niveau]), [["t1", "suivi"]]);
  assertEquals(q.taches[0].assignes, [{ profil_id: MEMBRE, nom: "Camille" }]);
  assertEquals(q.heures.map((h: any) => [h.tache, h.heures, h.niveau]), [["t3", 3, "contributeur"]]);
  assertEquals(q.messages.map((m: any) => [m.extrait, m.niveau]), [["Réunion lundi", "lead"]]);
  assertEquals(q.reponses.map((c: any) => c.message_id), ["11111111-0000-0000-0000-000000000001"]);
  assertEquals(q.nouvelles.map((n: any) => n.niveau), ["suivi"]);
  assertEquals(q.decisions.map((d: any) => d.question), ["Quel lieu ?"]);
  assert(!JSON.stringify(r).includes("camille@ex.org"));
  await assertRejects(() => changesSince(a, G, depuis, P, AUTRE_Q), SyncError);
});
