import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { parseSiteLinks, pushLinks } from "./guild-quest-links.ts";
import { SyncError } from "./guild-quest-sync.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const G = "4964c699-4684-43a9-b508-cee21c77e24e";
const Q = "aaaaaaaa-0000-0000-0000-000000000001";
const LIEU = "bbbbbbbb-0000-0000-0000-000000000001";
const ORGA = "cccccccc-0000-0000-0000-000000000001";
const DISPARUE = "cccccccc-0000-0000-0000-000000000002";
const TERR = "dddddddd-0000-0000-0000-000000000001";
const REFERENT = "00000000-0000-0000-0000-0000000000c1";

Deno.test("entités du site : identifiants CTG, rôles connus (français accepté), jamais la guilde elle-même", () => {
  assertEquals(parseSiteLinks(undefined, undefined, G), null);
  const v = parseSiteLinks([{ type: "GUILD", id: LIEU, role: "lieu_concerne" }, { type: "company", id: ORGA, role: "funder" },
    { type: "GUILD", id: LIEU, role: "place_concerned" }], [TERR, TERR], G)!;
  assertEquals(v, { liens: [{ type: "GUILD", id: LIEU, role: "place_concerned" }, { type: "COMPANY", id: ORGA, role: "funder" }], territoires: [TERR] });
  assertThrows(() => parseSiteLinks([{ type: "GUILD", id: G, role: "partner" }], [], G), SyncError);
  assertThrows(() => parseSiteLinks([{ type: "PERSON", id: LIEU, role: "partner" }], [], G), SyncError);
  assertThrows(() => parseSiteLinks([{ type: "GUILD", id: LIEU, role: "ami" }], [], G), SyncError);
  assertThrows(() => parseSiteLinks([], ["Mons"], G), SyncError);
});

Deno.test("entités du site : accord de l'entité, sauf si qui active en est responsable ; inconnus signalés sans bloquer", async () => {
  const a = fakeAdmin({
    quests: [{ id: Q, title: "Schéma" }],
    guilds: [{ id: LIEU, is_deleted: false, created_by_user_id: REFERENT }],
    guild_members: [],
    companies: [{ id: ORGA, is_deleted: false }, { id: DISPARUE, is_deleted: true }],
    territories: [{ id: TERR, is_deleted: false }],
    guild_entity_links: [], quest_territories: [],
  }, { guild_entity_links: ["quest_id", "entity_type", "entity_id", "link_type"], quest_territories: ["quest_id", "territory_id"] });
  const v = parseSiteLinks([{ type: "GUILD", id: LIEU, role: "place_concerned" }, { type: "COMPANY", id: ORGA, role: "financeur" },
    { type: "COMPANY", id: DISPARUE, role: "partner" }], [TERR], G)!;
  const r = await pushLinks(a, G, Q, v, REFERENT);
  assertEquals(r.entites.map((x: any) => x.etat), ["valide", "en_attente", "inconnu"]);
  assertEquals(r.territoires, [{ id: TERR, etat: "ajoute" }]);
  assertEquals(a.tables.guild_entity_links.map((l: any) => [l.entity_type, l.link_type, l.status, l.quest_id]),
    [["GUILD", "place_concerned", "validated", Q], ["COMPANY", "funder", "pending", Q]]);
  // L'organisation est prévenue ; un nouvel envoi n'ajoute rien en double.
  assertEquals(a.rpcs.filter((x: any) => x.name === "notify_entity_admins").map((x: any) => x.args.p_entity_id), [ORGA]);
  const r2 = await pushLinks(a, G, Q, v, null);
  assertEquals([r2.entites.map((x: any) => x.etat), r2.territoires[0].etat], [["deja_lie", "deja_lie", "inconnu"], "deja_lie"]);
});
