import { describe, expect, it } from "vitest";
import { guildAgents, isFreeInGuild, type GuildAgentRow, type MyGuild } from "@/lib/guildAgents";

const g1: MyGuild = { id: "g1", name: "Une", logo: null, isAdmin: false };
const g2: MyGuild = { id: "g2", name: "Deux", logo: null, isAdmin: true };
const row = (over: Partial<GuildAgentRow> & { agent_id: string }): GuildAgentRow => ({
  unit_id: "g1", free_for: "nobody", admitted_by_user_id: "u",
  agents: { id: over.agent_id, name: `Agent ${over.agent_id}`, avatar_url: null, creator_user_id: "u", owner_type: null, owner_id: null },
  ...over,
});

describe("agents accessibles par mes guildes", () => {
  it("suit la gratuité réglée par la guilde", () => {
    expect(isFreeInGuild(row({ agent_id: "a", free_for: "members" }), g1)).toBe(true);
    expect(isFreeInGuild(row({ agent_id: "a", free_for: "admins" }), g1)).toBe(false);
    expect(isFreeInGuild(row({ agent_id: "a", free_for: "admins", unit_id: "g2" }), g2)).toBe(true);
    // Rattaché par quelqu'un d'autre que son créateur : jamais gratuit.
    expect(isFreeInGuild(row({ agent_id: "a", free_for: "members", admitted_by_user_id: "x" }), g1)).toBe(false);
  });

  it("montre un agent une seule fois, là où il est gratuit, sans les agents déjà engagés", () => {
    const list = guildAgents([
      row({ agent_id: "a", unit_id: "g1" }),
      row({ agent_id: "a", unit_id: "g2", free_for: "admins" }),
      row({ agent_id: "b", unit_id: "g1" }),
      row({ agent_id: "c", unit_id: "autre" }),
    ], [g1, g2], new Set(["b"]));
    expect(list.map((a) => [a.id, a.guild.id, a.free, a.otherGuilds])).toEqual([["a", "g2", true, 1]]);
  });
});
