import { describe, expect, it } from "vitest";
import { POD_FALLBACK_PATH, isPodActivity, isPodType, podIdFromPath, podRedirectTarget } from "../hiddenPods";

describe("anciennes adresses de pods", () => {
  it("lit l'identifiant du pod, réglages compris", () => {
    expect(podIdFromPath("/pods/abc")).toBe("abc");
    expect(podIdFromPath("/pods/abc/settings")).toBe("abc");
    expect(podIdFromPath("/pods")).toBeNull();
    expect(podIdFromPath("/pods/")).toBeNull();
  });

  it("reconnaît les types et activités de pods", () => {
    expect(isPodType("POD")).toBe(true);
    expect(isPodType("pod")).toBe(true);
    expect(isPodType("GUILD")).toBe(false);
    expect(isPodType(null)).toBe(false);
    expect(isPodActivity({ action_type: "pod_joined", target_type: "pod" })).toBe(true);
    expect(isPodActivity({ action_type: "followed", target_type: "POD" })).toBe(true);
    expect(isPodActivity({ action_type: "guild_joined", target_type: "guild" })).toBe(false);
  });

  it("mène à la quête du pod, sinon à Mon espace", () => {
    expect(podRedirectTarget("q1")).toBe("/quests/q1");
    expect(podRedirectTarget(null)).toBe(POD_FALLBACK_PATH);
    expect(podRedirectTarget(undefined)).toBe("/work");
  });
});
