import { describe, expect, it } from "vitest";
import { nextStep, progress, sortJourneys, stepHref, type Journey } from "../journeys";

const j = (over: Partial<Journey>): Journey => ({
  journey: "seats", context_type: "COMPANY", context_id: "c", context_name: "Coopé", ref_id: "g", ref_name: "Guilde",
  steps: [{ key: "paid", done: true }, { key: "assign", done: false }], started_at: "2026-12-01", ...over,
});

describe("journeys", () => {
  it("finds the first step not done and counts progress", () => {
    const seats = j({});
    expect(nextStep(seats)?.key).toBe("assign");
    expect(progress(seats)).toEqual({ done: 1, total: 2 });
  });

  it("links each step to the screen where it is done", () => {
    expect(stepHref(j({}), { key: "assign", done: false }, "me")).toBe("/rejoindre/g");
    expect(stepHref(j({}), { key: "entity_profile", done: false }, "me")).toBe("/companies/c/settings");
    expect(stepHref(j({ journey: "quest", context_type: "QUEST", context_id: "q" }), { key: "needs_reviewed", done: false }, "me")).toBe("/quests/q?tab=explore");
    expect(stepHref(j({ journey: "skills", context_type: "PROFILE", context_id: "me" }), { key: "confirm", done: false }, "me")).toBe("/users/me");
  });

  it("gives no link to a step that waits for someone else", () => {
    expect(stepHref(j({ journey: "claim", context_type: "GUILD" }), { key: "accepted", done: false }, "me")).toBeNull();
    expect(stepHref(j({ journey: "skills" }), { key: "first_booking", done: false }, "me")).toBeNull();
  });

  it("sends a pending network dossier to its review page, and nowhere before the guild exists", () => {
    const draft = j({ journey: "network", context_type: "DRAFT", context_id: null, ref_id: "d1" });
    expect(stepHref(draft, { key: "validated", done: false }, "me")).toBe("/integrer/d1");
    expect(stepHref(draft, { key: "profile", done: false }, "me")).toBeNull();
  });

  it("drops finished or unknown journeys and shows the latest first", () => {
    const rows = sortJourneys([
      j({ context_name: "old", started_at: "2026-11-01" }),
      j({ context_name: "done", steps: [{ key: "paid", done: true }] }),
      j({ context_name: "new", started_at: "2026-12-10" }),
      j({ journey: "unknown" as never }),
    ]);
    expect(rows.map((r) => r.context_name)).toEqual(["new", "old"]);
  });
});
