import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import { pendingHref, sortPending, type PendingAction } from "@/lib/pendingActions";
import { awaitingDecisions } from "@/lib/mcp/awaiting";
import { QUEST_STATUSES_OPEN_TO_HELP, needResponseErrorKey } from "@/lib/needResponse";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
const SQL = read("supabase/migrations/20270119200000_quest_need_loop.sql");
const ROLLBACK = read("supabase/rollbacks/20270119200000_quest_need_loop.sql");
const KEYS = [
  "needResponseReceived", "needResponseRelayed", "needResponseInvited", "needResponseAccepted", "needResponseRejected",
  "needCallScheduled", "questNeedMet",
];
/** Le corps d'une fonction SQL, de son CREATE à sa fin (« END $$; » en plpgsql, « $$; » en sql). */
const fnIn = (sql: string, name: string) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const body = sql.slice(start);
  return body.slice(0, body.search(/\n(END )?\$\$;/));
};
const fn = (name: string) => fnIn(SQL, name);

describe("migration 20270119200000 (boucle du besoin)", () => {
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

  it("reprend tous les textes de notification_fr_text de 20270119170000 (retraits de Coins compris)", () => {
    const previous = fnIn(read("supabase/migrations/20270119170000_admin_coin_withdrawals.sql"), "notification_fr_text");
    const keys = [...previous.matchAll(/^\s+\('([A-Za-z.]+)', '/gm)].map((m) => m[1]);
    expect(keys).toContain("coinWithdrawalFailed");
    expect(keys.length).toBeGreaterThan(50);
    const mine = fn("notification_fr_text");
    for (const key of keys) expect(mine, key).toContain(`('${key}', '`);
    // Le retour arrière remet exactement cette version.
    expect(fnIn(ROLLBACK, "notification_fr_text")).toBe(previous);
  });

  it("reprend toutes les branches de home_pending_actions de 20270119160000 et en ajoute deux", () => {
    const previous = fnIn(read("supabase/migrations/20270119160000_territory_stewards_validated.sql"), "home_pending_actions");
    const kinds = [...previous.matchAll(/SELECT '([a-z_]+)'/g)].map((m) => m[1]);
    expect(kinds.length).toBeGreaterThan(10);
    const home = fn("home_pending_actions");
    for (const kind of kinds) expect(home, kind).toContain(`'${kind}'`);
    expect(home).toMatch(/'need_response_invitation', 'QUEST'[\s\S]*?r\.user_id = me\.uid AND r\.role = 'co' AND r\.status = 'invited'/);
    expect(home).toMatch(/'need_response', 'QUEST'[\s\S]*?p\.status = 'PENDING' AND p\.need_id IS NOT NULL[\s\S]*?quest_proposal_decider/);
    expect(fnIn(ROLLBACK, "home_pending_actions")).toBe(previous);
  });

  it("ne reprend pas les fonctions des autres lots, et ne verse des crédits que dans decide_quest_proposal", () => {
    for (const name of ["platform_pending_actions", "protect_profile_sensitive_fields", "send_notifications", "fund_quest_credits"]) {
      expect(SQL, name).not.toContain(`FUNCTION public.${name}(`);
    }
    const decide = fn("decide_quest_proposal");
    const rest = SQL.replace(decide, "");
    expect(rest).not.toMatch(/INSERT INTO (public\.)?(coin_transactions|ctg_transactions|credit_transactions)/);
    expect(rest).not.toMatch(/INSERT INTO (public\.)?notifications\b/);
    expect(SQL).not.toMatch(/INSERT INTO (public\.)?(coin_transactions|ctg_transactions)/);
  });

  it("decide_quest_proposal, repris de 20270119130000, répartit les mêmes crédits selon les parts acceptées", () => {
    const previous = fnIn(read("supabase/migrations/20270119130000_xp_credit_grants_caller.sql"), "decide_quest_proposal");
    const decide = fn("decide_quest_proposal");
    // Mêmes personnes qui décident, même séquestre vérifié et débité une fois, mêmes XP, même notification.
    for (const line of [
      "IF NOT (q.created_by_user_id = v_uid OR public.has_role(v_uid, 'admin')",
      "RAISE EXCEPTION 'quest_escrow.credits_insufficient'",
      "UPDATE quests SET escrow_credits = escrow_credits - v_credits WHERE id = q.id",
      "PERFORM public.grant_user_xp(p.proposer_id::uuid, 'PROPOSAL_ACCEPTED', 20",
      "INSERT INTO notifications (user_id, type, title, body",
    ]) {
      expect(previous, line).toContain(line);
      expect(decide, line).toContain(line);
    }
    expect(decide.match(/escrow_credits = escrow_credits - /g)).toHaveLength(1);
    // Les parts : seulement celles que chaque co-répondant a acceptées ; la porteuse prend le reste de l'arrondi.
    expect(decide).toContain("r.role = 'co' AND r.status = 'accepted' AND r.share_pct IS NOT NULL");
    expect(decide).toContain("v_part := floor(v_credits * s.share_pct / 100)::integer;");
    expect(decide).toContain("v_left := v_left - v_part;");
    expect(decide).toContain("OR v_uid = ANY (public.need_response_engaged(p.id))");
    // Le retour arrière remet la version précédente telle quelle.
    expect(fnIn(ROLLBACK, "decide_quest_proposal")).toBe(previous);
  });

  it("des parts qui changent remettent chaque co-répondant engagé en attente", () => {
    const shares = fn("set_need_response_shares");
    expect(shares).toContain("IF v_after IS DISTINCT FROM v_before THEN");
    expect(shares).toMatch(/SET status = 'invited'[\s\S]*?WHERE proposal_id = p\.id AND role = 'co' AND status = 'accepted'/);
    expect(shares).toContain("'reconfirm'");
  });

  it("propose_need_contribution annonce par notify_need_response et accepte les besoins publics", () => {
    const propose = fn("propose_need_contribution");
    expect(propose).toContain("public.notify_need_response(v_id)");
    expect(propose).toMatch(/can_access_quest[\s\S]*?is_public[\s\S]*?can_view_quest/);
  });

  it("l'acceptation inscrit au registre sans contourner le cadre", () => {
    const register = fn("need_response_register");
    expect(register).toContain("set_config('ctg.quest_cadre_rpc', 'on', true)");
    expect(register).toContain("'contributeur'");
    expect(register).not.toMatch(/cadre_accepted_version\s*=/);
    expect(SQL).toMatch(/CREATE TRIGGER \w+\s+BEFORE UPDATE OF status ON public\.quest_proposals[\s\S]*?quest_proposal_accept_gate/);
    const gate = fn("quest_proposal_accept_gate");
    for (const code of ["invitations_pending", "shares_incomplete", "discovery_call_required"]) expect(gate).toContain(`need_response.${code}`);
  });

  it("le navigateur n'écrit ni les co-répondants, ni la visio, ni l'acceptation", () => {
    expect(SQL).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.quest_proposal_responders FROM PUBLIC, anon, authenticated/);
    expect(SQL).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.quest_need_calls FROM PUBLIC, anon, authenticated/);
    expect(fn("guard_quest_proposal_writes")).toContain("quest_proposal.decide_via_rpc");
    expect(fn("jitsi_room_url")).toContain("https://meet.jit.si/");
  });

  it("le moteur rapproche les quêtes actives, comme l'écran", () => {
    const engine = read("supabase/functions/opportunity-engine/index.ts");
    const set = engine.match(/const OPEN_QUEST = new Set\(\[([^\]]+)\]\)/);
    expect(set).not.toBeNull();
    const statuses = [...set![1].matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]).sort();
    expect(statuses).toEqual([...QUEST_STATUSES_OPEN_TO_HELP].sort());
  });

  it("chaque refus de la base a son texte dans les deux langues", () => {
    const codes = [...new Set([...SQL.matchAll(/'((?:need_response|quest_need)\.[a-z_]+)'/g)].map((m) => m[1]))];
    for (const lang of [fr, en] as Record<string, any>[]) {
      for (const code of codes) {
        const key = needResponseErrorKey(code);
        if (key) expect(lang.needResponse.errors[key], code).toBeTruthy();
      }
      for (const key of ["invitationsPending", "sharesIncomplete", "discoveryCallRequired", "sharesTotal", "sharesInvalid"]) {
        expect(lang.needResponse.errors[key], key).toBeTruthy();
      }
    }
  });
});

