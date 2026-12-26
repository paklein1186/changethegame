import { describe, expect, it } from "vitest";
import { statusTone, toneClass, TONE_CLASS } from "@/lib/statusTone";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("tons d'état partagés", () => {
  it("range chaque statut connu dans un ton", () => {
    expect(statusTone("PENDING")).toBe("warning");
    expect(statusTone("confirmed")).toBe("info");
    expect(statusTone("COMPLETED")).toBe("success");
    expect(statusTone("DECLINED")).toBe("danger");
    expect(statusTone("CANCELLED")).toBe("neutral");
    expect(statusTone("INCONNU")).toBe("neutral");
    expect(statusTone(null)).toBe("neutral");
  });

  it("accepte un ton ou un statut", () => {
    expect(toneClass("warning")).toBe(TONE_CLASS.warning);
    expect(toneClass("DONE")).toBe(TONE_CLASS.success);
  });

  it("n'utilise que les jetons du thème, sans couleur Tailwind écrite en dur", () => {
    for (const c of Object.values(TONE_CLASS)) expect(c).not.toMatch(/emerald|amber|green|red|yellow-\d/);
  });

  it("chaque statut a un libellé dans les deux langues", () => {
    expect(Object.keys(en.status).sort()).toEqual(Object.keys(fr.status).sort());
    expect(fr.status.PENDING_PAYMENT).toBe("Paiement en attente");
  });
});
