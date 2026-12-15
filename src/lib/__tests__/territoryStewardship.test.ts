import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { pendingHref, sortPending, type PendingAction } from "@/lib/pendingActions";
import { groupPending, needsDecision, type PlatformPendingItem } from "@/lib/platformPending";
import { awaitingDecisions } from "@/lib/mcp/awaiting";

const { rpc, from, invoke } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from, functions: { invoke } } }));

import {
  assignTerritorySteward, decideTerritoryStewardship, inviteTerritoryStewardByEmail, requestTerritoryStewardship,
  respondTerritoryStewardshipInvitation, stewardshipError, StewardshipRequestError, STEWARDSHIP_REVOKED_STATUS,
} from "@/lib/territoryStewardship";

const MIGRATIONS = path.resolve(__dirname, "../../../supabase/migrations");
const SQL = fs.readFileSync(path.join(MIGRATIONS, "20270119160000_territory_stewards_validated.sql"), "utf8");
const PREVIOUS_TEXTS = fs.readFileSync(path.join(MIGRATIONS, "20270117230000_methodologies.sql"), "utf8");
const KEYS = [
  "territoryStewardRequested", "territoryPioneerRequested", "territoryStewardAccepted", "territoryStewardRefused",
  "territoryStewardInvited", "territoryStewardInvitationAccepted", "territoryStewardInvitationDeclined",
];
const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
/** Le corps d'une fonction SQL de la migration, de son CREATE à son END. */
const fn = (name: string) => {
  const start = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  return SQL.slice(start, SQL.indexOf("END $$;", start));
};

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
  invoke.mockReset();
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

  it("l'invitation par e-mail passe par la fonction serveur, la réponse par respond_territory_stewardship_invitation", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    await inviteTerritoryStewardByEmail("t1", "  Marie@Exemple.org ");
    expect(invoke).toHaveBeenCalledWith("invite-territory-steward", { body: { email: "marie@exemple.org", territory_id: "t1" } });
    rpc.mockResolvedValueOnce({ data: "approved", error: null }).mockResolvedValueOnce({ data: "rejected", error: null })
      .mockResolvedValueOnce({ data: "withdrawn", error: null });
    await expect(respondTerritoryStewardshipInvitation("i1", true)).resolves.toBe("approved");
    await expect(respondTerritoryStewardshipInvitation("i1", false)).resolves.toBe("rejected");
    await expect(respondTerritoryStewardshipInvitation("i1", true)).resolves.toBe("withdrawn");
    expect(rpc.mock.calls[0]).toEqual(["respond_territory_stewardship_invitation", { p_request_id: "i1", p_accept: true }]);
    expect(from).not.toHaveBeenCalled();
  });

  it("un refus de la fonction serveur arrive avec sa raison", async () => {
    const response = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status });
    invoke.mockResolvedValueOnce({ data: null, error: { context: response(403, { error: "Not authorized as steward", code: "not_allowed" }) } });
    expect(((await inviteTerritoryStewardByEmail("t1", "a@b.org").catch((e) => e)) as StewardshipRequestError).reason).toBe("notAllowed");
    invoke.mockResolvedValueOnce({ data: null, error: { context: response(429, { error: "Too many", code: "too_many_invitations" }) } });
    expect(((await inviteTerritoryStewardByEmail("t1", "a@b.org").catch((e) => e)) as StewardshipRequestError).reason).toBe("tooManyInvitations");
  });

  it("un lien retiré par un admin prend une valeur de l'énumération trust_status", () => {
    expect(STEWARDSHIP_REVOKED_STATUS).toBe("retracted");
    const admin = read("src/pages/admin/AdminStewardship.tsx");
    expect(admin).not.toMatch(/status: "revoked"/);
    expect(admin).toContain("status: STEWARDSHIP_REVOKED_STATUS");
    expect(admin).toMatch(/\.eq\("id", edgeId\)\s*\.select\("id"\)/);
  });

  it("traduit les refus de la base", async () => {
    expect(stewardshipError({ message: "already_steward" })).toBe("alreadySteward");
    expect(stewardshipError({ message: "already_decided" })).toBe("alreadyDecided");
    expect(stewardshipError({ message: "invitation_pending" })).toBe("invitationPending");
    expect(stewardshipError({ code: "54000", message: "too_many_invitations" })).toBe("tooManyInvitations");
    expect(stewardshipError({ code: "42501", message: "Invitation not found" })).toBe("notAllowed");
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

  it("la personne invitée répond depuis la page du territoire", () => {
    const invitation = row({ kind: "territory_steward_invitation", total: 1 });
    expect(pendingHref(invitation)).toBe("/territories/t1");
    expect(sortPending([invitation, row({})]).map((r) => r.kind)).toEqual(["territory_steward", "territory_steward_invitation"]);
    expect(awaitingDecisions([invitation])[0]).toMatchObject({ kind: "territory_steward_invitation", url: "https://changethegame.xyz/territories/t1" });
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
      expect(lang.homePending.kinds.territory_steward_invitation_one).toBeTruthy();
      expect(lang.homePending.kinds.territory_steward_invitation_other).toBeTruthy();
      expect(lang.homePending.actions.territory_steward_invitation).toBeTruthy();
      for (const key of ["title", "byPerson", "byUnknown", "explain", "accept", "decline"]) expect(lang.stewardInvitation[key], key).toBeTruthy();
      for (const key of ["accepted", "declined", "withdrawn", "alreadyAnswered", "failed"]) expect(lang.stewardInvitation.toast[key], key).toBeTruthy();
      expect(lang.territoryAdmin.stewardDelegation.toast.notAllowed).toBeTruthy();
      expect(lang.territoryAdmin.stewardDelegation.toast.tooMany).toBeTruthy();
      expect(lang.unlockModal.toast.invitationPending).toBeTruthy();
    }
  });
});

