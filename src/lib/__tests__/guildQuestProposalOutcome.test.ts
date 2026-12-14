import { describe, expect, it, vi } from "vitest";
import { proposalOutcome, readGuildQuestProposal } from "@/lib/guildQuestProposalOutcome";

describe("issue d'une quête proposée à une guilde", () => {
  it("donne la quête seulement quand la proposition est activée", () => {
    expect(proposalOutcome({ status: "accepted", quest_id: "q1" })).toEqual({ status: "accepted", questId: "q1" });
    expect(proposalOutcome({ status: "pending", quest_id: null })).toEqual({ status: "pending", questId: null });
    expect(proposalOutcome({ status: "declined", quest_id: "q1" })).toEqual({ status: "declined", questId: null });
    expect(proposalOutcome(null)).toEqual({ status: "pending", questId: null });
  });

  it("relit la proposition par son id, et ne lit rien sans id", async () => {
    const maybeSingle = vi.fn(async () => ({ data: { status: "accepted", quest_id: "q9" }, error: null }));
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    expect(await readGuildQuestProposal({ from }, "gqp1")).toEqual({ status: "accepted", questId: "q9" });
    expect(from).toHaveBeenCalledWith("guild_quest_proposals");
    expect(eq).toHaveBeenCalledWith("id", "gqp1");

    from.mockClear();
    expect(await readGuildQuestProposal({ from }, "")).toEqual({ status: "pending", questId: null });
    expect(from).not.toHaveBeenCalled();
  });
});
