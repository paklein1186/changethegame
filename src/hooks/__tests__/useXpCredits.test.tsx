import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const toast = vi.fn();
const tParams: [string, unknown][] = [];
const t = (k: string, params?: unknown) => {
  if (params !== undefined) tParams.push([k, params]);
  return k;
};

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t }),
}));

import { useXpCredits } from "@/hooks/useXpCredits";
import { useQuestCompletionRewards, useRewardOps } from "@/hooks/useQuestCompletionRewards";
import { questCompletionRewards, validatedTaskRewards } from "@/lib/questClosingRewards";

beforeEach(() => {
  rpc.mockReset();
  toast.mockReset();
  tParams.length = 0;
});

describe("useXpCredits().claimReward", () => {
  it("demande le gain à la base avec un genre et un identifiant, sans montant", async () => {
    rpc.mockResolvedValue({ data: { kind: "governance_vote", lines: [{ user_id: "u", type: "GOVERNANCE_VOTE_CAST", xp: 3, credits: 0 }], xp: 3, credits: 0 }, error: null });
    const { result } = renderHook(() => useXpCredits());
    const res = await result.current.claimReward("governance_vote", "d1");
    expect(rpc).toHaveBeenCalledWith("claim_xp_reward", { p_kind: "governance_vote", p_entity_id: "d1" });
    expect(res?.xp).toBe(3);
    // Le toast garde le montant versé par la base.
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "+3 XP" }));
  });

  it("reste silencieux quand on le demande, et ne fait rien sans identifiant", async () => {
    rpc.mockResolvedValue({ data: { kind: "quest_created", lines: [{ user_id: "u", type: "QUEST_CREATED", xp: 5, credits: 0 }], xp: 5, credits: 0 }, error: null });
    const { result } = renderHook(() => useXpCredits());
    await result.current.claimReward("quest_created", "q1", false);
    expect(toast).not.toHaveBeenCalled();
    expect(await result.current.claimReward("quest_created", undefined)).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("n'annonce rien quand la base refuse ou a déjà payé", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Cette tâche n'est pas faite" } });
    rpc.mockResolvedValueOnce({ data: { kind: "subtask_completed", lines: [], xp: 0, credits: 0 }, error: null });
    const { result } = renderHook(() => useXpCredits());
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await result.current.claimReward("subtask_completed", "t1")).toBeNull();
    expect((await result.current.claimReward("subtask_completed", "t1"))?.lines).toEqual([]);
    expect(toast).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("récompenses de clôture exécutées", () => {
  const quest = { id: "q1", title: "Jardin", created_by_user_id: "c", credit_reward: 5 };

  it("fait valoir chaque tâche validée puis la quête, sans rien dépenser sur le solde de qui clôt", async () => {
    rpc.mockResolvedValue({ data: { kind: "x", lines: [], xp: 0, credits: 0 }, error: null });
    const { result } = renderHook(() => useRewardOps());
    await result.current([...validatedTaskRewards([{ id: "t1" }]), ...questCompletionRewards(quest)]);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["claim_xp_reward", "claim_xp_reward"]);
    expect(rpc.mock.calls[0][1]).toEqual({ p_kind: "subtask_completed", p_entity_id: "t1" });
    expect(rpc.mock.calls[1][1]).toEqual({ p_kind: "quest_completed", p_entity_id: "q1" });
  });

  it("dit ce que le séquestre de la quête n'a pas couvert, tâches et clôture ensemble", async () => {
    rpc.mockResolvedValueOnce({ data: { kind: "subtask_completed", lines: [], xp: 0, credits: 0, unpaid: [{ user_id: "a", type: "QUEST_REWARD_EARNED", credits: 3 }] }, error: null });
    rpc.mockResolvedValueOnce({ data: {
      kind: "quest_completed",
      lines: [{ user_id: "b", type: "QUEST_REWARD_EARNED", xp: 0, credits: 5 }],
      xp: 0, credits: 0,
      unpaid: [{ user_id: "a", type: "QUEST_REWARD_EARNED", credits: 5 }, { user_id: "d", type: "QUEST_REWARD_EARNED", credits: 5 }],
    }, error: null });
    const { result } = renderHook(() => useQuestCompletionRewards());
    await result.current(quest, [{ id: "t1" }]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "questEscrow.creditsPaid" }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "questEscrow.creditsNotPaidTitle", variant: "destructive" }));
    expect(tParams).toContainEqual(["questEscrow.creditsNotPaid", { credits: 13, count: 2 }]);
  });

  it("ne signale rien quand tout est couvert", async () => {
    rpc.mockResolvedValue({ data: { kind: "quest_completed", lines: [], xp: 0, credits: 0, unpaid: [] }, error: null });
    const { result } = renderHook(() => useQuestCompletionRewards());
    await result.current(quest);
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "questEscrow.creditsNotPaidTitle" }));
  });
});