describe("migration 20270119160000", () => {
  it("garde les liens stewardship par un déclencheur à part, en insertion et en modification", () => {
    expect(SQL).toContain("CREATE TRIGGER trg_trust_edges_territory_stewardship_guard");
    expect(SQL).toMatch(/BEFORE INSERT OR UPDATE OF edge_type, from_node_type, from_node_id, to_node_type, to_node_id, status ON public\.trust_edges/);
    // La garde ne touche pas à renewal_credit_granted : seul process_trust_renewal, repris en fin de migration
    // pour refuser les stewardships, en parle.
    const avantRenouvellement = SQL.slice(0, SQL.indexOf("CREATE OR REPLACE FUNCTION public.process_trust_renewal"));
    expect(avantRenouvellement).not.toContain("renewal_credit_granted");
    expect(SQL).toContain("Une stewardship ne se renouvelle pas");
  });

  it("un admin de la plateforme peut se nommer lui-même ; personne d'autre ne décide sa propre demande", () => {
    expect(fn("assign_territory_steward")).not.toMatch(/p_user_id = v_uid/);
    const decide = fn("decide_territory_stewardship");
    expect(decide).toContain("IF r.requester_user_id = v_uid AND NOT v_platform THEN");
    // Une invitation ne se décide jamais par cette voie.
    expect(decide).toContain("WHERE id = p_request_id AND kind = 'request'");
  });

  it("une invitation est une demande en attente que seule la personne invitée accepte, par le même chemin", () => {
    const invite = fn("invite_territory_steward");
    expect(invite).toContain("public.can_manage_territory_stewards(t.id, v_uid)");
    expect(invite).toContain("'invitation', v_uid");
    expect(invite).toContain("'territoryStewardInvited'");
    expect(invite).not.toContain("INSERT INTO trust_edges");
    const respond = fn("respond_territory_stewardship_invitation");
    expect(respond).toContain("kind = 'invitation' AND requester_user_id = v_uid");
    expect(respond).toContain("public.territory_stewardship_grant(");
    expect(respond).toContain("'territoryStewardInvitationAccepted'");
    expect(respond).toContain("public.can_manage_territory_stewards(t.id, r.invited_by_user_id)");
    expect(fn("decide_territory_stewardship")).toContain("public.territory_stewardship_grant(");
    expect(fn("territory_stewardship_grant")).toContain("set_config('ctg.stewardship_grant', 'on', true)");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.territory_stewardship_grant(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;");
  });

  it("l'« À traiter » sépare demandes et invitations", () => {
    const home = fn("home_pending_actions");
    expect(home).toMatch(/'territory_steward', 'TERRITORY'[\s\S]*?sr\.kind = 'request'/);
    expect(home).toMatch(/'territory_steward_invitation', 'TERRITORY'[\s\S]*?sr\.kind = 'invitation' AND sr\.requester_user_id = me\.uid/);
    expect(fn("platform_pending_actions")).toMatch(/'territory_steward', sr\.id[\s\S]*?sr\.kind = 'request'/);
  });

  it("reprend toutes les branches de home_pending_actions et platform_pending_actions", () => {
    const branches = (sql: string, name: string, re: RegExp) => {
      const body = sql.slice(sql.indexOf(`FUNCTION public.${name}(`));
      return [...body.slice(0, body.search(/\n(END )?\$\$;/)).matchAll(re)].map((m) => m[1]);
    };
    const home = read("supabase/migrations/20270117170000_integration_suggestions_confirmation.sql");
    for (const kind of branches(home, "home_pending_actions", /SELECT '([a-z_]+)'/g)) expect(fn("home_pending_actions"), kind).toContain(`'${kind}'`);
    const platform = read("supabase/migrations/20270116160000_actor_companies.sql");
    for (const kind of branches(platform, "platform_pending_actions", /SELECT '([a-z_]+)'/g)) expect(fn("platform_pending_actions"), kind).toContain(`'${kind}'`);
  });

  it("upsert_stewardship_edge et create_eco_quest_otg_edges sont réservées au serveur", () => {
    expect(SQL).toContain("'public.upsert_stewardship_edge(public.trust_node_type, uuid, public.trust_node_type, uuid, public.trust_edge_type, numeric, uuid, uuid, uuid, uuid, text[])'");
    expect(SQL).toContain("'public.create_eco_quest_otg_edges(uuid)'");
    expect(SQL).toContain("EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);");
  });

  it("les stewardships n'expirent pas et ne se renouvellent pas", () => {
    const cron = read("supabase/functions/trust-renewal-cron/index.ts");
    expect(cron.match(/\.neq\("edge_type", "stewardship"\)/g)).toHaveLength(2);
    const widget = read("src/components/trust/TrustRenewalWidget.tsx");
    expect(widget.match(/\.neq\("edge_type", "stewardship"\)/g)).toHaveLength(2);
  });

  it("la fonction edge d'invitation n'écrit plus le lien avec la clé de service", () => {
    const edge = read("supabase/functions/invite-territory-steward/index.ts");
    const shared = read("supabase/functions/_shared/territory-steward-invite.ts");
    for (const source of [edge, shared]) {
      expect(source).not.toContain("trust_edges");
      expect(source).not.toContain('from_node_type: "user"');
    }
    expect(shared).toContain('db.caller.rpc("invite_territory_steward"');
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
