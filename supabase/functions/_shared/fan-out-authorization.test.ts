import { assertEquals } from "jsr:@std/assert@1";
import { authorizeFanOut, isInternalPath, linksToEntity } from "./fan-out-authorization.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const NOW = new Date("2026-12-11T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const G = "4964c699-4684-43a9-b508-cee21c77e24e";
const C = "11111111-1111-4111-8111-111111111111";
const Q = "22222222-2222-4222-8222-222222222222";
const ADMIN = "00000000-0000-0000-0000-0000000000a1";
const MEMBRE = "00000000-0000-0000-0000-0000000000b2";
const DEHORS = "00000000-0000-0000-0000-0000000000e9";
const COURS = "33333333-3333-4333-8333-333333333333";

const base = (tables: Record<string, any[]> = {}) => {
  const a = fakeAdmin({
    notifications: [], guild_events: [], decision_polls: [], rituals: [], courses: [],
    ...tables,
  });
  a.rpc = (fn: string, args: any) => Promise.resolve({
    data: (fn === "is_guild_admin" && args._guild_id === G && args._user_id === ADMIN) ||
      (fn === "is_company_admin" && args._company_id === C && args._user_id === ADMIN) ||
      (fn === "is_quest_admin" && args._quest_id === Q && args._user_id === ADMIN),
    error: null,
  });
  return a;
};
const req = (o: Record<string, unknown> = {}) => ({
  entityType: "GUILD", entityId: G, notifType: "FOLLOWED_ENTITY_NEW_EVENT",
  title: "New event: Assemblée", notifBody: "A new event was added", deepLinkUrl: `/guilds/${G}?tab=events`, ...o,
});
const verdict = async (db: any, caller: string, o: Record<string, unknown> = {}) => {
  const d = await authorizeFanOut(db, caller, req(o), NOW);
  return d.ok ? d.via : d.status;
};

Deno.test("diffusion : liens internes seulement, et vers l'entité prévenue", () => {
  for (const bad of ["https://evil.example", "//evil.example/x", "/\\evil.example", "javascript:alert(1)", "/a\nb", "", null]) {
    assertEquals(isInternalPath(bad), false, String(bad));
  }
  assertEquals(isInternalPath(`/guilds/${G}?tab=events`), true);
  assertEquals(linksToEntity(`/guilds/${G}`, "GUILD", G), true);
  assertEquals(linksToEntity(`/guilds/${G}?tab=services`, "GUILD", G), true);
  assertEquals(linksToEntity(`/guilds/${G}x`, "GUILD", G), false);
  assertEquals(linksToEntity(`/guilds/${C}`, "GUILD", G), false);
  assertEquals(linksToEntity(`/settings`, "COMPANY", C), false);
});

Deno.test("diffusion : un inconnu ne parle pas au nom d'une guilde ou d'une organisation", async () => {
  const db = base();
  assertEquals(await verdict(db, DEHORS), 403);
  assertEquals(await verdict(db, DEHORS, { notifType: "FOLLOWED_ENTITY_UPDATE", deepLinkUrl: `/guilds/${G}` }), 403);
  assertEquals(await verdict(db, DEHORS, { entityType: "COMPANY", entityId: C, notifType: "FOLLOWED_ENTITY_NEW_SERVICE", deepLinkUrl: `/companies/${C}` }), 403);
  assertEquals(await verdict(db, DEHORS, { entityType: "USER", entityId: ADMIN, notifType: "FOLLOWED_ENTITY_UPDATE", deepLinkUrl: "/" }), 403);
  assertEquals(await verdict(db, ADMIN, { entityType: "TERRITORY" }), 400);
  assertEquals(await verdict(db, ADMIN, { notifType: "APPLICATION_APPROVED" }), 400);
  assertEquals(await verdict(db, ADMIN, { deepLinkUrl: "https://evil.example" }), 400);
  assertEquals(await verdict(db, ADMIN, { deepLinkUrl: "/integrer/x" }), 400);
  assertEquals(await verdict(db, ADMIN, { title: "x".repeat(301) }), 400);
  assertEquals(await verdict(db, ADMIN, { data: "texte" }), 400);
  assertEquals(await verdict(db, ADMIN, { data: { i18n: { key: "x".repeat(9000) } } }), 400);
  assertEquals(await verdict(db, ADMIN, { data: { i18n: { key: "entityMeeting", params: {} } } }), "admin");
});

