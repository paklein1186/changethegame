import { describe, expect, it } from "vitest";
import { awaitingDecisions, awaitingJourneySteps, awaitingQuestTasks, groupHelpers } from "../awaiting";

const opp = (o: Record<string, unknown>): Record<string, unknown> => ({
  match_id: "m1", direction: "help_for_you", quest_id: "q1", quest_title: "Jardin partagé", need_label: "Comptabilité",
  need_kind: "skill", helper_type: "profile", helper_id: "u2", helper_name: "Camille", capability_label: "Comptabilité",
  capability_status: "confirmed", reason_fr: "Compétence confirmée", reason_en: "Confirmed skill", my_verdict: null,
  capability_service_url: "/services/s1?sujet=c1", request_sent: false, done: false, ...o,
});

describe("MCP « ce qui m'attend »", () => {
  it("puts decisions others wait for first, each with the link where the user answers", () => {
    const out = awaitingDecisions([
      { kind: "skill_to_confirm", context_type: "PROFILE", context_id: "u1", context_name: null, total: 2, first_id: "c1" },
      { kind: "booking", context_type: "PROFILE", context_id: "u1", context_name: null, total: 1, first_id: "b1" },
      { kind: "unknown_future_kind", context_type: "X", context_id: null, context_name: null, total: 3, first_id: "x" },
    ]);
    expect(out.map((d) => d.kind)).toEqual(["booking", "skill_to_confirm"]);
    expect(out[0].url).toBe("https://changethegame.xyz/bookings/b1");
  });

  it("gives no link to a step that waits for someone else", () => {
    const out = awaitingJourneySteps([
      { journey: "claim", context_type: "GUILD", context_id: "g1", context_name: "Lieu", ref_id: null, ref_name: null,
        steps: [{ key: "requested", done: true }, { key: "accepted", done: false }], started_at: "2026-12-01" },
    ], "u1");
    expect(out[0]).toMatchObject({ next_step: "accepted", url: null, waiting_for_someone_else: true, progress: "1/2" });
  });

  it("lists only quests with tasks for the user, soonest due first", () => {
    const out = awaitingQuestTasks([
      { quest_id: "a", title: "A", my_open_tasks: 1, next_task_due: "2027-02-01" },
      { quest_id: "b", title: "B", my_open_tasks: 0 },
      { quest_id: "c", title: "C", my_open_tasks: 2, next_task_due: "2027-01-10" },
    ]);
    expect(out.map((q) => q.quest)).toEqual(["C", "A"]);
  });
});

describe("MCP « qui pourrait aider ? »", () => {
  it("groups helpers by quest and need and keeps the booking link with its topic", () => {
    const [q] = groupHelpers([opp({}), opp({ match_id: "m2", helper_id: "u3", helper_name: "Sam", capability_status: "inferred" })]);
    expect(q.needs).toHaveLength(1);
    expect(q.needs[0].helpers.map((h: { confirmed_by_them: boolean }) => h.confirmed_by_them)).toEqual([true, false]);
    expect(q.needs[0].helpers[0].book_url).toBe("https://changethegame.xyz/services/s1?sujet=c1");
    expect(q.needs[0].helpers[0].url).toBe("https://changethegame.xyz/users/u2");
  });

  it("only shows matches on quests the user leads and leaves dismissed ones out", () => {
    const out = groupHelpers([
      opp({ direction: "you_can_help" }),
      opp({ direction: "platform" }),
      opp({ my_verdict: "not_relevant" }),
    ]);
    expect(out).toEqual([]);
  });

  it("filters by quest and need, and speaks the user's language", () => {
    const rows = [opp({}), opp({ match_id: "m3", quest_id: "q2", need_label: "Graphisme" })];
    expect(groupHelpers(rows, "q2")).toHaveLength(1);
    expect(groupHelpers(rows, "", "graph")[0].quest_id).toBe("q2");
    expect(groupHelpers(rows, "q1", "", "en")[0].needs[0].helpers[0].why).toBe("Confirmed skill");
  });
});
