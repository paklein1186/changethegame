import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  adminWithdrawalErrorKey,
  decideWithdrawal,
  normalizeWithdrawal,
  payoutWithdrawal,
  splitWithdrawals,
  withdrawalActions,
  type AdminCoinWithdrawal,
} from "@/lib/coinWithdrawalAdmin";
import { groupPending, needsDecision, PENDING_KIND_LINKS, PENDING_KINDS } from "@/lib/platformPending";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
const SQL = read("supabase/migrations/20270119170000_admin_coin_withdrawals.sql");
const GUARD = read("supabase/migrations/20270119140000_coins_withdrawal_guard.sql");
const PREVIOUS = read("supabase/migrations/20270119160000_territory_stewards_validated.sql");
const ROLLBACK = read("supabase/rollbacks/20270119170000_admin_coin_withdrawals.sql");
/** Le corps d'une fonction SQL, de son CREATE à son END. */
const fn = (sql: string, name: string) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf("END $$;", start));
};

const row = (over: Partial<AdminCoinWithdrawal>): AdminCoinWithdrawal => ({
  id: "w", user_id: "u", user_name: "Personne", avatar_url: null, amount_tokens: 40, amount_fiat: 20, currency: "EUR",
  current_rate: 0.5, status: "pending", created_at: "2026-12-15T10:00:00Z", reviewed_at: null, reviewer_name: null,
  admin_note: null, processed_at: null, completed_at: null, reserved: true, refunded: false, connect_ready: true,
  own_request: false, can_mark: false, manually_resolved: false, ...over,
});

describe("retraits de Coins côté administration", () => {
  it("propose approuver/refuser une demande réservée, refuser seulement une ancienne, verser une approuvée", () => {
    expect(withdrawalActions(row({}))).toEqual(["approve", "reject"]);
    expect(withdrawalActions(row({ reserved: false }))).toEqual(["reject"]);
    expect(withdrawalActions(row({ status: "approved" }))).toEqual(["payout"]);
    for (const status of ["processing", "completed", "rejected", "failed"]) expect(withdrawalActions(row({ status }))).toEqual([]);
  });

  it("met les demandes ouvertes d'abord (la plus ancienne en tête), puis l'historique récent en tête", () => {
    const { open, history } = splitWithdrawals([
      row({ id: "done-old", status: "completed", created_at: "2026-12-01T00:00:00Z" }),
      row({ id: "new", created_at: "2026-12-14T00:00:00Z" }),
      row({ id: "stuck", status: "processing", created_at: "2026-12-10T00:00:00Z" }),
      row({ id: "done-new", status: "rejected", created_at: "2026-12-12T00:00:00Z" }),
    ]);
    expect(open.map((r) => r.id)).toEqual(["stuck", "new"]);
    expect(history.map((r) => r.id)).toEqual(["done-new", "done-old"]);
  });

  it("lit les nombres que PostgREST rend en texte", () => {
    const w = normalizeWithdrawal({ id: "w", user_id: "u", amount_tokens: "40", amount_fiat: "20.00", current_rate: null, status: "pending", created_at: "x", reserved: true });
    expect(w.amount_tokens).toBe(40);
    expect(w.amount_fiat).toBe(20);
    expect(w.current_rate).toBeNull();
    expect(w.connect_ready).toBe(false);
  });

  it("traduit les refus de la base et du versement", () => {
    expect(adminWithdrawalErrorKey("coin_withdrawal.not_reserved")).toBe("uiAdminCoinWithdrawals.error.not_reserved");
    expect(adminWithdrawalErrorKey("coin_withdrawal.stripe_refused: No such destination")).toBe("uiAdminCoinWithdrawals.error.stripe_refused");
    expect(adminWithdrawalErrorKey("Forbidden: platform admin required")).toBe("uiAdminCoinWithdrawals.error.admin_required");
    expect(adminWithdrawalErrorKey("STRIPE_SECRET_KEY not configured")).toBeNull();
    for (const lang of [fr, en]) {
      for (const code of Object.keys(fr.uiAdminCoinWithdrawals.error)) {
        expect((lang.uiAdminCoinWithdrawals.error as Record<string, string>)[code], code).toBeTruthy();
      }
    }
  });

  it("décide par decide_coin_withdrawal et vérifie le statut renvoyé (un refus silencieux est un échec)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "w", status: "rejected" }, error: null });
    expect(await decideWithdrawal({ rpc }, "w", false, "  Compte à vérifier  ")).toEqual({ ok: true, status: "rejected" });
    expect(rpc).toHaveBeenCalledWith("decide_coin_withdrawal", { p_withdrawal_id: "w", p_approve: false, p_note: "Compte à vérifier" });
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await decideWithdrawal({ rpc }, "w", true)).ok).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "coin_withdrawal.not_pending" } });
    expect(await decideWithdrawal({ rpc }, "w", true, "")).toEqual({ ok: false, message: "coin_withdrawal.not_pending" });
    expect(rpc).toHaveBeenLastCalledWith("decide_coin_withdrawal", { p_withdrawal_id: "w", p_approve: true, p_note: null });
  });

  it("verse par process-gameb-withdrawal avec le seul identifiant de la demande, et rend l'erreur du serveur", async () => {
    const call = vi.fn().mockResolvedValue({ data: { success: true, transfer_id: "tr_x" }, error: null });
    expect(await payoutWithdrawal(call, "w")).toEqual({ ok: true, status: "completed" });
    expect(call).toHaveBeenCalledWith("process-gameb-withdrawal", { withdrawal_id: "w" });
    call.mockResolvedValueOnce({ data: null, error: { code: null, message: "coin_withdrawal.payouts_disabled" } });
    expect(await payoutWithdrawal(call, "w")).toEqual({ ok: false, message: "coin_withdrawal.payouts_disabled" });
  });

  it("« À traiter » : une sorte coin_withdrawal qui attend une décision et mène à la page des retraits", () => {
    expect(PENDING_KINDS).toContain("coin_withdrawal");
    expect(needsDecision("coin_withdrawal")).toBe(true);
    expect(PENDING_KIND_LINKS.coin_withdrawal).toBe("/admin/economy/payments?tab=withdrawals");
    const groups = groupPending([{ kind: "coin_withdrawal", item_id: "w", entity_id: "u", title: "Personne", detail: "pending", severity: null,
      created_at: "2026-12-15", link: "/admin/economy/payments?tab=withdrawals", total: 3 }]);
    expect(groups[0]).toMatchObject({ kind: "coin_withdrawal", total: 3 });
    expect(fr.uiAdminPending.kind.coin_withdrawal).toBeTruthy();
    expect(en.uiAdminPending.kind.coin_withdrawal).toBeTruthy();
  });
});

