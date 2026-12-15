import { describe, expect, it } from "vitest";
import { availableTab, PAGE_TABS, resolveTab, SPACE_TABS_FROM_SETTINGS, spaceUrlForSettingsTab } from "../tabAliases";

describe("tab aliases", () => {
  it("keeps a tab that exists", () => {
    expect(resolveTab("guild", "work")).toEqual({ tab: "work" });
    expect(resolveTab("quest", "activity")).toEqual({ tab: "activity" });
  });

  it("leads old tab names to the tab and section that hold their content", () => {
    expect(resolveTab("guild", "services")).toEqual({ tab: "work" });
    expect(resolveTab("guild", "discussions")).toEqual({ tab: "activity", section: "discussions" });
    expect(resolveTab("guild", "rituals")).toEqual({ tab: "activity", section: "rituals" });
    expect(resolveTab("quest", "contract")).toEqual({ tab: "work", section: "contract" });
    expect(resolveTab("quest", "subtasks")).toEqual({ tab: "work", section: "tasks" });
    expect(resolveTab("quest", "documents")).toEqual({ tab: "activity", section: "documents" });
    expect(resolveTab("company", "partners")).toEqual({ tab: "partnerships" });
    expect(resolveTab("work", "guilds")).toEqual({ tab: "teams" });
    expect(resolveTab("work", "ovn")).toEqual({ tab: "contributions" });
  });

  it("never leaves the page empty", () => {
    expect(resolveTab("guild", "human-interactions")).toEqual({ tab: "overview" });
    expect(resolveTab("quest", "nope")).toEqual({ tab: "explore" });
    // Pods masqués (décision de PA du 2026-12-15) : l'ancien onglet Pods d'une quête mène à sa présentation.
    expect(resolveTab("quest", "pods")).toEqual({ tab: "explore" });
    expect(resolveTab("me", null)).toEqual({ tab: "profile" });
    expect(resolveTab("work", "nope")).toEqual({ tab: "tasks" });
  });

  it("lets an explicit section win", () => {
    expect(resolveTab("guild", "activity", "decisions")).toEqual({ tab: "activity", section: "decisions" });
  });

  it("falls back when the tab is not offered to this person", () => {
    expect(availableTab("quest", "work", () => false)).toBe("explore");
    expect(availableTab("quest", "work", () => true)).toBe("work");
  });

  it("only aliases towards real tabs", () => {
    for (const cfg of Object.values(PAGE_TABS)) {
      for (const target of Object.values(cfg.aliases)) expect(cfg.tabs).toContain(target.tab);
      expect(cfg.tabs).toContain(cfg.fallback);
    }
  });

  it("sends the settings tabs that moved to « Mon espace » to the equivalent tab", () => {
    const url = (q: string) => spaceUrlForSettingsTab(new URLSearchParams(q));
    expect(url("tab=wallet")).toBe("/work?tab=wallet");
    expect(url("tab=guilds")).toBe("/work?tab=teams");
    expect(url("tab=contributions")).toBe("/work?tab=contributions");
    expect(url("tab=wallet&coins_success=true&session_id=cs_1")).toBe("/work?tab=wallet&coins_success=true&session_id=cs_1");
    expect(url("tab=starred")).toBe("/work?tab=starred");
    expect(url("tab=referrals")).toBe("/work?tab=wallet");
    expect(url("tab=account")).toBeNull();
    expect(url("")).toBeNull();
    for (const [from, to] of Object.entries(SPACE_TABS_FROM_SETTINGS)) {
      expect(PAGE_TABS.work.tabs).toContain(to);
      expect(PAGE_TABS.me.tabs).not.toContain(from);
    }
  });
});
