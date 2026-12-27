import { describe, expect, it } from "vitest";
import { entityHref, groupJourneys, nextStep, progress, sortJourneys, stepHref, type Journey } from "../journeys";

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

  it("links profile steps to settings and initiative steps to the overview's « À compléter »", () => {
    const me = j({ journey: "profile", context_type: "PROFILE", context_id: "me" });
    expect(stepHref(me, { key: "linkedin", done: false }, "me")).toBe("/profile/enrich");
    expect(stepHref(j({ journey: "quest", context_type: "QUEST", context_id: "q" }), { key: "needs", done: false }, "me")).toBe("/quests/q?tab=opportunities");
    expect(stepHref(me, { key: "interests", done: false }, "me")).toBe("/me?tab=houses");
    const guild = j({ journey: "initiative", context_type: "GUILD", context_id: "g1" });
    expect(stepHref(guild, { key: "picture", done: false }, "me")).toBe("/guilds/g1?tab=overview&completer=picture");
    expect(stepHref(guild, { key: "members", done: false }, "me")).toBe("/guilds/g1/settings?tab=members");
    expect(stepHref(guild, { key: "first_need", done: false }, "me")).toBe("/guilds/g1?tab=overview&completer=first_need");
    const quest = j({ journey: "initiative", context_type: "QUEST", context_id: "q1" });
    expect(stepHref(quest, { key: "presentation", done: false }, "me")).toBe("/quests/q1?tab=explore&completer=presentation");
    expect(stepHref(quest, { key: "first_need", done: false }, "me")).toBe("/quests/q1?tab=explore&completer=first_need");
    const company = j({ journey: "initiative", context_type: "COMPANY", context_id: "c1" });
    expect(stepHref(company, { key: "picture", done: false }, "me")).toBe("/companies/c1?completer=picture");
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

  it("groups integrated networks into one card from two of them, in place of the most recent", () => {
    const net = (id: string) => j({ journey: "network", context_type: "GUILD", context_id: id, context_name: id, ref_id: null });
    const quest = j({ journey: "quest", context_type: "QUEST", context_id: "q" });
    const one = groupJourneys([quest, net("a")]);
    expect(one.map((i) => i.kind)).toEqual(["one", "one"]);
    const items = groupJourneys([net("a"), quest, net("b"), net("c")]);
    expect(items.map((i) => i.kind)).toEqual(["networks", "one"]);
    expect(items[0].kind === "networks" && items[0].journeys.map((x) => x.context_id)).toEqual(["a", "b", "c"]);
    expect(groupJourneys([quest, net("a"), net("b")]).map((i) => i.kind)).toEqual(["one", "networks"]);
  });

  it("treats needs and invitations as optional: never the next step, not counted, not keeping a journey open", () => {
    const steps = [{ key: "deposited", done: true }, { key: "validated", done: true }, { key: "profile", done: false }, { key: "first_quest", done: false }];
    const net = j({ journey: "network", context_type: "GUILD", steps });
    expect(nextStep(net)?.key).toBe("profile");
    expect(progress(net)).toEqual({ done: 2, total: 3 });
    const finished = j({ journey: "network", context_type: "GUILD", steps: steps.map((s) => (s.key === "profile" ? { ...s, done: true } : s)) });
    expect(nextStep(finished)).toBeUndefined();
    expect(sortJourneys([finished, net])).toEqual([net]);
    const initiative = j({ journey: "initiative", context_type: "GUILD", steps: [{ key: "presentation", done: true }, { key: "members", done: false }, { key: "first_need", done: false }] });
    expect(sortJourneys([initiative])).toEqual([]);
  });

  it("links each card to the quest, guild or organisation it is about, never to one's own profile", () => {
    const j = (context_type: string, context_id: string | null) => ({ journey: "initiative", context_type, context_id, steps: [] } as unknown as Journey);
    expect(entityHref(j("QUEST", "q1"))).toBe("/quests/q1");
    expect(entityHref(j("GUILD", "g1"))).toBe("/guilds/g1");
    expect(entityHref(j("COMPANY", "c1"))).toBe("/companies/c1");
    expect(entityHref(j("PROFILE", "u1"))).toBeNull();
    expect(entityHref(j("QUEST", null))).toBeNull();
  });
});

describe("ancienne page des jalons", () => {
  it("/me/milestones et ses notifications mènent à « Mes parcours » sur l'accueil", async () => {
    const { readFileSync } = await import("node:fs");
    const { JOURNEYS_HREF } = await import("../journeys");
    expect(JOURNEYS_HREF).toBe("/#parcours");
    expect(readFileSync("src/App.tsx", "utf8")).toMatch(/path="\/me\/milestones" element=\{<Navigate to=\{JOURNEYS_HREF\} replace \/>\}/);
    expect(readFileSync("src/hooks/useNotifications.tsx", "utf8")).not.toMatch(/\/me\/milestones/);
  });
});