describe("migration 20270119170000", () => {
  it("la liste est réservée aux admins et superadmins, sans identifiant Stripe", () => {
    const list = fn(SQL, "admin_coin_withdrawals");
    expect(list).toContain("public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')");
    expect(list).toContain("SECURITY DEFINER");
    expect(list).not.toMatch(/w\.stripe_(transfer_id|connect_account_id)/);
    expect(list).not.toMatch(/p\.stripe_account_id\s*,/);
    expect(list).not.toContain("email");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.admin_coin_withdrawals(integer) FROM PUBLIC, anon;");
  });

  it("decide / complete / fail reprennent 20270119140000 à l'identique, plus la notification", () => {
    for (const name of ["decide_coin_withdrawal", "complete_coin_withdrawal", "fail_coin_withdrawal"]) {
      const before = fn(GUARD, name);
      const after = fn(SQL, name);
      expect(after.replace(/\n\s*PERFORM public\.coin_withdrawal_notify\([^)]*\);/, ""), name).toBe(before);
      expect(after, name).toContain("PERFORM public.coin_withdrawal_notify(");
    }
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.coin_withdrawal_notify(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.complete_coin_withdrawal(uuid, text) TO service_role;");
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.(complete|fail)_coin_withdrawal\([^)]*\) TO [^;]*authenticated/);
  });

  it("platform_pending_actions garde toutes ses branches et n'expose pas le montant d'un retrait", () => {
    const branches = (sql: string) => [...fn(sql, "platform_pending_actions").matchAll(/SELECT '([a-z_]+)'/g)].map((m) => m[1]);
    const before = branches(PREVIOUS);
    expect(before.length).toBeGreaterThan(8);
    expect(branches(SQL)).toEqual(expect.arrayContaining([...before, "coin_withdrawal"]));
    const branch = fn(SQL, "platform_pending_actions").split("SELECT 'coin_withdrawal'")[1].split("UNION ALL")[0];
    expect(branch).not.toMatch(/amount|stripe|email/);
    expect(fn(SQL, "platform_pending_actions").replace(/\n {4}-- Retraits de Coins[\s\S]*?\n\n(?= {4}UNION ALL\n {4}SELECT 'report')/, "\n"))
      .toBe(fn(PREVIOUS, "platform_pending_actions"));
  });

  it("notification_fr_text garde tous les textes d'avant ; les quatre nouveaux suivent fr.json", () => {
    const keys = (sql: string) => [...fn(sql, "notification_fr_text").matchAll(/^\s+\('([A-Za-z.]+)', '/gm)].map((m) => m[1]);
    expect(keys(PREVIOUS).length).toBeGreaterThan(60);
    expect(keys(SQL)).toEqual([...keys(PREVIOUS), "coinWithdrawalApproved", "coinWithdrawalRejected", "coinWithdrawalCompleted", "coinWithdrawalFailed"]);
    const notif = fr.notif as unknown as Record<string, { title: string; body: string }>;
    for (const key of ["coinWithdrawalApproved", "coinWithdrawalRejected", "coinWithdrawalCompleted", "coinWithdrawalFailed"]) {
      const { title, body } = notif[key];
      expect(SQL, key).toContain(`('${key}', '${title.replace(/'/g, "''")}', '${body.replace(/'/g, "''")}')`);
      expect((en.notif as unknown as Record<string, { title: string; body: string }>)[key]?.body, key).toContain("{{coins}}");
    }
  });

  it("le retour arrière remet les versions d'avant et supprime les deux nouvelles fonctions", () => {
    expect(fn(ROLLBACK, "decide_coin_withdrawal")).toBe(fn(GUARD, "decide_coin_withdrawal"));
    expect(fn(ROLLBACK, "platform_pending_actions")).toBe(fn(PREVIOUS, "platform_pending_actions"));
    expect(fn(ROLLBACK, "notification_fr_text")).toBe(fn(PREVIOUS, "notification_fr_text"));
    expect(ROLLBACK).toContain("DROP FUNCTION IF EXISTS public.admin_coin_withdrawals(integer);");
    expect(ROLLBACK).toContain("DROP FUNCTION IF EXISTS public.coin_withdrawal_notify(uuid, uuid);");
  });
});
