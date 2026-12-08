import { assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { parseSiteNotifications, pushSiteNotifications, SITE_NOTIFICATION_TYPE } from "./guild-site-notify.ts";
import { SyncError } from "./guild-quest-sync.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const G = "4964c699-4684-43a9-b508-cee21c77e24e";
const ORIG = ["https://troistiers.space"];
const REF = "00000000-0000-0000-0000-0000000000a1";
const DEHORS = "00000000-0000-0000-0000-0000000000e9";
const n = (o: Record<string, unknown> = {}) => ({
  profil_id: REF, titre: "3 nouveautés à valider", texte: "Le Pilote a repéré du neuf : 1 synthèse, 2 besoins.",
  lien: "https://www.troistiers.space/membre/projets/p1#a-valider", cle: `a-valider:2026-W50:${REF}`, ...o,
});
const base = () => {
  const a = fakeAdmin({ notifications: [], site_sync_notifications: [], guild_members: [{ guild_id: G, user_id: REF }] },
    { site_sync_notifications: ["guild_id", "cle"] });
  a.rpc = (name: string, args: any) => Promise.resolve({
    data: name === "guild_member_level" ? (a.tables.guild_members.some((m: any) => m.user_id === args._user_id) ? 2 : 0) : null, error: null,
  });
  return a;
};

Deno.test("notifications du site : envoyée une fois par clé, jamais hors de la guilde", async () => {
  const a = base();
  const r = await pushSiteNotifications(a, G, ORIG, [n(), n({ profil_id: DEHORS, cle: "a-valider:2026-W50:dehors" })]);
  assertEquals(r.notifications.map((x) => x.etat), ["envoyee", "hors_guilde"]);
  assertEquals(a.tables.notifications.map((x: any) => [x.user_id, x.type, x.title, x.deep_link_url]),
    [[REF, SITE_NOTIFICATION_TYPE, "3 nouveautés à valider", "https://www.troistiers.space/membre/projets/p1#a-valider"]]);
  const r2 = await pushSiteNotifications(a, G, ORIG, [n(), n()]);
  assertEquals(r2.notifications.map((x) => x.etat), ["deja_envoyee", "deja_envoyee"]);
  assertEquals(a.tables.notifications.length, 1);
  const r3 = await pushSiteNotifications(a, G, ORIG, [n({ cle: `a-valider:2026-W51:${REF}` })]);
  assertEquals(r3.notifications[0].etat, "envoyee");
});

Deno.test("notifications du site : lien vers le site seulement, champs bornés, 200 au plus", async () => {
  assertThrows(() => parseSiteNotifications([n({ lien: "https://evil.example/x" })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([n({ lien: "http://troistiers.space/x" })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([n({ lien: "javascript:alert(1)" })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([n({ titre: " " })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([n({ titre: "x".repeat(141) })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([n({ cle: "" })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([n({ profil_id: "moi" })], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications([], ORIG), SyncError);
  assertThrows(() => parseSiteNotifications(Array.from({ length: 201 }, (_, i) => n({ cle: `k${i}` })), ORIG), SyncError);
  assertEquals(parseSiteNotifications([n({ texte: undefined })], ORIG)[0].texte, null);
  // Une seule notification mal formée : rien n'est écrit.
  const a = base();
  await assertRejects(() => pushSiteNotifications(a, G, ORIG, [n(), n({ lien: "https://evil.example" })]), SyncError);
  assertEquals([a.tables.notifications.length, a.tables.site_sync_notifications.length], [0, 0]);
});
