import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import {
  escrowErrorKey,
  readRemainderDecision,
  readRemainderState,
  remainderDaysLeft,
  remainderOpen,
  remainderRecipientsPayload,
  remainderSummaryLines,
  splitEqually,
} from "@/lib/questEscrow";
import { escrowTotals, normalizeEscrowRow } from "@/lib/questEscrowAdmin";
import { markWithdrawal, manualNoteOk, transferIdOk, withdrawalActions, withdrawalBlockedReason } from "@/lib/coinWithdrawalAdmin";
import { pendingHref, PENDING_ORDER, sortPending } from "@/lib/pendingActions";
import { PENDING_LABELS } from "@/lib/mcp/awaiting";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
const SQL = read("supabase/migrations/20270119230000_argent_suites_retraits_sequestre.sql");
const ROLLBACK = read("supabase/rollbacks/20270119230000_argent_suites_retraits_sequestre.sql");
const WITHDRAWALS = read("supabase/migrations/20270119170000_admin_coin_withdrawals.sql");
// home_pending_actions et notification_fr_text : dernière version, 20270119200000 (boucle du besoin).
const NEED_LOOP = read("supabase/migrations/20270119200000_quest_need_loop.sql");
const HOME_BEFORE = NEED_LOOP;
const ESCROW_BEFORE = read("supabase/migrations/20270119180000_quest_credit_escrow_funding.sql");
const ALERTS_BEFORE = read("supabase/migrations/20270112160000_admin_security.sql");

