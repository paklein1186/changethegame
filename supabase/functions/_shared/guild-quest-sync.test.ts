import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { accessEnforced, createQuest, publishNews, questFields, registerLead, sameKey, siteOrigin, SyncError, updateQuest, visibilityFields, whoActivates, withdrawQuest } from "./guild-quest-sync.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const G = "4964c699-4684-43a9-b508-cee21c77e24e";
const P = "2cf01a9b-a263-440d-b877-8dc91dad79f7";
const ORIG = ["https://troistiers.space"];
const face = (o: Record<string, unknown> = {}) => ({
  titre: "Journée de clôture", resume: "Retours d'expérience.", besoins: "relayer", nature: "PROJECT", statut: "OPEN",
  etiquettes: ["famille:coordination"], lien_retour: `https://troistiers.space/projets/${P}`, audience: "public", ...o,
});
const base = () => fakeAdmin({ quests: [{ id: "autre", guild_id: "x", is_deleted: false }], quest_external_links: [] },
  { quest_external_links: ["source", "external_id"] });

Deno.test("face : seuls les champs de présentation, besoins dans la description", () => {
  const f = questFields(face({ budget: 9000, obstacles: "secret" } as any), ORIG);
  assertEquals(Object.keys(f).sort(), ["description", "public_visibility", "quest_nature", "status", "title", "web_tags", "website_url"]);
  assertEquals(f.description, "Retours d'expérience.\n\nBesoins : relayer");
  assertEquals(f.public_visibility, "public");
});

Deno.test("face : refuse nature inconnue, adresse hors du site, titre vide ; audience guilde → privée", () => {
  assertThrows(() => questFields(face({ nature: "ACHIEVEMENT" }), ORIG), SyncError);
  assertThrows(() => questFields(face({ lien_retour: "https://evil.example/projets/x" }), ORIG), SyncError);
  // Le site est servi sur www. : une liste posée sans www. (ou l'inverse) l'accepte, sans ouvrir d'autre site.
  assertEquals(questFields(face({ lien_retour: `https://www.troistiers.space/projets/${P}` }), ORIG).website_url, `https://www.troistiers.space/projets/${P}`);
  assertEquals(siteOrigin("https://troistiers.space", ["https://www.troistiers.space"]), true);
  assertEquals(siteOrigin("http://www.troistiers.space", ["https://troistiers.space"]), false);
  assertEquals(siteOrigin("https://wwwtroistiers.space", ["https://troistiers.space"]), false);
  assertEquals(siteOrigin("https://evil.troistiers.space", ["https://troistiers.space"]), false);
  assertEquals(siteOrigin("https://troistiers.space.evil.example", ["https://troistiers.space"]), false);
  assertEquals(siteOrigin("", ["https://troistiers.space"]), false);
  assertThrows(() => questFields(face({ titre: " " }), ORIG), SyncError);
  assertEquals(questFields(face({ audience: "guilde" }), ORIG).public_visibility, "private");
});

Deno.test("création : quête de la guilde, reliée ; une seconde publication renvoie la même", async () => {
  const a = base();
  const r1 = await createQuest(a, G, "u-coord", P, questFields(face(), ORIG));
  assert(r1.created);
  const r2 = await createQuest(a, G, "u-coord", P, questFields(face(), ORIG));
  assertEquals([r2.quest_id, r2.created], [r1.quest_id, false]);
  const { data: qs } = await a.from("quests").select("*").eq("guild_id", G);
  assertEquals(qs.length, 1);
  assertEquals([qs[0].owner_type, qs[0].created_by_user_id, qs[0].is_draft], ["GUILD", "u-coord", false]);
});

Deno.test("mise à jour : seulement la quête reliée à ce projet, dans la guilde", async () => {
  const a = base();
  const { quest_id } = await createQuest(a, G, "u-coord", P, questFields(face(), ORIG));
  await updateQuest(a, G, P, quest_id, questFields(face({ titre: "Nouveau titre", audience: null }), ORIG));
  const { data: q } = await a.from("quests").select("*").eq("id", quest_id).maybeSingle();
  assertEquals([q.title, q.public_visibility, q.created_by_user_id], ["Nouveau titre", "private", "u-coord"]);
  await assertRejects(() => updateQuest(a, G, P, "autre", questFields(face(), ORIG)), SyncError);
  await assertRejects(() => updateQuest(a, G, "11111111-1111-1111-1111-111111111111", quest_id, questFields(face(), ORIG)), SyncError);
});

Deno.test("clé du site : comparaison stricte", () => {
  assert(sameKey("a".repeat(40), "a".repeat(40)));
  assert(!sameKey("a".repeat(40), "a".repeat(39) + "b"));
  assert(!sameKey("", ""));
});

