import { describe, expect, it } from "vitest";
import { pendingHref, sortPending, type PendingAction } from "../pendingActions";

const row = (over: Partial<PendingAction>): PendingAction => ({
  kind: "booking", context_type: "PROFILE", context_id: "me", context_name: null, total: 1, first_id: "b1", ...over,
});

describe("pendingHref", () => {
  it("opens a single booking, or the list when several wait", () => {
    expect(pendingHref(row({}))).toBe("/bookings/b1");
    expect(pendingHref(row({ total: 3 }))).toBe("/work?tab=bookings");
  });

  it("sends guild admins to the settings tab where they decide", () => {
    expect(pendingHref(row({ kind: "role_request", context_type: "GUILD", context_id: "g" }))).toBe("/guilds/g/settings?tab=roles");
    expect(pendingHref(row({ kind: "guild_application", context_type: "GUILD", context_id: "g" }))).toBe("/guilds/g/settings?tab=applications");
    expect(pendingHref(row({ kind: "link_guild", context_type: "GUILD", context_id: "g" }))).toBe("/guilds/g/settings?tab=partnerships");
    expect(pendingHref(row({ kind: "quest_proposal", context_type: "GUILD", context_id: "g" }))).toBe("/guilds/g/settings?tab=quest-proposals");
  });

  it("sends referents to the guild's join page, where seats and badges are managed", () => {
    expect(pendingHref(row({ kind: "free_seat", context_type: "GUILD", context_id: "g" }))).toBe("/rejoindre/g");
    expect(pendingHref(row({ kind: "affiliation", context_type: "GUILD", context_id: "g" }))).toBe("/rejoindre/g");
  });

  it("answers a proposed link from the named entity's own settings", () => {
    expect(pendingHref(row({ kind: "link_entity", context_type: "COMPANY", context_id: "c" }))).toBe("/companies/c/settings?tab=partnerships");
    expect(pendingHref(row({ kind: "link_entity", context_type: "GUILD", context_id: "g" }))).toBe("/guilds/g/settings?tab=partnerships");
    expect(pendingHref(row({ kind: "link_quest", context_type: "QUEST", context_id: "q" }))).toBe("/quests/q/settings?tab=register");
  });

  it("sends a co-host request to the Quests tab of the organisation asked", () => {
    expect(pendingHref(row({ kind: "quest_cohost", context_type: "GUILD", context_id: "g" }))).toBe("/guilds/g?tab=quests");
    expect(pendingHref(row({ kind: "quest_cohost", context_type: "COMPANY", context_id: "c" }))).toBe("/companies/c?tab=quests");
  });

  it("sends a return from an adaptation to the original quest's page", () => {
    expect(pendingHref(row({ kind: "quest_return", context_type: "QUEST", context_id: "q" }))).toBe("/quests/q#retours");
  });

  it("opens the integration draft itself", () => {
    expect(pendingHref(row({ kind: "integration_draft", first_id: "d1" }))).toBe("/integrer/d1");
  });
});

describe("sortPending", () => {
  it("puts what makes others wait first and drops unknown kinds", () => {
    const sorted = sortPending([
      row({ kind: "skill_to_confirm" }),
      row({ kind: "free_seat", context_name: "B" }),
      row({ kind: "booking" }),
      row({ kind: "free_seat", context_name: "A" }),
      row({ kind: "new_kind" as never }),
    ]);
    expect(sorted.map((r) => `${r.kind}${r.context_name ?? ""}`)).toEqual(["booking", "free_seatA", "free_seatB", "skill_to_confirm"]);
  });
});