/** Le corps d'une fonction SQL, de son CREATE à la fin de son corps. */
const fn = (sql: string, name: string, create = "CREATE OR REPLACE FUNCTION") => {
  const start = sql.indexOf(`${create} public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const end = sql.indexOf("$$;", start);
  const endFn = sql.indexOf("$function$;", start);
  return sql.slice(start, endFn > -1 && (end < 0 || endFn < end) ? endFn : end);
};
type Lang = Record<string, unknown>;
const get = (lang: Lang, key: string) => key.split(".").reduce<unknown>((o, k) => (o as Lang | undefined)?.[k], lang);

describe("reste du séquestre : logique de l'écran", () => {
  it("répartit à parts égales en crédits entiers, les premiers prennent le reste", () => {
    expect(splitEqually(10, ["a", "b", "c"])).toEqual({ a: 4, b: 3, c: 3 });
    expect(splitEqually(2, ["a", "b", "c"])).toEqual({ a: 1, b: 1, c: 0 });
    expect(splitEqually(7.9, ["a"])).toEqual({ a: 7 });
    expect(splitEqually(5, [])).toEqual({});
  });

  it("ne garde que des entiers positifs, et signale une saisie invalide", () => {
    expect(remainderRecipientsPayload({ a: "3", b: "", c: "0", d: 2 })).toEqual({
      recipients: [{ user_id: "a", credits: 3 }, { user_id: "d", credits: 2 }], total: 5, invalid: false,
    });
    expect(remainderRecipientsPayload({ a: "2.5" }).invalid).toBe(true);
    expect(remainderRecipientsPayload({ a: "-1" }).invalid).toBe(true);
    expect(remainderRecipientsPayload({ a: "1e3" }).invalid).toBe(true);
  });

  it("compte les jours restants, jamais en dessous de zéro", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    expect(remainderDaysLeft("2027-01-14T12:00:00Z", now)).toBe(30);
    expect(remainderDaysLeft("2026-12-15T18:00:00Z", now)).toBe(1);
    expect(remainderDaysLeft("2026-12-10T12:00:00Z", now)).toBe(0);
    expect(remainderDaysLeft(null, now)).toBe(0);
  });

  it("lit l'état rendu par la base sans lui faire confiance", () => {
    const s = readRemainderState({
      status: "pending", deadline: "2027-01-14T12:00:00Z", escrow_credits: "20", backed: 16, unbacked: 4, coins_escrow: null,
      ctg_escrow: 3.5, can_decide: true, recipients: [{ user_id: "u4", name: "Quatre" }, { name: "sans id" }, null],
    });
    expect(s).toMatchObject({ status: "pending", escrow_credits: 20, backed: 16, unbacked: 4, coins_escrow: 0, ctg_escrow: 3.5, can_decide: true });
    expect(s.recipients).toEqual([{ user_id: "u4", name: "Quatre", avatar_url: null }]);
    expect(remainderOpen(s)).toBe(true);
    expect(remainderOpen({ ...s, escrow_credits: 0 })).toBe(false);
    expect(readRemainderState({ status: "bidon" }).status).toBe("none");
    expect(readRemainderState(null).can_decide).toBe(false);
  });

  it("résume la décision : distribution, puis remboursement", () => {
    const d = readRemainderDecision({ distributed: 8, recipients: 1, refunded_total: 5, refunded_count: 1, creator_refunded: 7, not_covered: 4 });
    expect(remainderSummaryLines(d).map((l) => l.key)).toEqual([
      "questEscrow.remainder.distributedLine", "questEscrow.refundFunders", "questEscrow.refundCreator", "questEscrow.refundNotCovered",
    ]);
    expect(remainderSummaryLines(readRemainderDecision({ distributed: 3, recipients: 1 })).map((l) => l.key))
      .toEqual(["questEscrow.remainder.distributedLine"]);
    expect(remainderSummaryLines(readRemainderDecision({})).map((l) => l.key)).toEqual(["questEscrow.refundNothing"]);
  });

  it("traduit les nouveaux refus de la base, en français et en anglais", () => {
    for (const code of ["no_remainder", "remainder_decided", "not_closed", "self_recipient", "not_lead"]) {
      expect(escrowErrorKey(`quest_escrow.${code}`)).toBe(`questEscrow.errors.${code}`);
      for (const lang of [fr, en]) expect(get(lang as Lang, `questEscrow.errors.${code}`), code).toBeTruthy();
    }
    for (const key of ["title", "body_one", "body_other", "unbacked", "otherCurrencies", "distribute", "return", "returnBody", "distributeBody",
      "totals", "distributedLine_one", "distributedLine_other"]) {
      for (const lang of [fr, en]) expect(get(lang as Lang, `questEscrow.remainder.${key}`), key).toBeTruthy();
    }
  });
});

describe("séquestres côté administration", () => {
  it("lit les lignes et fait les totaux", () => {
    const rows = [
      normalizeEscrowRow({ quest_id: "q1", title: "Un", status: "COMPLETED", escrow_credits: "8", backed: 3, unbacked: 5, remainder_status: "pending" }),
      normalizeEscrowRow({ quest_id: "q2", title: null, status: "OPEN", escrow_credits: 4, backed: 4, unbacked: 0 }),
    ];
    expect(rows[1]).toMatchObject({ title: "—", remainder_status: null, is_deleted: false });
    expect(escrowTotals(rows)).toEqual({ quests: 2, escrow: 12, backed: 7, unbacked: 5 });
    for (const lang of [fr, en]) {
      expect(get(lang as Lang, "uiAdminLayout.tabEscrows")).toBeTruthy();
      for (const s of ["pending", "distributed", "returned", "auto_returned"]) expect(get(lang as Lang, `uiAdminEscrows.remainder.${s}`)).toBeTruthy();
    }
  });
});

describe("retraits : clôture à la main et propre demande", () => {
  it("propose la clôture à la main seulement quand la base le permet", () => {
    expect(withdrawalActions({ status: "processing", reserved: true, can_mark: true })).toEqual(["mark_paid", "mark_failed"]);
    expect(withdrawalActions({ status: "processing", reserved: true, can_mark: false })).toEqual([]);
    expect(withdrawalBlockedReason({ status: "pending", own_request: true })).toBe("uiAdminCoinWithdrawals.ownRequest");
    expect(withdrawalBlockedReason({ status: "pending", own_request: false })).toBeNull();
  });

  it("exige une note et un identifiant de virement bien formé", async () => {
    expect(manualNoteOk("  court  ")).toBe(false);
    expect(manualNoteOk("Virement vu dans Stripe")).toBe(true);
    expect(transferIdOk("")).toBe(true);
    expect(transferIdOk("tr_1Abc")).toBe(true);
    expect(transferIdOk("tr 1;--")).toBe(false);
    const rpc = vi.fn().mockResolvedValue({ data: { id: "w", status: "failed" }, error: null });
    expect(await markWithdrawal({ rpc }, "w", "failed", "court")).toEqual({ ok: false, message: "coin_withdrawal.note_required" });
    expect(rpc).not.toHaveBeenCalled();
    expect(await markWithdrawal({ rpc }, "w", "failed", "  Aucun virement dans Stripe  ")).toEqual({ ok: true, status: "failed" });
    expect(rpc).toHaveBeenCalledWith("mark_coin_withdrawal_failed", { p_withdrawal_id: "w", p_note: "Aucun virement dans Stripe" });
    rpc.mockResolvedValueOnce({ data: { id: "w", status: "failed" }, error: null });
    expect((await markWithdrawal({ rpc }, "w", "paid", "Virement vu dans Stripe", "")).ok).toBe(false);
    expect(rpc).toHaveBeenLastCalledWith("mark_coin_withdrawal_paid", { p_withdrawal_id: "w", p_note: "Virement vu dans Stripe", p_transfer_id: null });
  });
});

describe("« À traiter » : reste du séquestre", () => {
  it("mène au cadre de la page de la quête, et l'assistant sait le dire", () => {
    const a = { kind: "quest_escrow_remainder" as const, context_type: "QUEST", context_id: "q1", context_name: "Quête", total: 1, first_id: "q1" };
    expect(pendingHref(a)).toBe("/quests/q1#escrow-remainder");
    expect(sortPending([a])).toHaveLength(1);
    expect(PENDING_ORDER).toContain("quest_escrow_remainder");
    expect(PENDING_LABELS.quest_escrow_remainder).toBeTruthy();
    for (const lang of [fr, en]) {
      expect(get(lang as Lang, "homePending.kinds.quest_escrow_remainder_one")).toBeTruthy();
      expect(get(lang as Lang, "homePending.actions.quest_escrow_remainder")).toBeTruthy();
    }
  });
});

describe("migration 20270119230000", () => {
  it("decide_coin_withdrawal reprend 20270119170000 et refuse sa propre demande", () => {
    const before = fn(WITHDRAWALS, "decide_coin_withdrawal");
    const after = fn(SQL, "decide_coin_withdrawal");
    expect(after).toContain("RAISE EXCEPTION 'coin_withdrawal.own_request'");
    expect(after.replace(/\n {2}-- Personne ne décide[\s\S]*?END IF;/, "")).toBe(before);
  });

  it("la clôture à la main est réservée aux superadmins et réutilise complete / fail sans les ouvrir", () => {
    const check = fn(SQL, "coin_withdrawal_manual_check");
    expect(check).toContain("public.has_role(v_uid, 'superadmin')");
    expect(check).toContain("coin_withdrawal.note_required");
    expect(check).toContain("coin_withdrawal.own_request");
    expect(fn(SQL, "mark_coin_withdrawal_paid")).toContain("PERFORM public.complete_coin_withdrawal(");
    expect(fn(SQL, "mark_coin_withdrawal_failed")).toContain("PERFORM public.fail_coin_withdrawal(");
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.(complete|fail)_coin_withdrawal\(/);
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.coin_withdrawal_manual_check(uuid, text) FROM PUBLIC, anon, authenticated, service_role;");
  });

  it("notify_platform_admins garde ses sortes et ajoute la demande de retrait, sans montant", () => {
    const before = fn(ALERTS_BEFORE, "notify_platform_admins");
    const after = fn(SQL, "notify_platform_admins");
    const branch = after.slice(after.indexOf("IF p_type = 'COIN_WITHDRAWAL_REQUEST' THEN"), after.indexOf("IF p_type NOT IN ("));
    expect(branch).not.toMatch(/amount|stripe|email/);
    expect(branch).toContain("notify_payments_and_shares");
    expect(branch).toContain("w.user_id <> v_uid");
    // Le reste est inchangé (hormis les variables déclarées pour la nouvelle branche).
    const tail = (s: string) => s.slice(s.indexOf("IF p_type NOT IN ("));
    expect(tail(after)).toBe(tail(before));
  });

  it("refund_quest_funding : responsables de la quête, au prorata, une seule logique pour annuler et clore", () => {
    const refund = fn(SQL, "refund_quest_funding");
    expect(refund).toContain("public.is_quest_admin(_quest_id, _actor_id)");
    expect(refund).toContain("public.quest_credit_refund(_quest_id, _actor_id)");
    expect(fn(SQL, "decide_quest_escrow_remainder")).toContain("public.quest_credit_refund(p_quest_id, v_caller)");
    expect(fn(SQL, "settle_quest_escrow_remainders")).toContain("public.quest_credit_refund(r.quest_id, NULL)");
    const plan = fn(SQL, "quest_credit_refund_plan");
    expect(plan).toContain("ORDER BY b.rem DESC");
    expect(plan).toContain("least(b.a, b.t) - sum(b.share) OVER ()");
    // Les réglages de la garde des profils restent ceux de 20270119180000.
    expect(fn(SQL, "quest_credit_refund")).toContain("set_config('ctg.credits_refund', 'on', true)");
    expect(fn(ESCROW_BEFORE, "refund_quest_funding", "CREATE FUNCTION")).toContain("ctg.credits_refund");
    for (const internal of ["quest_credit_claims(uuid)", "quest_credit_refund_plan(uuid, bigint)", "quest_credit_refund(uuid, uuid)",
      "notification_write_system(uuid, text, text, jsonb, text, text, text, jsonb)", "quest_escrow_lead_ids(uuid)"]) {
      expect(SQL, internal).not.toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${internal.replace(/[()]/g, "\\$&")} TO`));
    }
  });

  it("le reste du séquestre a 30 jours, un rappel à J+25, et un passage horaire de pg_cron", () => {
    expect(fn(SQL, "quest_escrow_remainder_open")).toContain("NEW.closed_at + interval '30 days'");
    expect(fn(SQL, "settle_quest_escrow_remainders")).toContain("x.closed_at + interval '25 days'");
    expect(SQL).toContain("SELECT cron.schedule('quest-escrow-remainders-hourly', '25 * * * *'");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.settle_quest_escrow_remainders() FROM PUBLIC, anon, authenticated;");
    expect(fn(SQL, "decide_quest_escrow_remainder")).toContain("quest_escrow.self_recipient");
    expect(fn(SQL, "decide_quest_escrow_remainder")).toContain("public.quest_distribution_recipient_ok(p_quest_id, v_user)");
  });

  it("home_pending_actions garde toutes ses branches et ajoute quest_escrow_remainder", () => {
    const branches = (sql: string) => [...fn(sql, "home_pending_actions").matchAll(/SELECT '([a-z_]+)'/g)].map((m) => m[1]);
    const before = branches(HOME_BEFORE);
    expect(before.length).toBeGreaterThan(12);
    expect(branches(SQL)).toEqual([...before, "quest_escrow_remainder"]);
    expect(fn(SQL, "home_pending_actions").replace(/\n\n {4}-- Reste du séquestre[\s\S]*?is_quest_admin\(x\.quest_id, me\.uid\)/, ""))
      .toBe(fn(HOME_BEFORE, "home_pending_actions"));
  });

  it("notification_fr_text garde tous les textes d'avant ; les cinq nouveaux suivent fr.json", () => {
    const keys = (sql: string) => [...fn(sql, "notification_fr_text").matchAll(/^\s+\('([A-Za-z.]+)', '/gm)].map((m) => m[1]);
    const added = ["coinWithdrawalRequested", "questEscrowRemainderOpen", "questEscrowRemainderReminder", "questEscrowRefunded", "questEscrowCreditsDistributed"];
    expect(keys(SQL)).toEqual([...keys(NEED_LOOP), ...added]);
    const notifFr = fr.notif as unknown as Record<string, { title: string; body: string }>;
    const notifEn = en.notif as unknown as Record<string, { title: string; body: string }>;
    for (const key of added) {
      const { title, body } = notifFr[key];
      expect(SQL, key).toContain(`('${key}', '${title.replace(/'/g, "''")}', '${body.replace(/'/g, "''")}')`);
      for (const p of body.match(/\{\{\w+\}\}/g) ?? []) expect(notifEn[key].body + notifEn[key].title, `${key} ${p}`).toContain(p);
    }
  });

  it("le retour arrière remet les versions d'avant", () => {
    expect(ROLLBACK).toContain("cron.unschedule('quest-escrow-remainders-hourly')");
    expect(ROLLBACK).toContain("DROP TABLE IF EXISTS public.quest_escrow_remainders;");
    expect(fn(ROLLBACK, "decide_coin_withdrawal")).toBe(fn(WITHDRAWALS, "decide_coin_withdrawal"));
    expect(fn(ROLLBACK, "home_pending_actions")).toBe(fn(HOME_BEFORE, "home_pending_actions"));
    expect(fn(ROLLBACK, "notification_fr_text")).toBe(fn(NEED_LOOP, "notification_fr_text"));
    expect(fn(ROLLBACK, "notify_platform_admins")).toBe(fn(ALERTS_BEFORE, "notify_platform_admins"));
    expect(fn(ROLLBACK, "refund_quest_funding")).toBe(fn(ESCROW_BEFORE, "refund_quest_funding", "CREATE FUNCTION").replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION"));
  });
});
