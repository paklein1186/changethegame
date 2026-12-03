import { describe, expect, it } from "vitest";
import { guildDuesErrorKey, guildDuesGate, guildHasDuesRules } from "@/hooks/useGuildMembership";

// Même règle que guild_members_only_allows (supabase/tests/guild_members_only_creation.sql).
const gate = (guild: Parameters<typeof guildDuesGate>[0], rule: Parameters<typeof guildDuesGate>[1], duesInOrder?: boolean, isAdmin = false) =>
  guildDuesGate(guild, rule, { isAdmin, duesInOrder });

describe("règles réservées aux adhérents à jour", () => {
  const euros = { members_only_voting: true, members_only_quests: true, members_only_events: true, euro_membership_enabled: true };

  it("ne restreint rien quand la case n'est pas cochée, et laisse toujours passer les admins", () => {
    expect(gate({ euro_membership_enabled: true }, "quests")).toBe("allowed");
    expect(gate(euros, "events", false, true)).toBe("allowed");
  });

  it("en euros comme en Coins, lit la cotisation en ordre", () => {
    for (const rule of ["voting", "quests", "events"] as const) {
      expect(gate(euros, rule)).toBe("dues_required");
      expect(gate(euros, rule, false)).toBe("dues_required");
      expect(gate(euros, rule, true)).toBe("allowed");
    }
    const coins = { members_only_quests: true, enable_membership: true };
    expect(gate(coins, "quests", false)).toBe("dues_required");
    expect(gate(coins, "quests", true)).toBe("allowed");
  });

  it("sans cotisation, il n'y a rien à payer", () => {
    expect(gate({ members_only_quests: true, members_only_voting: true }, "quests")).toBe("allowed");
    expect(guildHasDuesRules({ members_only_quests: true })).toBe(false);
    expect(guildHasDuesRules(euros)).toBe(true);
    expect(guildHasDuesRules({ euro_membership_enabled: true })).toBe(false);
  });

  it("traduit le refus de la base", () => {
    expect(guildDuesErrorKey("members_only_quests")).toBe("guildDuesRules.questsRefused");
    expect(guildDuesErrorKey("members_only_events")).toBe("guildDuesRules.eventsRefused");
    expect(guildDuesErrorKey("autre erreur")).toBeNull();
  });
});
