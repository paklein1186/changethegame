import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: null, error: null })) } }));

import {
  acceptBlockers, activeResponders, evenShares, needOfferHref, needResponseErrorKey, needResponseHref, needResponseStep,
  questOpenToHelp, sharesProblem, sharesTotal, type NeedResponder, type NeedResponseDetail,
} from "@/lib/needResponse";
import { isJoinRequest } from "@/components/quest/questAccess";

const responder = (over: Partial<NeedResponder>): NeedResponder => ({
  id: "r", user_id: "u", name: "N", avatar_url: null, role: "co", status: "accepted", share_pct: null, responded_at: null, ...over,
});
const proposal = (over: Partial<NeedResponseDetail["proposal"]> = {}): NeedResponseDetail["proposal"] => ({
  id: "p1", title: "Aide", description: null, status: "PENDING", requested_currency: null, requested_credits: 0, requested_fiat: 0,
  created_at: "2026-12-15", updated_at: "2026-12-15", delivered_at: null, recognized_at: null, ...over,
});
const need = (over: Partial<NonNullable<NeedResponseDetail["need"]>> = {}): NonNullable<NeedResponseDetail["need"]> => ({
  id: "n1", title: "Besoin", description: null, status: "OPEN", requires_discovery_call: false, response_channel: "conversation",
  response_room_id: null, created_by: "c", met_at: null, met_proposal_id: null, ...over,
});

describe("boucle du besoin (écrans)", () => {
  it("une quête active reçoit des contributions, comme une quête ouverte", () => {
    for (const s of ["OPEN", "open_for_proposals", "ACTIVE", "IN_PROGRESS"]) expect(questOpenToHelp(s), s).toBe(true);
    for (const s of ["DRAFT", "COMPLETED", "CANCELLED", null, undefined]) expect(questOpenToHelp(s), String(s)).toBe(false);
  });

  it("les liens : la fiche d'apport et le formulaire de réponse d'Explorer", () => {
    expect(needResponseHref("p1")).toBe("/apports/p1");
    expect(needOfferHref("n1")).toBe("/explore?tab=needs&scope=all&offer=n1");
  });

  it("l'étape suit l'état réel de la réponse", () => {
    expect(needResponseStep({ proposal: proposal(), call: null, conversation_id: null })).toBe("proposed");
    expect(needResponseStep({ proposal: proposal(), call: null, conversation_id: "c1" })).toBe("talking");
    expect(needResponseStep({ proposal: proposal({ status: "ACCEPTED" }), call: null, conversation_id: null })).toBe("accepted");
    expect(needResponseStep({ proposal: proposal({ status: "ACCEPTED", delivered_at: "x" }), call: null, conversation_id: null })).toBe("delivered");
    expect(needResponseStep({ proposal: proposal({ status: "ACCEPTED", delivered_at: "x", recognized_at: "y" }), call: null, conversation_id: null })).toBe("recognized");
    expect(needResponseStep({ proposal: proposal({ status: "REJECTED" }), call: null, conversation_id: null })).toBe("rejected");
  });

  it("une répartition déclarée : une part par personne, de 0 à 100, total 100", () => {
    expect(evenShares(["a", "b", "c"])).toEqual({ a: 33.34, b: 33.33, c: 33.33 });
    expect(sharesTotal(evenShares(["a", "b", "c"]))).toBe(100);
    expect(evenShares([])).toEqual({});
    expect(sharesProblem({ a: "60", b: "40" }, ["a", "b"])).toBeNull();
    expect(sharesProblem({ a: "60", b: "" }, ["a", "b"])).toBe("sharesIncomplete");
    expect(sharesProblem({ a: "160", b: "-60" }, ["a", "b"])).toBe("sharesInvalid");
    expect(sharesProblem({ a: "60", b: "30" }, ["a", "b"])).toBe("sharesTotal");
    expect(sharesProblem({ a: "60", b: "40", x: "0" }, ["a", "b"])).toBe("sharesInvalid");
  });

  it("seuls les co-répondants invités ou engagés comptent", () => {
    const list = [responder({ user_id: "a", role: "porteuse" }), responder({ user_id: "b", status: "invited" }), responder({ user_id: "c", status: "declined" })];
    expect(activeResponders(list).map((r) => r.user_id)).toEqual(["a", "b"]);
  });

  it("ce qui bloque l'acceptation suit la règle de la base", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    expect(acceptBlockers({ responders: [responder({ role: "porteuse" })], need: need(), call: null }, now)).toEqual([]);
    expect(acceptBlockers({ responders: [responder({ status: "invited" })], need: need(), call: null }, now)).toEqual(["invitationsPending"]);
    expect(acceptBlockers({
      responders: [responder({ role: "porteuse", share_pct: 50 }), responder({ user_id: "b", share_pct: 30 })], need: need(), call: null,
    }, now)).toEqual(["sharesIncomplete"]);
    expect(acceptBlockers({ responders: [], need: need({ requires_discovery_call: true }), call: null }, now)).toEqual(["discoveryCallRequired"]);
    // Une visio programmée plus tard ne suffit pas : elle doit avoir eu lieu.
    expect(acceptBlockers({ responders: [], need: need({ requires_discovery_call: true }), call: { url: "u", scheduled_at: "2026-12-16T10:00:00Z" } }, now)).toEqual(["discoveryCallRequired"]);
    expect(acceptBlockers({ responders: [], need: need({ requires_discovery_call: true }), call: { url: "u", scheduled_at: "2026-12-15T10:00:00Z" } }, now)).toEqual([]);
  });

  it("une demande faite avec le cadre s'accepte par decide_quest_join, une ancienne demande d'accès par une permission", () => {
    expect(isJoinRequest({ intention: "Je veux aider", cadre_version: 2 })).toBe(true);
    expect(isJoinRequest({ intention: null, cadre_version: 1 })).toBe(true);
    expect(isJoinRequest({ intention: null, cadre_version: null })).toBe(false);
    expect(isJoinRequest({})).toBe(false);
  });

  it("les refus de la base deviennent des textes", () => {
    expect(needResponseErrorKey('need_response.invitations_pending')).toBe("invitationsPending");
    expect(needResponseErrorKey('new row: quest_need.managers_only')).toBe("managersOnly");
    expect(needResponseErrorKey("autre chose")).toBeNull();
    expect(needResponseErrorKey(undefined)).toBeNull();
  });
});
