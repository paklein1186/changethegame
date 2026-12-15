import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

// Sur une guilde, le panneau des compétences parle de la guilde, jamais en « je » ni de CV (retour de PA, 2026-12-15).
describe("capabilities.entity", () => {
  for (const [lang, dict] of [["fr", fr], ["en", en]] as const) {
    it(`${lang} : textes de guilde sans première personne ni CV`, () => {
      const flat = JSON.stringify((dict as { capabilities: { entity: unknown } }).capabilities.entity);
      expect(flat).not.toMatch(/\b(je|mon|mes|ma|I|my)\b|\bCV\b/);
      expect(flat).toMatch(lang === "fr" ? /guilde/ : /guild/);
    });
  }
});
