import { describe, expect, it } from "vitest";
import { badgeForMe, roleRequestError, roleRequestState, type MyRoleRequest } from "@/lib/roleRequests";

const req = (id: string, status: MyRoleRequest["status"], created_at: string): MyRoleRequest => ({ id, entity_role_id: "r", status, created_at });

describe("roleRequests", () => {
  it("traduit les erreurs de la base", () => {
    expect(roleRequestError("dues_required")).toBe("dues_required");
    expect(roleRequestError("Ce badge demande une date de fin.")).toBe("need_end");
    expect(roleRequestError("Cotisation requise : cette personne n'a pas de cotisation en ordre")).toBe("dues_not_in_order");
    expect(roleRequestError("boom")).toBe("other");
  });

  it("donne l'état d'un badge pour la personne", () => {
    expect(roleRequestState("r", new Set(["r"]), [])).toBe("held");
    expect(roleRequestState("r", new Set(), [req("1", "refused", "2026-12-01"), req("2", "pending", "2026-12-03")])).toBe("pending");
    expect(roleRequestState("r", new Set(), [req("1", "pending", "2026-12-01"), req("2", "refused", "2026-12-03")])).toBe("refused");
    expect(roleRequestState("r", new Set(), [req("1", "canceled", "2026-12-03")])).toBe("open");
  });
});

describe("badgeForMe", () => {
  const role = (over: Partial<{ id: string; code: string | null; requestable: boolean; is_default: boolean }> = {}) =>
    ({ id: "r1", code: "accompagnant", requestable: true, is_default: false, ...over });
  const none = new Set<string>();
  it("obtenu avant tout", () => expect(badgeForMe(role(), new Set(["r1"]), [], new Set(["accompagnant"]))).toBe("held"));
  it("badge d'une formule", () => expect(badgeForMe(role({ code: "adherent" }), none, [], new Set(["adherent"]))).toBe("viaPlan"));
  it("non demandable : attribué par la guilde", () => expect(badgeForMe(role({ requestable: false }), none, [], none)).toBe("byGuild"));
  it("badge par défaut : jamais demandé", () => expect(badgeForMe(role({ is_default: true }), none, [], none)).toBe("byGuild"));
  it("demande en attente visible même décoché", () =>
    expect(badgeForMe(role({ requestable: false }), none, [{ id: "q", entity_role_id: "r1", status: "pending", created_at: "2026-12-01" }], none)).toBe("pending"));
  it("demandable", () => expect(badgeForMe(role(), none, [], none)).toBe("open"));
});
