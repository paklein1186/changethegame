import { assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { parseDecision, parseMeeting, parseRef, writeAsPerson } from "./guild-quest-meetings.ts";
import { SOURCE, SyncError } from "./guild-quest-sync.ts";

const Q = "aaaaaaaa-0000-0000-0000-000000000001";

Deno.test("réunion du site : champs bornés, créneaux pas encore pris", () => {
  assertEquals(parseMeeting({ titre: " Lancement ", debut: "2026-12-15T18:00:00+01:00", lien_visio: "https://visio.example/x" }), {
    p_title: "Lancement", p_description: null, p_starts_at: "2026-12-15T17:00:00.000Z", p_duration_minutes: 60, p_visio_link: "https://visio.example/x",
  });
  assertThrows(() => parseMeeting({ titre: "", debut: "2026-12-15T18:00:00Z" }), SyncError);
  assertThrows(() => parseMeeting({ titre: "X", debut: "lundi" }), SyncError);
  assertThrows(() => parseMeeting({ titre: "X", debut: "2026-12-15T18:00:00Z", lien_visio: "http://x" }), SyncError);
  assertThrows(() => parseMeeting({ titre: "X", debut: "2026-12-15T18:00:00Z", duree_minutes: 5 }), SyncError);
  assertThrows(() => parseMeeting({ titre: "X", creneaux: ["2026-12-15T18:00:00Z"] }), SyncError);
  assertThrows(() => parseRef("a b"), SyncError);
  assertEquals(parseRef("reunion:42"), "reunion:42");
});

Deno.test("décision du site : options de 2 à 10, sinon vote simple", () => {
  assertEquals(parseDecision({ titre: "On y va ?" }), { p_title: "On y va ?", p_description: null, p_options: null, p_closes_at: null, p_multi_select: false });
  assertEquals(parseDecision({ titre: "Lieu", options: [" Mons ", "La Louvière"], echeance: "2026-12-20T12:00:00Z", choix_multiple: true }).p_options, ["Mons", "La Louvière"]);
  assertEquals(parseDecision({ titre: "X", options: [] }).p_options, null);
  assertThrows(() => parseDecision({ titre: "X", options: ["A"] }), SyncError);
  assertThrows(() => parseDecision({ titre: "X", options: ["A", ""] }), SyncError);
  assertThrows(() => parseDecision({ titre: "X", echeance: "bientôt" }), SyncError);
});

Deno.test("écriture au nom de la personne : source du site, refus de la base traduits", async () => {
  const appels: any[] = [];
  const personne = (error: any, data: any = { etat: "creee", decision_id: "d1" }) => ({
    rpc: (fn: string, args: any) => { appels.push({ fn, args }); return Promise.resolve({ data: error ? null : data, error }); },
  });
  assertEquals(await writeAsPerson(personne(null), "site_quest_decision", Q, "d1", { p_title: "X" }), { etat: "creee", decision_id: "d1" });
  assertEquals([appels[0].fn, appels[0].args.p_source, appels[0].args.p_quest_id, appels[0].args.p_ref], ["site_quest_decision", SOURCE, Q, "d1"]);
  for (const [code, status] of [["42501", 403], ["28000", 401], ["PGRST301", 401], ["P0002", 410], ["22023", 422], ["XX000", 500]] as const) {
    const e = await assertRejects(() => writeAsPerson(personne({ code, message: "non" }), "site_quest_meeting", Q, "r1", {}), SyncError);
    assertEquals((e as SyncError).status, status);
  }
});
