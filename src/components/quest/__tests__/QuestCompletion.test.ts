import { describe, expect, it } from "vitest";
import { candidateReasons, initialSelection, type CompletionCandidate } from "@/components/quest/QuestCompletion";

const c = (over: Partial<CompletionCandidate>): CompletionCandidate => ({
  user_id: "u", is_creator: false, participant_status: null, subtasks_done: 0, contributions: 0, suggested: false, credited: false, ...over,
});

describe("Terminer une quête", () => {
  it("coche d'office les personnes proposées par la base", () => {
    const list = [c({ user_id: "a", suggested: true }), c({ user_id: "b" })];
    expect([...initialSelection(list)]).toEqual(["a"]);
  });

  it("une quête déjà terminée rouvre sur la liste enregistrée, pas sur la proposition", () => {
    const list = [c({ user_id: "a", suggested: true }), c({ user_id: "b", credited: true })];
    expect([...initialSelection(list)]).toEqual(["b"]);
  });

  it("dit ce qui relie chaque personne à la quête", () => {
    expect(candidateReasons(c({ is_creator: true, participant_status: "ACCEPTED", subtasks_done: 2 })))
      .toEqual([{ key: "creator" }, { key: "participant" }, { key: "subtasks", count: 2 }]);
    expect(candidateReasons(c({ participant_status: "PENDING" }))).toEqual([{ key: "pending" }]);
    expect(candidateReasons(c({}))).toEqual([{ key: "assigned" }]);
  });
});