describe("« À traiter » de la boucle du besoin", () => {
  const row = (over: Partial<PendingAction>): PendingAction => ({
    kind: "need_response", context_type: "QUEST", context_id: "q1", context_name: "Jardin", total: 1, first_id: "p1", ...over,
  });

  it("une réponse à décider ouvre sa fiche ; plusieurs, les contributions de la quête", () => {
    expect(pendingHref(row({}))).toBe("/apports/p1");
    expect(pendingHref(row({ total: 3 }))).toBe("/quests/q1?tab=explore");
    expect(awaitingDecisions([row({})])[0]).toMatchObject({ kind: "need_response", url: "https://changethegame.xyz/apports/p1" });
  });

  it("une invitation à répondre ensemble ouvre la fiche de l'apport", () => {
    const invitation = row({ kind: "need_response_invitation", first_id: "p2" });
    expect(pendingHref(invitation)).toBe("/apports/p2");
    expect(sortPending([invitation, row({})]).map((r) => r.kind)).toEqual(["need_response", "need_response_invitation"]);
    expect(awaitingDecisions([invitation])[0].what).toContain("together");
  });

  it("les libellés existent en français et en anglais", () => {
    for (const lang of [fr, en] as Record<string, any>[]) {
      for (const kind of ["need_response", "need_response_invitation"]) {
        expect(lang.homePending.kinds[`${kind}_one`], kind).toBeTruthy();
        expect(lang.homePending.kinds[`${kind}_other`], kind).toBeTruthy();
        expect(lang.homePending.actions[kind], kind).toBeTruthy();
      }
    }
  });
});
