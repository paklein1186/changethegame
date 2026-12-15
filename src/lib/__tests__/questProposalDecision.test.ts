import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isOwnProposal, proposalDecisionRefusal } from "@/lib/questProposalDecision";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("accepter une proposition d'aide", () => {
  it("reconnaît les refus de la base : sa propre proposition, séquestre insuffisant", () => {
    expect(proposalDecisionRefusal("quest_proposal.self_accept")).toBe("selfAcceptRefused");
    expect(proposalDecisionRefusal("quest_escrow.credits_insufficient")).toBe("escrowInsufficient");
    expect(proposalDecisionRefusal("Proposal already decided")).toBeNull();
    expect(proposalDecisionRefusal(undefined)).toBeNull();
  });

  it("chaque refus a son texte en français et en anglais", () => {
    for (const key of ["selfAcceptRefused", "escrowInsufficient", "creditsPaidFromEscrow", "fiatToSettle"]) {
      expect((fr as any).uiQuestProposals[key]).toBeTruthy();
      expect((en as any).uiQuestProposals[key]).toBeTruthy();
    }
    for (const key of ["creditsNotPaidTitle", "creditsNotPaid_one", "creditsNotPaid_other", "creditsPaid_one", "creditsPaid_other"]) {
      expect((fr as any).questEscrow[key]).toBeTruthy();
      expect((en as any).questEscrow[key]).toBeTruthy();
    }
  });

  it("n'offre pas « Accepter » sur sa propre proposition", () => {
    expect(isOwnProposal({ proposer_type: "USER", proposer_id: "u1" }, "u1")).toBe(true);
    expect(isOwnProposal({ proposer_type: "USER", proposer_id: "u2" }, "u1")).toBe(false);
    expect(isOwnProposal({ proposer_type: "GUILD", proposer_id: "u1" }, "u1")).toBe(false);
    expect(isOwnProposal({ proposer_type: "USER", proposer_id: "u1" }, null)).toBe(false);
    expect(readFileSync("src/components/quest/QuestProposals.tsx", "utf8")).toContain("!isOwnProposal(proposal, currentUser.id)");
  });
});

describe("clôture d'une quête", () => {
  it("ne dépense plus le budget sur le solde de la personne qui clôt, sur aucun chemin", () => {
    for (const file of [
      "src/lib/questClosingRewards.ts", "src/hooks/useQuestCompletionRewards.ts", "src/pages/QuestDetail.tsx",
      "src/components/quest/CloseQuestDialog.tsx", "src/lib/mcp/tools/close-quest.ts",
    ]) {
      const code = readFileSync(file, "utf8");
      expect(code, file).not.toMatch(/spend_user_credits|spendCredits|QUEST_BUDGET_SPENT/);
    }
  });
});