Deno.test("retrait : brouillon privé, sans rien écrire d'autre ; une face publique la remet en ligne", async () => {
  const a = base();
  const { quest_id } = await createQuest(a, G, "u-coord", P, questFields(face(), ORIG));
  await withdrawQuest(a, G, P, quest_id);
  let { data: q } = await a.from("quests").select("*").eq("id", quest_id).maybeSingle();
  assertEquals([q.is_draft, q.public_visibility, q.title], [true, "private", "Journée de clôture"]);
  await updateQuest(a, G, P, quest_id, questFields(face(), ORIG));
  ({ data: q } = await a.from("quests").select("*").eq("id", quest_id).maybeSingle());
  assertEquals([q.is_draft, q.public_visibility], [false, "public"]);
  await assertRejects(() => withdrawQuest(a, G, P, "autre"), SyncError);
});

Deno.test("visibilité : public, membres N2 / N3 ; tout le reste refusé ; absente = ancien format", () => {
  assertEquals(visibilityFields({ mode: "public" }), { access_mode: "public", public_visibility: "public" });
  assertEquals(visibilityFields({ mode: "membres", niveau_minimum: "N3" }),
    { access_mode: "members", access_min_level: "N3", public_visibility: "private" });
  assertThrows(() => visibilityFields({ mode: "membres" }), SyncError);
  assertThrows(() => visibilityFields({ mode: "membres", niveau_minimum: "N4" }), SyncError);
  assertThrows(() => visibilityFields({ mode: "cache" }), SyncError);
  assertEquals(visibilityFields({ mode: "equipe" }), { access_mode: "hidden", public_visibility: "private" });
  assertEquals(visibilityFields(undefined), null);
});

Deno.test("protection mesurée : vrai seulement si la base le confirme", async () => {
  assertEquals(await accessEnforced({ rpc: async () => ({ data: true, error: null }) }), true);
  assertEquals(await accessEnforced({ rpc: async () => ({ data: null, error: { message: "function does not exist" } }) }), false);
  assertEquals(await accessEnforced({ rpc: async () => { throw new Error("réseau"); } }), false);
  assertEquals(await accessEnforced({}), false);
});

Deno.test("mise à jour « membres » : remet en ligne une quête retirée, sans l'exposer sur le web", async () => {
  const a = base();
  const fields = { ...questFields(face(), ORIG), ...visibilityFields({ mode: "membres", niveau_minimum: "N2" })! };
  const { quest_id } = await createQuest(a, G, "u-coord", P, { ...questFields(face(), ORIG), access_mode: "public" });
  await withdrawQuest(a, G, P, quest_id);
  await updateQuest(a, G, P, quest_id, fields);
  const q = a.tables.quests.find((x: any) => x.id === quest_id);
  assertEquals([q!.is_draft, q!.public_visibility, q!.access_mode, q!.access_min_level], [false, "private", "members", "N2"]);
});

Deno.test("nouvelle (B3) : publiée une seule fois sur la quête reliée, auteur membre de la guilde sinon créateur", async () => {
  const a = fakeAdmin({ quests: [], quest_external_links: [], quest_updates: [], quest_update_external_links: [],
    guild_members: [{ guild_id: G, user_id: "11111111-1111-4111-8111-111111111111" }] },
    { quest_external_links: ["source", "external_id"], quest_update_external_links: ["source", "external_id"] });
  const { quest_id } = await createQuest(a, G, "u-coord", P, questFields(face(), ORIG));
  const n = { id: "n-1", titre: "Étape : déploiement", texte: "Le projet passe au déploiement." };
  const r1 = await publishNews(a, G, P, quest_id, n, "11111111-1111-4111-8111-111111111111");
  assert(r1.created);
  const r2 = await publishNews(a, G, P, quest_id, n, "11111111-1111-4111-8111-111111111111");
  assertEquals([r2.update_id, r2.created], [r1.update_id, false]);
  const { data: ups } = await a.from("quest_updates").select("*").eq("quest_id", quest_id);
  assertEquals(ups.length, 1);
  assertEquals([ups[0].author_id, ups[0].title, ups[0].posted_as_label], ["11111111-1111-4111-8111-111111111111", "Étape : déploiement", "Trois-Tiers"]);
  const r3 = await publishNews(a, G, P, quest_id, { id: "n-2", titre: "Autre" }, "22222222-2222-4222-8222-222222222222");
  const { data: u3 } = await a.from("quest_updates").select("*").eq("id", r3.update_id).maybeSingle();
  assertEquals(u3.author_id, "u-coord");
  await assertRejects(() => publishNews(a, G, P, "autre", n), SyncError);
  await assertRejects(() => publishNews(a, G, P, quest_id, { id: "", titre: "x" }), SyncError);
});

