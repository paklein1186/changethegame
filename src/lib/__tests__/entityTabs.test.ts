import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const read = (p: string) => readFileSync(p, "utf8");

describe("gabarit commun des pages d'entités", () => {
  it("le premier onglet s'appelle « À propos » partout", () => {
    expect(fr.entityTabs.about).toBe("À propos");
    expect(en.entityTabs.about).toBe("About");
    expect(fr.territoryPortal.tabs.portal).toBe("À propos");
    for (const p of ["src/pages/GuildDetail.tsx", "src/pages/QuestDetail.tsx", "src/pages/CompanyDetail.tsx"]) {
      expect(read(p), p).toContain('t("entityTabs.about")');
    }
  });

  it("« Suivre » n'est jamais le bouton plein", () => {
    for (const p of ["src/pages/GuildDetail.tsx", "src/pages/QuestDetail.tsx", "src/pages/CompanyDetail.tsx", "src/pages/UserProfile.tsx"]) {
      expect(read(p), p).not.toMatch(/variant=\{(isFollowing|followState\.checked) \? "outline" : "default"\}/);
    }
  });

  it("les descriptions ne sont plus floutées pour les visiteurs", () => {
    for (const p of ["src/pages/QuestDetail.tsx", "src/pages/CompanyDetail.tsx", "src/components/territory/TerritoryGuestPortal.tsx"]) {
      expect(read(p), p).not.toContain("GuestContentGate");
    }
  });
});