Deno.test("diffusion : les admins parlent pour leur guilde, organisation ou quête ; chacun pour soi", async () => {
  const db = base();
  assertEquals(await verdict(db, ADMIN), "admin");
  assertEquals(await verdict(db, ADMIN, { notifType: "FOLLOWED_ENTITY_NEW_MEMBER", deepLinkUrl: `/guilds/${G}` }), "admin");
  assertEquals(await verdict(db, ADMIN, { entityType: "COMPANY", entityId: C, notifType: "FOLLOWED_ENTITY_UPDATE", deepLinkUrl: `/companies/${C}` }), "admin");
  assertEquals(await verdict(db, ADMIN, { entityType: "QUEST", entityId: Q, notifType: "ENTITY_NEW_RITUAL", deepLinkUrl: `/quests/${Q}` }), "admin");
  assertEquals(await verdict(db, MEMBRE, { entityType: "USER", entityId: MEMBRE, notifType: "FOLLOWED_ENTITY_UPDATE", deepLinkUrl: "/" }), "self");
});

Deno.test("diffusion : un membre annonce une fois ce qu'il vient de créer, rien d'autre", async () => {
  const db = base({
    guild_events: [{ id: "e1", guild_id: G, created_by_user_id: MEMBRE, created_at: ago(2) }],
    decision_polls: [{ id: "d1", entity_type: "GUILD", entity_id: G, created_by: MEMBRE, status: "OPEN", created_at: ago(40) }],
    rituals: [{ id: "r1", quest_id: Q, created_by_user_id: MEMBRE, created_at: ago(1) }],
  });
  assertEquals(await verdict(db, MEMBRE), "author");
  // Une fois l'événement annoncé, il ne rouvre plus la diffusion.
  db.tables.notifications.push({ type: "FOLLOWED_ENTITY_NEW_EVENT", related_entity_type: "GUILD", related_entity_id: G, created_at: ago(1) });
  assertEquals(await verdict(db, MEMBRE), 409);
  // Décision trop ancienne, service ou profil : pas une action du membre qui l'autorise.
  assertEquals(await verdict(db, MEMBRE, { notifType: "ENTITY_NEW_DECISION", deepLinkUrl: `/guilds/${G}?tab=decisions` }), 403);
  assertEquals(await verdict(db, MEMBRE, { notifType: "FOLLOWED_ENTITY_NEW_SERVICE", deepLinkUrl: `/guilds/${G}?tab=services` }), 403);
  assertEquals(await verdict(db, MEMBRE, { notifType: "FOLLOWED_ENTITY_UPDATE", deepLinkUrl: `/guilds/${G}` }), 403);
  // L'objet d'un autre ne compte pas.
  assertEquals(await verdict(db, DEHORS, { entityType: "QUEST", entityId: Q, notifType: "ENTITY_NEW_RITUAL", deepLinkUrl: `/quests/${Q}` }), 403);
  assertEquals(await verdict(db, MEMBRE, { entityType: "QUEST", entityId: Q, notifType: "ENTITY_NEW_RITUAL", deepLinkUrl: `/quests/${Q}` }), "author");
});

Deno.test("diffusion : une formation publiée s'annonce par son auteur, à sa guilde ou à ses abonnés", async () => {
  const course = (o: Record<string, unknown>) => ({ id: COURS, owner_user_id: MEMBRE, owner_guild_id: null, owner_company_id: null, is_published: true, ...o });
  const perso = { entityType: "USER", entityId: MEMBRE, notifType: "FOLLOWED_USER_NEW_COURSE", deepLinkUrl: `/courses/${COURS}` };
  assertEquals(await verdict(base({ courses: [course({})] }), MEMBRE, perso), "course");
  assertEquals(await verdict(base({ courses: [course({})] }), DEHORS, { ...perso, entityId: DEHORS }), 403);
  assertEquals(await verdict(base({ courses: [course({ is_published: false })] }), MEMBRE, perso), 403);
  assertEquals(await verdict(base({ courses: [] }), MEMBRE, perso), 403);
  assertEquals(await verdict(base({ courses: [course({})] }), MEMBRE, { ...perso, deepLinkUrl: `/courses/${COURS}/edit` }), 400);

  const enGuilde = { entityType: "GUILD", entityId: G, notifType: "FOLLOWED_ENTITY_NEW_COURSE", deepLinkUrl: `/courses/${COURS}` };
  assertEquals(await verdict(base({ courses: [course({ owner_guild_id: G })] }), MEMBRE, enGuilde), "course");
  assertEquals(await verdict(base({ courses: [course({})] }), MEMBRE, enGuilde), 403);
  // Une formation de guilde ne s'annonce pas comme personnelle.
  assertEquals(await verdict(base({ courses: [course({ owner_guild_id: G })] }), MEMBRE, perso), 403);

  const db = base({ courses: [course({})] });
  db.tables.notifications.push({ type: "FOLLOWED_USER_NEW_COURSE", related_entity_type: "USER", related_entity_id: MEMBRE, deep_link_url: `/courses/${COURS}`, created_at: ago(60) });
  assertEquals(await verdict(db, MEMBRE, perso), 409);
});
