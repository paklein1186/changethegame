import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { pushRegister, pushTasks, setQuestClass, taskFields } from "./guild-quest-tasks.ts";
import { SyncError } from "./guild-quest-sync.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const G = "4964c699-4684-43a9-b508-cee21c77e24e";
const P = "2cf01a9b-a263-440d-b877-8dc91dad79f7";
const Q = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const base = (extra: Record<string, any[]> = {}) => fakeAdmin({
  quests: [{ id: Q, guild_id: G, is_deleted: false, class_id: null }, { id: "autre", guild_id: G, is_deleted: false }],
  quest_external_links: [{ quest_id: Q, source: "trois-tiers", external_id: P }],
  guild_quest_classes: [{ id: "c-mis", guild_id: G, code: "missions", archived_at: null },
                        { id: "c-old", guild_id: G, code: "ancienne", archived_at: "2026-12-01" }],
  profiles: [{ id: A }, { id: B }, { id: C }],
  quest_subtasks: [{ id: "s-ctg", quest_id: Q, title: "Née sur CTG", status: "TODO", external_source: null, external_ref: null }],
  quest_participants: [],
  ...extra,
});
const t = (o: Record<string, unknown> = {}) => ({ ref: "t1", titre: "Préparer l'atelier", visibilite: "ouverte", statut: "a_faire", ...o });

Deno.test("tâche : seuls titre, visibilité, statut, échéance, ordre et responsables", () => {
  const f = taskFields({ ...t({ echeance: "2026-12-20T10:00:00Z", ordre: 3, responsables: [A, "pas-un-uuid", A] }), notes: "secret" } as any);
  assertEquals(f, { ref: "t1", titre: "Préparer l'atelier", visibilite: "ouverte", statut: "TODO", echeance: "2026-12-20", ordre: 3, responsables: [A] });
  assertThrows(() => taskFields(t({ visibilite: "publique" })), SyncError);
  assertThrows(() => taskFields(t({ titre: " " })), SyncError);
  assertThrows(() => taskFields(t({ ref: "a b" })), SyncError);
});

Deno.test("tâches : seulement sur la quête reliée au projet", async () => {
  await assertRejects(() => pushTasks(base(), G, P, "autre", []), SyncError);
  await assertRejects(() => pushTasks(base(), "autre-guilde", P, Q, []), SyncError);
});

Deno.test("tâches : création, mise à jour sans doublon, retrait ; celles nées sur CTG intactes", async () => {
  const a = base();
  const r1 = await pushTasks(a, G, P, Q, [t(), t({ ref: "t2", titre: "Budget", visibilite: "interne", responsables: [A] })]);
  assertEquals([r1.creees, r1.maj, r1.retirees], [2, 0, 0]);
  const r2 = await pushTasks(a, G, P, Q, [t({ titre: "Préparer l'atelier du 20" })]);
  assertEquals([r2.creees, r2.maj, r2.retirees], [0, 1, 1]);
  const { data: s } = await a.from("quest_subtasks").select("*").eq("quest_id", Q);
  assertEquals(s.map((x: any) => x.title).sort(), ["Née sur CTG", "Préparer l'atelier du 20"]);
  const t1 = s.find((x: any) => x.external_ref === "t1");
  assertEquals([t1.visibility, t1.status, t1.external_source], ["ouverte", "TODO", "trois-tiers"]);
});

Deno.test("tâches : cochée ou prise sur CTG, rien n'est perdu avant le retour (étape 3)", async () => {
  const a = base();
  await pushTasks(a, G, P, Q, [t({ responsables: [A] })]);
  await a.from("quest_subtasks").update({ status: "DONE", assignee_user_ids: [A, B] }).eq("external_ref", "t1");
  await pushTasks(a, G, P, Q, [t({ statut: "en_cours", responsables: [A] })]);
  const { data: s1 } = await a.from("quest_subtasks").select("*").eq("external_ref", "t1").maybeSingle();
  assertEquals([s1.status, s1.assignee_user_ids], ["DONE", [A, B]]);
  await pushTasks(a, G, P, Q, [t({ statut: "fait", responsables: [C] })]);
  const { data: s2 } = await a.from("quest_subtasks").select("*").eq("external_ref", "t1").maybeSingle();
  assertEquals([s2.status, s2.assignee_user_ids, s2.assignee_user_id], ["DONE", [C, A, B], C]);
});

Deno.test("tâches : liste invalide ou référence en double refusée", async () => {
  await assertRejects(() => pushTasks(base(), G, P, Q, "x"), SyncError);
  await assertRejects(() => pushTasks(base(), G, P, Q, [t(), t()]), SyncError);
});

Deno.test("classe : code de la guilde ; archivée ou inconnue refusée ; vide la retire", async () => {
  const a = base();
  assertEquals((await setQuestClass(a, G, P, Q, "missions")).class_id, "c-mis");
  await assertRejects(() => setQuestClass(a, G, P, Q, "ancienne"), SyncError);
  await assertRejects(() => setQuestClass(a, G, P, Q, "galaxie"), SyncError);
  assertEquals((await setQuestClass(a, G, P, Q, null)).class_id, null);
});

Deno.test("registre : niveaux écrits, comptes inconnus ignorés, niveau inconnu refusé", async () => {
  const a = base();
  const r = await pushRegister(a, G, P, Q, [{ user_id: A, niveau: "lead" }, { user_id: B, niveau: "suivi", fin: "2027-03-01" },
    { user_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", niveau: "equipe" }]);
  assertEquals([r.ecrits, r.inconnus], [2, 1]);
  const { data: p } = await a.from("quest_participants").select("*").eq("quest_id", Q);
  assertEquals(p.map((x: any) => `${x.user_id === A ? "A" : "B"}:${x.access_level}:${x.status}`).sort(), ["A:lead:ACCEPTED", "B:suivi:ACCEPTED"]);
  assert(p.find((x: any) => x.user_id === B).ends_at.startsWith("2027-03-01"));
  await assertRejects(() => pushRegister(a, G, P, Q, [{ user_id: A, niveau: "admin" }]), SyncError);
});

Deno.test("registre : une personne arrivée sur CTG n'est jamais rétrogradée ni retirée par le site", async () => {
  const a = base({ quest_participants: [{ id: "p1", quest_id: Q, user_id: C, role: "COLLABORATOR", status: "ACCEPTED", access_level: null }] });
  const r = await pushRegister(a, G, P, Q, [{ user_id: C, niveau: "suivi" }]);
  assertEquals([r.ecrits, r.gardes], [0, 1]);
  await pushRegister(a, G, P, Q, [], [C]);
  const { data: p } = await a.from("quest_participants").select("*").eq("user_id", C);
  assertEquals([p.length, p[0].access_level], [1, null]);
  // Monter au lead, oui.
  await pushRegister(a, G, P, Q, [{ user_id: C, niveau: "lead" }]);
  assertEquals((await a.from("quest_participants").select("*").eq("user_id", C).maybeSingle()).data.access_level, "lead");
});

Deno.test("registre : le site retire les personnes qu'il avait inscrites", async () => {
  const a = base();
  await pushRegister(a, G, P, Q, [{ user_id: A, niveau: "contributeur" }, { user_id: B, niveau: "suivi" }]);
  const r = await pushRegister(a, G, P, Q, [{ user_id: A, niveau: "equipe" }], [B]);
  assertEquals([r.ecrits, r.retires], [1, 1]);
  const { data: p } = await a.from("quest_participants").select("*").eq("quest_id", Q);
  assertEquals(p.map((x: any) => x.access_level), ["equipe"]);
});
