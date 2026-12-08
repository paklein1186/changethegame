import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { contractDraftHtml, parseEntryMode, parseSiteCadre, pushCadre } from "./guild-quest-cadre.ts";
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
  // Forme proposée par le site : personnes_pressenties, mode_entree dans les modalités, version et date par défaut.
  const s = parseSiteCadre({ intention: "Agir", personnes_pressenties: ["Un voisin"], modalites: { mode_entree: "ferme", enveloppe: "absente" } }, MAINTENANT);
  assertEquals([s.version, s.pressenties, s.mode_entree, s.modalites, s.published_at], [1, ["Un voisin"], "ferme", { enveloppe: "absente" }, new Date(MAINTENANT).toISOString()]);
  assertThrows(() => parseSiteCadre({ modalites: { mode_entree: "libre" } }, MAINTENANT), SyncError);
  assertThrows(() => parseEntryMode("libre"), SyncError);
});

Deno.test("cadre du site : versé une seule fois, avec le mode d'entrée ; ensuite CTG fait foi", async () => {
  const a = fakeAdmin({ quests: [{ id: Q, entry_mode: null, title: "Schéma <communal>" }], quest_cadres: [], quest_contracts: [] },
    { quest_cadres: ["quest_id", "version"] });
  const r = await pushCadre(a, Q, parseSiteCadre(cadre(), MAINTENANT), "sous_validation", REFERENT);
  assertEquals([r.etat, r.version, r.mode_entree, r.contrat?.etat], ["verse", 3, "sous_validation", "brouillon"]);
  // Contrat en brouillon, au nom de qui active, pré-rempli et échappé.
  const k = a.tables.quest_contracts[0];
  assertEquals([k.status, k.created_by, k.title, k.content.cadre_version], ["draft", REFERENT, "Contrat — Schéma <communal>", 3]);
  assertEquals([k.content.html.includes("Préparer le schéma communal"), k.content.html.includes("semi-transparent"),
    k.content.html.includes("prévue (à décider dans ce contrat)"), k.content.html.includes("Une habitante")], [true, true, true, false]);
  const ligne = a.tables.quest_cadres[0];
  assertEquals([ligne.source, ligne.version, ligne.published_by, a.tables.quests[0].entry_mode], ["site", 3, REFERENT, "sous_validation"]);
  // Rejoué, ou nouvelle version du site après l'activation : rien ne change.
  a.tables.quests[0].entry_mode = "ouvert";
  const r2 = await pushCadre(a, Q, parseSiteCadre(cadre({ version: 4 }), MAINTENANT), "ferme", null);
  assertEquals([r2.etat, a.tables.quest_cadres.length, a.tables.quests[0].entry_mode, a.tables.quest_contracts.length], ["deja_verse", 1, "ouvert", 1]);
});

Deno.test("brouillon de contrat : jamais un second, et le texte du site est échappé", async () => {
  const a = fakeAdmin({ quests: [{ id: Q, title: "Q" }], quest_cadres: [], quest_contracts: [{ id: "k0", quest_id: Q }] });
  const r = await pushCadre(a, Q, parseSiteCadre(cadre({ intention: "<script>x</script>" }), MAINTENANT), null, REFERENT);
  assertEquals([r.contrat?.etat, a.tables.quest_contracts.length], ["deja_un_contrat", 1]);
  assertEquals(contractDraftHtml(parseSiteCadre(cadre({ intention: "<b>a</b>" }), MAINTENANT)).includes("<b>"), false);
});
