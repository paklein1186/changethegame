import { describe, expect, it } from "vitest";
import { ADMIN_NAV, ADMIN_REDIRECTS, adminRedirectTarget, isAdminNavActive, SUPERADMIN_ROUTES } from "@/lib/adminNav";

describe("adminNav", () => {
  it("six groupes, chaque page une seule fois", () => {
    expect(ADMIN_NAV).toHaveLength(6);
    const all = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.to));
    expect(new Set(all).size).toBe(all.length);
  });
  it("aucune ancienne adresse n'est encore dans la navigation", () => {
    const all = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.to));
    for (const old of Object.keys(ADMIN_REDIRECTS)) expect(all).not.toContain(`/admin/${old}`);
  });
  it("une ancienne adresse mène au bon onglet en gardant ses paramètres", () => {
    expect(adminRedirectTarget("system/roles", "")).toBe("/admin/community/users?tab=roles");
    expect(adminRedirectTarget("economy/ctg", "?q=abc&tab=old")).toBe("/admin/economy/treasury?q=abc&tab=ctg");
    expect(adminRedirectTarget("economy/milestones", "")).toBe("/admin");
    expect(adminRedirectTarget("community/guilds", "")).toBeNull();
  });
  it("chaque redirection vise une page de la navigation", () => {
    const all = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.to));
    for (const old of Object.keys(ADMIN_REDIRECTS)) {
      const to = adminRedirectTarget(old, "")!.split("?")[0];
      expect(all).toContain(to);
    }
  });
  it("les pages système restent aux superadmins, la liste des personnes aux admins", () => {
    expect(SUPERADMIN_ROUTES).toContain("/admin/system/feature-toggles");
    expect(SUPERADMIN_ROUTES).toContain("/admin/system/super-mode");
    expect(SUPERADMIN_ROUTES).not.toContain("/admin/community/users");
  });
  it("l'accueil n'est actif que sur lui-même", () => {
    expect(isAdminNavActive("/admin", "/admin")).toBe(true);
    expect(isAdminNavActive("/admin", "/admin/content/quests")).toBe(false);
    expect(isAdminNavActive("/admin/content/reports", "/admin/content/reports")).toBe(true);
    expect(isAdminNavActive("/admin/economy/treasury", "/admin/economy/treasury-x")).toBe(false);
  });
});
