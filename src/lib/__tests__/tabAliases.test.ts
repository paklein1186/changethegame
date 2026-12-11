import { describe, expect, it } from "vitest";
import { availableTab, PAGE_TABS, resolveTab } from "../tabAliases";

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
    expect(resolveTab("company", "partners")).toEqual({ tab: "partnerships" });
    expect(resolveTab("me", "contributions")).toEqual({ tab: "ovn" });
  });

  it("never leaves the page empty", () => {
    expect(resolveTab("guild", "human-interactions")).toEqual({ tab: "overview" });
    expect(resolveTab("quest", "nope")).toEqual({ tab: "explore" });
    expect(resolveTab("me", null)).toEqual({ tab: "profile" });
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
});
