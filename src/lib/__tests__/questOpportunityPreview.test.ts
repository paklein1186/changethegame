import { describe, expect, it } from "vitest";
import { pickQuestOpportunities } from "@/lib/questOpportunityPreview";

const row = (match_id: string, need_label: string, helper_id: string, score: number, extra: Record<string, unknown> = {}) => ({
  match_id, quest_id: "q1", direction: "help_for_you", need_label, helper_id, score, my_verdict: null as string | null, ...extra,
});

describe("pickQuestOpportunities", () => {
  it("montre une piste par besoin d'abord, puis les suivantes, sans répéter une personne", () => {
    const rows = [
      row("a", "Lieux pilotes", "h1", 0.9),
      row("b", "Lieux pilotes", "h2", 0.85),
      row("c", "Coordination", "h1", 0.8),
      row("d", "Formateurs", "h3", 0.7),
    ];
    const { shown, total } = pickQuestOpportunities(rows, "q1");
    expect(shown.map((o) => o.match_id)).toEqual(["a", "d", "b"]);
    expect(total).toBe(4);
  });

  it("ignore les autres quêtes, les pistes écartées et celles où c'est moi qui pourrais aider", () => {
    const rows = [
      row("a", "Lieux", "h1", 0.9, { quest_id: "q2" }),
      row("b", "Lieux", "h2", 0.8, { my_verdict: "not_relevant" }),
      row("c", "Lieux", "me", 0.7, { direction: "you_can_help" }),
      row("d", "Financements", "h4", 0.6),
    ];
    const { shown, total } = pickQuestOpportunities(rows, "q1");
    expect(shown.map((o) => o.match_id)).toEqual(["d"]);
    expect(total).toBe(1);
  });
});
