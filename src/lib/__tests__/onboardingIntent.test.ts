import { describe, expect, it } from "vitest";
import { destinationAfterOnboarding, isIntent, profileFromIntent } from "../onboardingIntent";

describe("onboarding by intention", () => {
  it("opens the journey matching the intention", () => {
    expect(destinationAfterOnboarding("network", null)).toBe("/integrer");
    expect(destinationAfterOnboarding("register_org", null)).toBe("/onboarding/organization");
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
});