Deno.test("quêtes de la guilde pour la file à classer (B5) : toutes, brouillons compris, avec le projet relié", async () => {
  const { guildQuestsForSite } = await import("./guild-quest-sync.ts");
  const a = fakeAdmin({
    quests: [
      { id: "q1", guild_id: G, is_deleted: false, is_draft: true, title: "Idée née sur CTG", updated_at: "2026-11-28" },
      { id: "q2", guild_id: G, is_deleted: false, is_draft: false, title: "Reliée", updated_at: "2026-11-27" },
      { id: "q3", guild_id: G, is_deleted: true, title: "Supprimée" },
      { id: "q4", guild_id: "autre", is_deleted: false, title: "Autre guilde" },
    ],
    quest_affiliations: [],
    quest_external_links: [{ quest_id: "q2", source: "trois-tiers", external_id: P }],
  });
  const r = await guildQuestsForSite(a, G);
  assertEquals(r.quests.map((q: any) => [q.id, q.projet_id, q.is_draft]), [["q1", null, true], ["q2", P, false]]);
});

Deno.test("salle d'attente : brouillon en attente, admins notifiés, jamais republié par une mise à jour du site", async () => {
  const { guildQuestsForSite } = await import("./guild-quest-sync.ts");
  const a = fakeAdmin({
    quests: [], quest_affiliations: [], quest_external_links: [], notifications: [],
    guild_members: [{ guild_id: G, user_id: "u-admin", role: "ADMIN" }, { guild_id: G, user_id: "u-membre", role: "MEMBER" }],
  }, { quest_external_links: ["source", "external_id"] });
  const fields = { ...questFields(face({ audience: "guilde" }), ORIG), ...visibilityFields({ mode: "membres", niveau_minimum: "N2" })! };
  const r = await createQuest(a, G, "u-createur", P, fields, true);
  assertEquals([r.created, (r as any).pending], [true, true]);
  const q = a.tables.quests[0];
  q.is_deleted = false;
  assertEquals([q.is_draft, q.access_mode, q.access_min_level], [true, "members", "N2"]);
  assertEquals(a.tables.quest_external_links[0].pending_validation, true);
  assertEquals(a.tables.notifications.map((n: any) => n.user_id), ["u-admin"]);
  await updateQuest(a, G, P, r.quest_id, fields);
  assertEquals(a.tables.quests[0].is_draft, true);
  const liste = await guildQuestsForSite(a, G);
  assertEquals([liste.quests[0].projet_id, liste.quests[0].en_attente, liste.quests[0].decision], [P, true, null]);
  // Validée sur le site : la mise à jour la publie et la sort de l'attente côté CTG.
  await updateQuest(a, G, P, r.quest_id, fields, true);
  assertEquals([a.tables.quests[0].is_draft, a.tables.quest_external_links[0].pending_validation, a.tables.quest_external_links[0].decision],
    [false, false, "validated"]);
  // Une autre mission, gardée privée sur le site : retirée et sortie de l'attente.
  const r2 = await createQuest(a, G, "u-createur", "11111111-2222-3333-4444-555555555555", fields, true);
  a.tables.quests.find((x: any) => x.id === r2.quest_id)!.is_deleted = false;
  await withdrawQuest(a, G, "11111111-2222-3333-4444-555555555555", r2.quest_id, true);
  const l2 = a.tables.quest_external_links.find((x: any) => x.quest_id === r2.quest_id)!;
  assertEquals([l2.pending_validation, l2.decision], [false, "private"]);
});

Deno.test("activation : la coordination, ou le référent attesté par le site et membre de la guilde ; il devient lead", async () => {
  const a = fakeAdmin({
    guilds: [{ id: G, created_by_user_id: "u-createur" }],
    guild_members: [{ guild_id: G, user_id: "u-coord", role: "ADMIN" }, { guild_id: G, user_id: "u-ref", role: "MEMBER" }],
    quests: [], quest_external_links: [], quest_participants: [],
  }, { quest_external_links: ["source", "external_id"], quest_participants: ["quest_id", "user_id"] });
  a.rpc = (name: string, args: any) => Promise.resolve({
    data: name === "guild_member_level" ? (a.tables.guild_members.some((m: any) => m.user_id === args._user_id) ? 2 : 0)
      : name === "is_guild_admin" ? false : null, error: null,
  });
  assertEquals(await whoActivates(a, G, "u-coord", false), "coordination");
  assertEquals(await whoActivates(a, G, "u-ref", true), "referent");
  assertEquals(await whoActivates(a, G, "u-ref", false), null);
  assertEquals(await whoActivates(a, G, "u-dehors", true), null);
  const r = await createQuest(a, G, "u-ref", P, questFields(face(), ORIG));
  await registerLead(a, r.quest_id, "u-ref");
  await registerLead(a, r.quest_id, "u-ref");
  assertEquals(a.tables.quest_participants.map((p: any) => [p.user_id, p.access_level, p.status]), [["u-ref", "lead", "ACCEPTED"]]);
});
