import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  escrowErrorKey, escrowErrorText, readRefundResult, refundSummaryLines, refundSummaryText,
} from "@/lib/questEscrow";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

type EscrowTexts = { questEscrow: Record<string, unknown> & { errors: Record<string, string> } };

describe("questEscrow", () => {
  it("les erreurs nommées par la base ont leur traduction", () => {
    expect(escrowErrorKey("quest_escrow.escrow_insufficient")).toBe("questEscrow.errors.escrow_insufficient");
    for (const lang of [fr, en]) {
      for (const k of ["sign_in", "invalid_request", "invalid_amount", "not_lead", "balance_insufficient",
        "invalid_recipients", "duplicate_recipient", "not_member", "escrow_insufficient", "direct_write",
        "campaign_closed", "not_owner", "not_cancelled"]) {
        expect((lang as EscrowTexts).questEscrow.errors[k]).toBeTruthy();
      }
    }
  });

  it("une autre erreur garde son message réel", () => {
    expect(escrowErrorKey("permission denied for function distribute_quest_escrow")).toBeNull();
    expect(escrowErrorKey("quest_escrow.something_new")).toBeNull();
    expect(escrowErrorText((k) => `t:${k}`, "Failed to fetch")).toBe("Failed to fetch");
    expect(escrowErrorText((k) => `t:${k}`, "quest_escrow.not_member")).toBe("t:questEscrow.errors.not_member");
    expect(escrowErrorText((k) => `t:${k}`, "quest_escrow.not_cancelled")).toBe("t:questEscrow.errors.not_cancelled");
  });
});

describe("remboursement d'une quête annulée", () => {
  it("lit la réponse de la base sans lui faire confiance", () => {
    expect(readRefundResult({ refunded_count: 2, refunded_total: 7, creator_refunded: 1, not_covered: 3, escrow_left: 0, already_done: false }))
      .toEqual({ refunded_count: 2, refunded_total: 7, creator_refunded: 1, not_covered: 3, escrow_left: 0, already_done: false });
    // Ancienne forme (tableau d'une ligne), valeurs absentes, négatives ou illisibles : zéro.
    expect(readRefundResult([{ refunded_count: 1, refunded_total: "4" }])).toMatchObject({ refunded_count: 1, refunded_total: 4, creator_refunded: 0 });
    expect(readRefundResult({ refunded_total: -5, not_covered: "abc", already_done: "true" }))
      .toEqual({ refunded_count: 0, refunded_total: 0, creator_refunded: 0, not_covered: 0, escrow_left: 0, already_done: false });
    expect(readRefundResult(null).refunded_total).toBe(0);
  });

  it("dit ce qui a été rendu, ce qui ne l'a pas été et ce qui reste", () => {
    const r = readRefundResult({ refunded_count: 2, refunded_total: 7, creator_refunded: 1, not_covered: 3, escrow_left: 5 });
    expect(refundSummaryLines(r).map((l) => l.key)).toEqual([
      "questEscrow.refundFunders", "questEscrow.refundCreator", "questEscrow.refundNotCovered", "questEscrow.refundEscrowLeft",
    ]);
    expect(refundSummaryLines(r)[0].params).toEqual({ credits: 7, count: 2 });
    expect(refundSummaryLines(readRefundResult({ already_done: true })).map((l) => l.key)).toEqual(["questEscrow.refundNothing"]);
    expect(refundSummaryText((k, p) => `${k}:${p.credits ?? ""}`, readRefundResult({ creator_refunded: 4 })))
      .toBe("questEscrow.refundCreator:4");
  });

  it("chaque phrase a son texte en français et en anglais", () => {
    for (const lang of [fr, en]) {
      const texts = (lang as EscrowTexts).questEscrow;
      for (const k of ["refundFunders_one", "refundFunders_other", "refundCreator", "refundNotCovered", "refundEscrowLeft",
        "refundNothing", "funded", "contributeTitle", "contributeButton", "contributeHint", "cancelFailed"]) {
        expect(texts[k], k).toBeTruthy();
      }
    }
  });
});

describe("financer une quête en crédits", () => {
  it("passe par fund_quest_credits, jamais par une dépense suivie d'une écriture du navigateur", () => {
    const code = readFileSync("src/components/quest/QuestProposals.tsx", "utf8");
    expect(code).toContain("fundQuestCredits(");
    expect(code).not.toMatch(/spend_user_credits|spendCredits|from\("quest_funding" as any\) as any\)\.insert|raised_amount:/);
  });

  it("les écrans annulent d'abord, puis demandent le remboursement à la base", () => {
    for (const file of ["src/pages/QuestDetail.tsx", "src/pages/QuestSettings.tsx"]) {
      const code = readFileSync(file, "utf8");
      expect(code, file).not.toContain('rpc("refund_quest_funding"');
      expect(code, file).toContain("refundQuestFunding(");
      // Le bouton « Annuler la quête » : le statut passe à CANCELLED avant l'appel au remboursement.
      const cancel = code.indexOf('update({ status: "CANCELLED" }');
      expect(cancel, file).toBeGreaterThan(-1);
      expect(code.indexOf("refundQuestFunding(", cancel), file).toBeGreaterThan(cancel);
    }
  });
});
