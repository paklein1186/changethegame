import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { parseEntryMode, parseSiteCadre, pushCadre } from "./guild-quest-cadre.ts";
import { SyncError } from "./guild-quest-sync.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const Q = "aaaaaaaa-0000-0000-0000-000000000001";
const REFERENT = "00000000-0000-0000-0000-0000000000c1";
const MAINTENANT = Date.parse("2026-12-09T10:00:00Z");
const cadre = (extra: Record<string, unknown> = {}) => ({
  version: 3, intention: "  Préparer le schéma communal  ", publie_le: "2026-12-08T18:00:00Z", pressenties: ["Une habitante"],
  modalites: { reunions: "regulieres", enveloppe: "prevue", type_groupe: "semi_transparent", sortie: "Prévenir le groupe", duree: "" },
  ...extra,
});

Deno.test("cadre du site : rubriques et valeurs connues seulement, vérifiées avant d'écrire", () => {
  const c = parseSiteCadre(cadre(), MAINTENANT);
  assertEquals([c.version, c.intention, c.published_at, c.pressenties], [3, "Préparer le schéma communal", "2026-12-08T18:00:00.000Z", ["Une habitante"]]);
  assertEquals(c.modalites, { reunions: "regulieres", enveloppe: "prevue", type_groupe: "semi_transparent", sortie: "Prévenir le groupe" });
  assertThrows(() => parseSiteCadre(cadre({ version: 0 }), MAINTENANT), SyncError);
  assertThrows(() => parseSiteCadre(cadre({ modalites: { type_groupe: "public" } }), MAINTENANT), SyncError);
  assertThrows(() => parseSiteCadre(cadre({ modalites: { budget: "10 k€" } }), MAINTENANT), SyncError);
  assertThrows(() => parseSiteCadre(cadre({ intention: "x".repeat(2001) }), MAINTENANT), SyncError);
  assertThrows(() => parseSiteCadre(cadre({ pressenties: [""] }), MAINTENANT), SyncError);
  assertThrows(() => parseSiteCadre(cadre({ publie_le: "2027-01-01T00:00:00Z" }), MAINTENANT), SyncError);
  assertThrows(() => parseSiteCadre(null, MAINTENANT), SyncError);
  assertEquals([parseEntryMode(undefined), parseEntryMode("sous_validation")], [null, "sous_validation"]);
  assertThrows(() => parseEntryMode("libre"), SyncError);
});

Deno.test("cadre du site : versé une seule fois, avec le mode d'entrée ; ensuite CTG fait foi", async () => {
  const a = fakeAdmin({ quests: [{ id: Q, entry_mode: null }], quest_cadres: [] }, { quest_cadres: ["quest_id", "version"] });
  const r = await pushCadre(a, Q, parseSiteCadre(cadre(), MAINTENANT), "sous_validation", REFERENT);
  assertEquals(r, { etat: "verse", version: 3, mode_entree: "sous_validation" });
  const ligne = a.tables.quest_cadres[0];
  assertEquals([ligne.source, ligne.version, ligne.published_by, a.tables.quests[0].entry_mode], ["site", 3, REFERENT, "sous_validation"]);
  // Rejoué, ou nouvelle version du site après l'activation : rien ne change.
  a.tables.quests[0].entry_mode = "ouvert";
  const r2 = await pushCadre(a, Q, parseSiteCadre(cadre({ version: 4 }), MAINTENANT), "ferme", null);
  assertEquals([r2.etat, a.tables.quest_cadres.length, a.tables.quests[0].entry_mode], ["deja_verse", 1, "ouvert"]);
});
