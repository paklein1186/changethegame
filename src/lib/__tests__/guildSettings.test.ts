import { describe, expect, it } from "vitest";
import {
  GUILD_SETTINGS_GROUPS, GUILD_SETTINGS_SECTIONS, TOOL_FEATURE_KEYS, duesModeUpdate, guildDuesMode, guildSettingsSections, mergeFeatures, resolveGuildSettingsTab,
} from "../guildSettingsSections";
import { territoryChanges } from "../guildTerritories";
import { linkActions, linkGroups, linkSide, linkState, linkTypesFor, otherEnd } from "../entityLinks";

const keys = (guild: { euro_membership_enabled?: boolean }, showEconomy = false, activeTab = "identity") =>
  guildSettingsSections(guild, { showEconomy, activeTab }).map((s) => s.key);

describe("rubriques des réglages de guilde", () => {
  it("garde toutes les pages d'avant, chacune dans une seule rubrique", () => {
    const tabs = GUILD_SETTINGS_SECTIONS.flatMap((s) => [...s.tabs] as string[]);
    expect(new Set(tabs).size).toBe(tabs.length);
    for (const tab of ["identity", "features", "governance", "membership", "membership-contributions", "adherents", "applications", "members", "roles", "services",
      "availability", "access", "defaults", "partnerships", "seats", "documents", "billing", "website", "mcp", "agent"]) expect(tabs).toContain(tab);
  });

  it("sépare ce qu'on règle de ce qu'on gère, sans rubrique hors groupe", () => {
    for (const s of GUILD_SETTINGS_SECTIONS) expect(GUILD_SETTINGS_GROUPS).toContain(s.group);
    const manage = GUILD_SETTINGS_SECTIONS.filter((s) => s.group === "manage").flatMap((s) => [...s.tabs] as string[]);
    expect(manage).toEqual(["members", "adherents", "applications", "partnerships", "seats", "quest-proposals"]);
  });

  it("garde valables les adresses des pages réunies à une autre", () => {
    expect(resolveGuildSettingsTab("services-display")).toBe("services");
    expect(resolveGuildSettingsTab("roles")).toBe("roles");
    expect(resolveGuildSettingsTab(null)).toBe("identity");
  });

  it("masque l'économie interne d'une guilde en euros, sans la rendre inaccessible", () => {
    expect(keys({ euro_membership_enabled: false })).toContain("economy");
    expect(keys({ euro_membership_enabled: true })).not.toContain("economy");
    expect(keys({ euro_membership_enabled: true }, true)).toContain("economy");
    expect(keys({ euro_membership_enabled: true }, false, "billing")).toContain("economy");
  });

  it("n'applique qu'une cotisation à la fois", () => {
    expect(guildDuesMode({})).toBe("none");
    expect(guildDuesMode({ enable_membership: true })).toBe("coins");
    expect(guildDuesMode({ euro_membership_enabled: true, enable_membership: true })).toBe("euros");
    expect(duesModeUpdate("none")).toEqual({ euro_membership_enabled: false, enable_membership: false });
    expect(duesModeUpdate("coins")).toEqual({ euro_membership_enabled: false, enable_membership: true });
    // Passer aux euros ne touche pas aux Coins : les euros l'emportent déjà partout.
    expect(duesModeUpdate("euros")).toEqual({ euro_membership_enabled: true });
  });

  it("n'efface pas les règles « Qui peut… » en enregistrant les outils", () => {
    const saved = { discussionTab: true, decisionProposerRole: "MEMBER", discussionAccess: "public" };
    expect(mergeFeatures(saved, { discussionTab: false })).toEqual({ ...saved, discussionTab: false });
    expect(mergeFeatures(null, { events: true })).toEqual({ events: true });
    for (const key of ["decisionProposerRole", "decisionMinLevel", "voteMinLevel"]) expect(TOOL_FEATURE_KEYS).not.toContain(key);
  });

  it("ne touche qu'aux territoires ajoutés ou retirés", () => {
    expect(territoryChanges(["a", "b"], ["b", "c"])).toEqual({ added: ["c"], removed: ["a"] });
    expect(territoryChanges(["a"], ["a"])).toEqual({ added: [], removed: [] });
  });
});

describe("entités liées", () => {
  const link = { status: "pending", requested_by: "guild", from_pack: false } as const;

  it("laisse accepter le côté qui n'a pas demandé", () => {
    expect(linkActions(link, "guild")).toEqual(["remove"]);
    expect(linkActions(link, "entity")).toEqual(["accept", "remove"]);
    expect(linkActions({ ...link, requested_by: "entity" }, "guild")).toEqual(["accept", "remove"]);
  });

  it("réserve la suspension à la guilde et protège les liens créés par un pack", () => {
    expect(linkActions({ ...link, status: "validated" }, "guild")).toEqual(["suspend", "remove"]);
    expect(linkActions({ ...link, status: "validated", from_pack: true }, "guild")).toEqual(["suspend"]);
    expect(linkActions({ ...link, status: "suspended" }, "entity")).toEqual([]);
    expect(linkActions({ ...link, status: "suspended" }, "guild")).toEqual(["resume", "remove"]);
  });

  it("termine un lien validé à sa date de fin", () => {
    const now = Date.parse("2027-01-01T00:00:00Z");
    expect(linkState({ status: "validated", ends_at: "2026-12-31T00:00:00Z" }, now)).toBe("ended");
    expect(linkState({ status: "validated", ends_at: "2027-01-02T00:00:00Z" }, now)).toBe("validated");
    expect(linkState({ status: "suspended", ends_at: "2026-12-31T00:00:00Z" }, now)).toBe("suspended");
  });

  it("trouve l'autre bout du lien selon le côté", () => {
    const l = { guild_id: "g1", entity_type: "GUILD", entity_id: "g2" } as const;
    expect(otherEnd(l, linkSide(l, "GUILD", "g1"))).toEqual({ type: "GUILD", id: "g2" });
    expect(otherEnd(l, linkSide(l, "GUILD", "g2"))).toEqual({ type: "GUILD", id: "g1" });
    expect(linkTypesFor("TERRITORY")).toEqual(["territorial_support"]);
  });

  it("met la structure porteuse à part, jamais parmi les membres, et seulement pour une organisation", () => {
    expect(linkTypesFor("COMPANY")).toContain("holder");
    expect(linkTypesFor("GUILD")).not.toContain("holder");
    const links = [
      { id: "1", side: "guild", link_type: "member" },
      { id: "2", side: "guild", link_type: "holder" },
      { id: "3", side: "entity", link_type: "holder" },
      { id: "4", side: "entity", link_type: "member" },
    ] as const;
    expect(linkGroups([...links]).map((g) => [g.key, g.items.map((l) => l.id)])).toEqual([
      ["holder", ["2"]], ["inside", ["1"]], ["carries", ["3"]], ["belongsTo", ["4"]],
    ]);
    expect(linkGroups([links[0]]).map((g) => g.key)).toEqual(["inside"]);
  });
});
