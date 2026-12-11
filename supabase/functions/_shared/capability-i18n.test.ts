import { assertEquals } from "jsr:@std/assert@1";
import { capabilityKeys, fillMissing, i18nFrom, missingLangs } from "./capability-i18n.ts";

Deno.test("i18nFrom : nettoie, coupe et omet les langues vides", () => {
  assertEquals(i18nFrom({ label_fr: "  Montage de   dossiers Erasmus+ ", label_en: "" }, "label", 80), { fr: "Montage de dossiers Erasmus+" });
  assertEquals(i18nFrom({ description_en: "x".repeat(10) }, "description", 5), { en: "xxxx…" });
  assertEquals(i18nFrom({ label_fr: 42 }, "label", 80), {});
});

Deno.test("fillMissing : ne remplace jamais une traduction déjà écrite", () => {
  assertEquals(fillMissing({ fr: "Gouvernance partagée" }, { fr: "Autre", en: "Shared governance" }), { fr: "Gouvernance partagée", en: "Shared governance" });
  assertEquals(fillMissing(null, { en: "Grant writing" }), { en: "Grant writing" });
  assertEquals(fillMissing(["fr"], { fr: "A" }), { fr: "A" });
});

Deno.test("missingLangs : les langues sans texte", () => {
  assertEquals(missingLangs({}), ["fr", "en"]);
  assertEquals(missingLangs({ fr: "A", en: "" }), ["en"]);
  assertEquals(missingLangs({ fr: "A", en: "B" }), []);
});

Deno.test("capabilityKeys : une capacité se reconnaît dans l'une ou l'autre langue", () => {
  const keys = capabilityKeys("Collaborative governance design", { fr: "Conception de gouvernance collaborative", en: "Collaborative  governance design" });
  assertEquals(keys, ["collaborative governance design", "conception de gouvernance collaborative"]);
  assertEquals(capabilityKeys("", null), []);
});
