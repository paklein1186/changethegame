import { describe, expect, it } from "vitest";
import { closeRequestOutcome, closingSummary, isQuestClosed, isSubtaskBlocked, questCloseHref } from "../questClosing";

describe("clôture d'une quête", () => {
  it("compte les sous-tâches à trancher, celles venues du site de la guilde comprises", () => {
    const s = closingSummary([
      { status: "DONE" }, { status: "TODO" }, { status: "IN_PROGRESS" }, { status: "TODO", external_source: "trois-tiers" } as { status: string },
    ]);
    expect(s).toEqual({ total: 4, done: 1, remaining: 3 });
    expect(closingSummary([])).toEqual({ total: 0, done: 0, remaining: 0 });
  });

  it("une sous-tâche pas faite d'une quête close est bloquée", () => {
    expect(isSubtaskBlocked({ status: "TODO" }, true)).toBe(true);
    expect(isSubtaskBlocked({ status: "DONE" }, true)).toBe(false);
    expect(isSubtaskBlocked({ status: "TODO" }, false)).toBe(false);
  });

  it("une quête terminée, annulée ou datée est close", () => {
    expect(isQuestClosed({ status: "COMPLETED" })).toBe(true);
    expect(isQuestClosed({ status: "CANCELLED" })).toBe(true);
    expect(isQuestClosed({ status: "ACTIVE", closed_at: "2026-12-04T10:00:00Z" })).toBe(true);
    expect(isQuestClosed({ status: "ACTIVE" })).toBe(false);
    expect(isQuestClosed(null)).toBe(false);
  });

  it("Mon espace envoie vers la clôture de la quête, qui ne s'ouvre que pour ses responsables et une quête ouverte", () => {
    expect(questCloseHref("q1")).toBe("/quests/q1?cloturer=1");
    expect(closeRequestOutcome(true, { status: "ACTIVE" })).toBe("open");
    expect(closeRequestOutcome(false, { status: "ACTIVE" })).toBe("not_allowed");
    expect(closeRequestOutcome(true, { status: "COMPLETED" })).toBe("already_closed");
    expect(closeRequestOutcome(false, { status: "OPEN", closed_at: "2026-12-01" })).toBe("already_closed");
  });
});
