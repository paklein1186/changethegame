import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { pendingHref, sortPending, type PendingAction } from "@/lib/pendingActions";
import { groupPending, needsDecision, type PlatformPendingItem } from "@/lib/platformPending";
import { awaitingDecisions } from "@/lib/mcp/awaiting";

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));

import {
  assignTerritorySteward, decideTerritoryStewardship, requestTerritoryStewardship, stewardshipError, StewardshipRequestError,
} from "@/lib/territoryStewardship";

const MIGRATIONS = path.resolve(__dirname, "../../../supabase/migrations");
const SQL = fs.readFileSync(path.join(MIGRATIONS, "20270119160000_territory_stewards_validated.sql"), "utf8");
const PREVIOUS_TEXTS = fs.readFileSync(path.join(MIGRATIONS, "20270117230000_methodologies.sql"), "utf8");
const KEYS = ["territoryStewardRequested", "territoryPioneerRequested", "territoryStewardAccepted", "territoryStewardRefused"];

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
});

describe("territoryStewardship (écrans)", () => {
  it("une demande passe par request_territory_stewardship, jamais par trust_edges", async () => {
    rpc.mockResolvedValue({ data: "req-1", error: null });
    await expect(requestTerritoryStewardship("t1", "  J'habite ici  ")).resolves.toBe("req-1");
    expect(rpc).toHaveBeenCalledWith("request_territory_stewardship", { p_territory_id: "t1", p_motivation: "J'habite ici" });
    expect(from).not.toHaveBeenCalled();
  });

  it("une motivation vide part vide, une trop longue est coupée à 1 000 caractères", async () => {
    rpc.mockResolvedValue({ data: "req-1", error: null });
    await requestTerritoryStewardship("t1", "   ");
    expect(rpc).toHaveBeenLastCalledWith("request_territory_stewardship", { p_territory_id: "t1", p_motivation: null });
    await requestTerritoryStewardship("t1", "x".repeat(1200));
    expect((rpc.mock.calls.at(-1)![1] as { p_motivation: string }).p_motivation).toHaveLength(1000);
  });

  it("la décision et la nomination passent par la base", async () => {
    rpc.mockResolvedValueOnce({ data: "approved", error: null }).mockResolvedValueOnce({ data: "rejected", error: null })
      .mockResolvedValueOnce({ data: "approved", error: null });
    await expect(decideTerritoryStewardship("r1", true)).resolves.toBe("approved");
    await expect(decideTerritoryStewardship("r1", false)).resolves.toBe("rejected");
    await assignTerritorySteward("t1", "u1");
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["decide_territory_stewardship", "decide_territory_stewardship", "assign_territory_steward"]);
    expect(rpc.mock.calls[0][1]).toEqual({ p_request_id: "r1", p_approve: true });
    expect(from).not.toHaveBeenCalled();
  });

  it("traduit les refus de la base", async () => {
    expect(stewardshipError({ message: "already_steward" })).toBe("alreadySteward");
    expect(stewardshipError({ message: "already_decided" })).toBe("alreadyDecided");
    expect(stewardshipError({ code: "42501", message: "Nobody decides their own stewardship request" })).toBe("notAllowed");
    expect(stewardshipError({ message: "boom" })).toBe("failed");
    rpc.mockResolvedValue({ data: null, error: { message: "already_steward" } });
    const err = await requestTerritoryStewardship("t1").catch((e) => e);
    expect(err).toBeInstanceOf(StewardshipRequestError);
    expect((err as StewardshipRequestError).reason).toBe("alreadySteward");
  });
});

describe("« À traiter »", () => {
  const row = (over: Partial<PendingAction>): PendingAction => ({
    kind: "territory_steward", context_type: "TERRITORY", context_id: "t1", context_name: "Joigny", total: 2, first_id: "r1", ...over,
  });

  it("un steward répond depuis l'onglet d'administration du territoire", () => {
    expect(pendingHref(row({}))).toBe("/territories/t1?tab=admin");
    expect(sortPending([row({ kind: "skill_to_confirm" }), row({})]).map((r) => r.kind)).toEqual(["territory_steward", "skill_to_confirm"]);
    expect(awaitingDecisions([row({})])[0]).toMatchObject({ kind: "territory_steward", count: 2, url: "https://changethegame.xyz/territories/t1?tab=admin" });
  });

  it("la plateforme voit les territoires sans steward juste après les revendications", () => {
    const item = (kind: string): PlatformPendingItem => ({
      kind, item_id: kind, entity_id: null, title: kind, detail: null, severity: null, created_at: "2026-12-15", link: "/", total: 1,
    });
    expect(groupPending([item("report"), item("territory_steward"), item("claim")]).map((g) => g.kind)).toEqual(["claim", "territory_steward", "report"]);
    expect(needsDecision("territory_steward")).toBe(true);
  });

  it("les libellés existent en français et en anglais", () => {
    for (const lang of [fr, en] as Record<string, any>[]) {
      expect(lang.homePending.kinds.territory_steward_one).toBeTruthy();
      expect(lang.homePending.kinds.territory_steward_other).toBeTruthy();
      expect(lang.homePending.actions.territory_steward).toBeTruthy();
      expect(lang.uiAdminPending.kind.territory_steward).toBeTruthy();
    }
  });
});

describe("migration 20270119160000", () => {
  it("garde les liens stewardship par un déclencheur à part, en insertion et en modification", () => {
    expect(SQL).toContain("CREATE TRIGGER trg_trust_edges_territory_stewardship_guard");
    expect(SQL).toMatch(/BEFORE INSERT OR UPDATE OF edge_type, from_node_type, from_node_id, to_node_type, to_node_id, status ON public\.trust_edges/);
    // Ni renewal_credit_granted ni process_trust_renewal : une autre branche les reprend.
    expect(SQL).not.toContain("renewal_credit_granted");
    expect(SQL).not.toContain("process_trust_renewal");
  });

  it("ferme l'écriture directe des demandes", () => {
    expect(SQL).toContain(`DROP POLICY IF EXISTS "Stewards can update requests" ON public.stewardship_requests;`);
    expect(SQL).toContain(`DROP POLICY IF EXISTS "Users can create requests" ON public.stewardship_requests;`);
    expect(SQL).toContain("REVOKE INSERT, UPDATE, DELETE ON public.stewardship_requests FROM anon, authenticated;");
  });

  it("le repli français des notifications suit fr.json, et l'anglais existe", () => {
    const notif = fr.notif as unknown as Record<string, { title: string; body: string }>;
    const notifEn = en.notif as unknown as Record<string, { title: string; body: string }>;
    for (const key of KEYS) {
      const line = SQL.match(new RegExp(`\\('${key}', '((?:[^']|'')*)', '((?:[^']|'')*)'\\)`));
      expect(line, key).not.toBeNull();
      expect(line![1].replace(/''/g, "'")).toBe(notif[key].title);
      expect(line![2].replace(/''/g, "'")).toBe(notif[key].body);
      expect(notifEn[key]?.title, key).toBeTruthy();
      expect(notifEn[key]?.body, key).toBeTruthy();
    }
  });

  it("reprend tous les textes des notifications de 20270117230000", () => {
    const body = PREVIOUS_TEXTS.slice(PREVIOUS_TEXTS.indexOf("FUNCTION public.notification_fr_text"));
    const keys = [...body.slice(0, body.indexOf("END $$;")).matchAll(/^\s+\('([A-Za-z.]+)', '/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) expect(SQL, key).toContain(`('${key}', '`);
  });
});
