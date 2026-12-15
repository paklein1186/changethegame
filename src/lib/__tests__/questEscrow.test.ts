import { describe, expect, it } from "vitest";
import { escrowErrorKey, escrowErrorText } from "@/lib/questEscrow";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("questEscrow", () => {
  it("les erreurs nommées par la base ont leur traduction", () => {
    expect(escrowErrorKey("quest_escrow.escrow_insufficient")).toBe("questEscrow.errors.escrow_insufficient");
    for (const lang of [fr, en]) {
      for (const k of ["sign_in", "invalid_request", "invalid_amount", "not_lead", "balance_insufficient",
        "invalid_recipients", "duplicate_recipient", "not_member", "escrow_insufficient", "direct_write"]) {
        expect((lang as { questEscrow: { errors: Record<string, string> } }).questEscrow.errors[k]).toBeTruthy();
      }
    }
  });

  it("une autre erreur garde son message réel", () => {
    expect(escrowErrorKey("permission denied for function distribute_quest_escrow")).toBeNull();
    expect(escrowErrorKey("quest_escrow.something_new")).toBeNull();
    expect(escrowErrorText((k) => `t:${k}`, "Failed to fetch")).toBe("Failed to fetch");
    expect(escrowErrorText((k) => `t:${k}`, "quest_escrow.not_member")).toBe("t:questEscrow.errors.not_member");
  });
});
