import { describe, expect, it } from "vitest";
import { newsLink, newsPlace } from "@/lib/networkNews";

describe("networkNews", () => {
  it("links an update to its quest's updates and a post to where it was written", () => {
    expect(newsLink({ kind: "quest_update", quest_id: "q", guild_id: "g", author_id: "u" })).toBe("/quests/q?tab=updates");
    expect(newsLink({ kind: "post", quest_id: "q", guild_id: "g", author_id: "u" })).toBe("/quests/q?tab=activity");
    expect(newsLink({ kind: "post", quest_id: null, guild_id: "g", author_id: "u" })).toBe("/guilds/g?tab=discussions");
    expect(newsLink({ kind: "post", quest_id: null, guild_id: null, author_id: "u" })).toBe("/users/u");
  });
  it("names the place", () => {
    expect(newsPlace({ quest_title: "Jardin", guild_name: "Trois-Tiers" })).toBe("Jardin · Trois-Tiers");
    expect(newsPlace({ quest_title: null, guild_name: null })).toBeNull();
  });
});
