import { describe, expect, it } from "vitest";
import { destinationAfterOnboarding, isIntent, profileFromIntent, startForPosture } from "../onboardingIntent";

describe("onboarding by intention", () => {
  it("opens the journey matching the intention", () => {
    expect(destinationAfterOnboarding("network", null)).toBe("/integrer");
    expect(destinationAfterOnboarding("register_org", null)).toBe("/initiative?pour=organisation");
    expect(destinationAfterOnboarding("join_quest", null)).toBe("/explore?tab=quests");
    expect(destinationAfterOnboarding(null, null)).toBe("/");
  });

  it("returns first to the page the person came from, never to another site", () => {
    expect(destinationAfterOnboarding("network", "/rejoindre/g1")).toBe("/rejoindre/g1");
    expect(destinationAfterOnboarding("network", "//evil.example")).toBe("/integrer");
    expect(destinationAfterOnboarding("network", "https://evil.example")).toBe("/integrer");
  });

  it("keeps a persona already chosen and derives the role from the intention", () => {
    expect(profileFromIntent("network", "CREATIVE")).toEqual({ persona_type: "CREATIVE", role: "ECOSYSTEM_BUILDER" });
    expect(profileFromIntent("skills", null)).toEqual({ persona_type: "HYBRID", role: "GAMECHANGER" });
    expect(profileFromIntent("join_guild", "UNSET")).toEqual({ persona_type: "IMPACT", role: "GAMECHANGER" });
  });

  it("recognises only known intentions", () => {
    expect(isIntent("claim")).toBe(true);
    expect(isIntent("admin")).toBe(false);
    expect(isIntent(null)).toBe(false);
  });

  it("lets the door chosen on the public home answer the first question", () => {
    expect(startForPosture("initiative", null, null)).toEqual({ redirect: "/initiative" });
    expect(startForPosture("territory", null, null)).toEqual({ redirect: "/initiative?pour=communaute" });
    expect(startForPosture("contributor", null, null)).toEqual({ redirect: "/competences" });
    expect(startForPosture("organization", null, null)).toEqual({ redirect: "/initiative?pour=organisation" });
    expect(startForPosture("explorer", null, null)).toEqual({ intent: "discover" });
    expect(startForPosture(null, null, null)).toBeNull();
  });

  it("keeps an intention in the address or a pending invitation first", () => {
    expect(startForPosture("initiative", "join_guild", null)).toBeNull();
    expect(startForPosture("initiative", null, "/rejoindre/trois-tiers")).toBeNull();
  });
});
