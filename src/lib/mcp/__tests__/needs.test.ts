import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decisionPreview, isDecisionConfirmed, needResponseNews, needsFound, newsSince, proposalTerms } from "../needs";

const detail = (o: Record<string, unknown> = {}) => ({
  role: "manager", can_decide: true,
  proposal: { id: "p1", title: "Tenue des comptes", description: "Deux jours par mois", status: "PENDING", requested_credits: 40, requested_fiat: 0 },
  need: { id: "n1", title: "Comptabilité", status: "OPEN", requires_discovery_call: false },
  quest: { id: "q1", title: "Jardin partagé", closed: false },
  porteuse: { user_id: "u2", name: "Camille" },
  responders: [{ name: "Camille", role: "porteuse", status: "accepted" }],
  ...o,
});

describe("MCP besoins", () => {
  it("lists needs with their links and flags the user's own quests and answers", () => {
    const [n] = needsFound([{ need_id: "n1", title: "Comptabilité", description: "x".repeat(400), quest_id: "q1", quest_title: "Jardin",
      guild_id: null, territory_names: ["Yonne"], match_label: "Comptabilité", is_mine: false, my_proposal_pending: true }]);
    expect(n.url).toBe("https://changethegame.xyz/quests/q1?tab=explore#need-n1");
    expect(n.description.length).toBe(280);
    expect(n).toMatchObject({ guild: null, matches_skill: "Comptabilité", i_already_answered: true, is_my_quest: false });
  });

  it("asks nothing unless the user gave an amount, in the currency they chose", () => {
    expect(proposalTerms("free", 50)).toEqual({ p_currency: "CREDITS", p_requested_credits: 0, p_requested_fiat: 0 });
    expect(proposalTerms("credits", 30)).toMatchObject({ p_currency: "CREDITS", p_requested_credits: 30 });
    expect(proposalTerms("euros", -5)).toEqual({ p_currency: "FIAT", p_requested_credits: 0, p_requested_fiat: 0 });
  });

  it("confirms only the chosen decision's word, typed in capitals", () => {
    expect(isDecisionConfirmed("accept", " ACCEPT ")).toBe(true);
    for (const t of ["oui", "accept", "Accept", "DECLINE", "", null]) expect(isDecisionConfirmed("accept", t)).toBe(false);
    expect(isDecisionConfirmed("reject", "DECLINE")).toBe(true);
    expect(isDecisionConfirmed("reject", "ACCEPT")).toBe(false);
  });

  it("says what accepting costs before the user confirms, and blocks what the base would refuse", () => {
    const p = decisionPreview(detail(), "accept");
    expect(p.blocked).toBeNull();
    expect(p.confirmation_word).toBe("ACCEPT");
    expect(p.effects.join(" ")).toContain("40 credits are paid now from the quest's escrow");
    expect(decisionPreview(detail({ can_decide: false }), "accept").blocked).toMatch(/only the quest's leads/);
    expect(decisionPreview(detail({ proposal: { id: "p1", status: "ACCEPTED" } }), "reject").blocked).toMatch(/already accepted/);
    expect(decisionPreview(detail({ quest: { id: "q1", closed: true } }), "accept").blocked).toMatch(/closed/);
  });

  it("reports only the user's decided responses since the last check, newest first", () => {
    const news = needResponseNews([
      { id: "a", title: "A", status: "ACCEPTED", need_id: "n", updated_at: "2026-12-20T10:00:00Z" },
      { id: "b", title: "B", status: "PENDING", need_id: "n", updated_at: "2026-12-27T10:00:00Z" },
      { id: "c", title: "C", status: "REJECTED", need_id: "n", updated_at: "2026-12-27T09:00:00Z" },
      { id: "d", title: "D", status: "ACCEPTED", need_id: null, updated_at: "2026-12-27T09:00:00Z" },
      { id: "e", title: "E", status: "ACCEPTED", need_id: "n", updated_at: "2026-12-01T09:00:00Z" },
    ], "2026-12-15T00:00:00Z");
    expect(news.map((x) => x.response)).toEqual(["C", "A"]);
    expect(news[0].url).toBe("https://changethegame.xyz/apports/c");
  });

  it("counts news from the last check, 7 days by default and 90 at most", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(newsSince(null, now)).toBe("2026-12-21T12:00:00.000Z");
    expect(newsSince("2026-12-27T08:00:00Z", now)).toBe("2026-12-27T08:00:00.000Z");
    expect(newsSince("2020-01-01", now)).toBe("2026-09-29T12:00:00.000Z");
    expect(newsSince("pas une date", now)).toBe("2026-12-21T12:00:00.000Z");
  });

  it("decides only after a preview and the user's word, and through the same base function as the screen", () => {
    const tool = readFileSync("src/lib/mcp/tools/decide-need-response.ts", "utf8");
    expect(tool.indexOf("isDecisionConfirmed")).toBeLessThan(tool.indexOf('rpc("decide_quest_proposal"'));
    expect(tool).toContain('rpc("notify_need_response_decided"');
    expect(tool).not.toMatch(/from\("quest_proposals"\)\s*\.update/);
  });
});
