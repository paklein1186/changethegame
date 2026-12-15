// Retraits de Coins côté administration (migrations 20270119140000, 20270119170000 et 20270119230000).
// La liste vient de admin_coin_withdrawals() (admins et superadmins, sans identifiant Stripe) ; la décision passe par
// decide_coin_withdrawal (jamais sur sa propre demande) ; le versement d'une demande approuvée par la fonction serveur
// process-gameb-withdrawal, qui relit le montant en base ; une demande au virement incertain se clôt à la main par un·e
// superadmin (mark_coin_withdrawal_paid / mark_coin_withdrawal_failed), note obligatoire. L'écran n'envoie jamais de
// montant.

import type { FunctionResult } from "@/lib/callFunction";

export type AdminCoinWithdrawal = {
  id: string;
  user_id: string;
  user_name: string;
  avatar_url: string | null;
  amount_tokens: number;
  amount_fiat: number;
  currency: string;
  current_rate: number | null;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  reviewer_name: string | null;
  admin_note: string | null;
  processed_at: string | null;
  completed_at: string | null;
  /** Coins réservés à la demande ; faux pour une demande antérieure au 2026-12-15, qui ne peut qu'être refusée. */
  reserved: boolean;
  refunded: boolean;
  /** Compte Stripe Connect de la personne prêt à recevoir (aucun identifiant n'arrive à l'écran). */
  connect_ready: boolean;
  /** La demande de l'admin connecté·e : ni approbation ni refus (la base le refuse aussi). */
  own_request: boolean;
  /** Demande « processing » que l'admin connecté·e peut clore à la main (superadmin, pas la sienne). */
  can_mark: boolean;
  /** Close à la main après vérification dans Stripe. */
  manually_resolved: boolean;
};

/** Demandes qui attendent encore la plateforme : à décider, à verser, ou virement incertain à vérifier. */
export const OPEN_WITHDRAWAL_STATUSES = ["pending", "approved", "processing"] as const;
export const isOpenWithdrawal = (status: string) => (OPEN_WITHDRAWAL_STATUSES as readonly string[]).includes(status);

export type WithdrawalAction = "approve" | "reject" | "payout" | "mark_paid" | "mark_failed";

/**
 * Ce que l'admin peut faire d'une demande : approuver (Coins réservés seulement) ou refuser une demande en attente,
 * relancer le versement d'une demande approuvée. Une demande « processing » attend une vérification dans Stripe : seul·e
 * un·e superadmin qui n'en est pas l'auteur·ice la clôt à la main (versé, ou échoué et Coins rendus). Sur sa propre
 * demande, les boutons restent visibles mais grisés (withdrawalBlockedReason).
 */
export function withdrawalActions(w: Pick<AdminCoinWithdrawal, "status" | "reserved"> & Partial<Pick<AdminCoinWithdrawal, "can_mark">>): WithdrawalAction[] {
  if (w.status === "pending") return w.reserved ? ["approve", "reject"] : ["reject"];
  if (w.status === "approved") return ["payout"];
  if (w.status === "processing" && w.can_mark) return ["mark_paid", "mark_failed"];
  return [];
}

/** Pourquoi les décisions d'une demande sont grisées (clé de traduction), ou null. */
export function withdrawalBlockedReason(w: Pick<AdminCoinWithdrawal, "status" | "own_request">): string | null {
  if (w.own_request && w.status === "pending") return "uiAdminCoinWithdrawals.ownRequest";
  return null;
}

/** Une note de clôture à la main : ce qui a été vérifié dans Stripe, 10 caractères au moins (la base le vérifie aussi). */
export const MANUAL_NOTE_MIN = 10;
export const manualNoteOk = (note: string) => note.trim().length >= MANUAL_NOTE_MIN;
/** Identifiant de virement facultatif : lettres, chiffres, « _ » ou « - », comme la base l'accepte. */
export const transferIdOk = (id: string) => id.trim() === "" || /^[A-Za-z0-9_-]{3,255}$/.test(id.trim());

/** Les demandes ouvertes d'abord (la plus ancienne attend depuis le plus longtemps), puis l'historique, récent en tête. */
export function splitWithdrawals(rows: AdminCoinWithdrawal[]) {
  const open = rows.filter((r) => isOpenWithdrawal(r.status)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const history = rows.filter((r) => !isOpenWithdrawal(r.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { open, history };
}

export function normalizeWithdrawal(raw: Record<string, unknown>): AdminCoinWithdrawal {
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return {
    id: String(raw.id),
    user_id: String(raw.user_id),
    user_name: str(raw.user_name) ?? "—",
    avatar_url: str(raw.avatar_url),
    amount_tokens: num(raw.amount_tokens) ?? 0,
    amount_fiat: num(raw.amount_fiat) ?? 0,
    currency: str(raw.currency) ?? "EUR",
    current_rate: num(raw.current_rate),
    status: String(raw.status ?? "pending"),
    created_at: String(raw.created_at),
    reviewed_at: str(raw.reviewed_at),
    reviewer_name: str(raw.reviewer_name),
    admin_note: str(raw.admin_note),
    processed_at: str(raw.processed_at),
    completed_at: str(raw.completed_at),
    reserved: raw.reserved === true,
    refunded: raw.refunded === true,
    connect_ready: raw.connect_ready === true,
    own_request: raw.own_request === true,
    can_mark: raw.can_mark === true,
    manually_resolved: raw.manually_resolved === true,
  };
}

/** Les refus de la base et du versement que l'écran sait traduire (coin_withdrawal.xxx). */
export const ADMIN_WITHDRAWAL_ERROR_CODES = [
  "admin_required",
  "not_found",
  "not_pending",
  "not_reserved",
  "not_approved",
  "below_minimum",
  "connect_required",
  "payouts_disabled",
  "account_unreadable",
  "stripe_refused",
  "stripe_uncertain",
  "own_request",
  "superadmin_required",
  "note_required",
  "invalid_transfer",
  "not_processing",
] as const;

/** Clé de traduction d'un refus, ou null : l'écran montre alors le message tel quel. */
export function adminWithdrawalErrorKey(message: string | null | undefined): string | null {
  const code = /coin_withdrawal\.([a-z_]+)/.exec(message ?? "")?.[1];
  if (code && (ADMIN_WITHDRAWAL_ERROR_CODES as readonly string[]).includes(code)) return `uiAdminCoinWithdrawals.error.${code}`;
  if (/forbidden/i.test(message ?? "")) return "uiAdminCoinWithdrawals.error.admin_required";
  return null;
}

type RpcClient = {
  rpc: (fn: "decide_coin_withdrawal", args: { p_withdrawal_id: string; p_approve: boolean; p_note: string | null }) => PromiseLike<{
    data: unknown;
    error: { message?: string } | null;
  }>;
};

type MarkClient = {
  rpc: (fn: "mark_coin_withdrawal_paid" | "mark_coin_withdrawal_failed", args: Record<string, unknown>) => PromiseLike<{
    data: unknown;
    error: { message?: string } | null;
  }>;
};

/** Une étape réussie (status écrit par la base) ou son refus (message brut, à traduire par adminWithdrawalErrorKey). */
export type WithdrawalStepResult = { ok: boolean; status?: string; message?: string };

/**
 * Approuve ou refuse une demande. La base renvoie le statut écrit : sans lui (refus silencieux), c'est un échec.
 */
export async function decideWithdrawal(client: RpcClient, id: string, approve: boolean, note?: string | null): Promise<WithdrawalStepResult> {
  const trimmed = note?.trim() ? note.trim().slice(0, 1000) : null;
  const { data, error } = await client.rpc("decide_coin_withdrawal", { p_withdrawal_id: id, p_approve: approve, p_note: trimmed });
  const status = (data as { status?: unknown } | null)?.status;
  const expected = approve ? "approved" : "rejected";
  if (error || status !== expected) return { ok: false, message: error?.message ?? "coin_withdrawal.not_pending" };
  return { ok: true, status: expected };
}

type Call = (name: string, body: Record<string, unknown>) => Promise<FunctionResult<{ success?: boolean; transfer_id?: string }>>;

/**
 * Verse une demande approuvée par process-gameb-withdrawal (admin de la plateforme, montant relu en base). Le serveur
 * passe la demande à « completed », à « failed » (Coins rendus) ou la laisse « processing » si Stripe n'a pas répondu
 * clairement ; l'identifiant du virement n'est pas gardé à l'écran.
 */
export async function payoutWithdrawal(call: Call, id: string): Promise<WithdrawalStepResult> {
  const { data, error } = await call("process-gameb-withdrawal", { withdrawal_id: id });
  if (error || !data?.success) {
    return { ok: false, message: error?.message ?? error?.code ?? "coin_withdrawal.stripe_uncertain" };
  }
  return { ok: true, status: "completed" };
}

/**
 * Clôt à la main une demande au virement incertain, après vérification dans Stripe : versée (identifiant du virement
 * facultatif, gardé en base, jamais réaffiché) ou échouée (les Coins reviennent). La base vérifie le rôle, la note et
 * le statut ; sans le statut attendu en retour, c'est un échec.
 */
export async function markWithdrawal(client: MarkClient, id: string, outcome: "paid" | "failed", note: string, transferId?: string | null): Promise<WithdrawalStepResult> {
  const trimmed = note.trim().slice(0, 1000);
  if (!manualNoteOk(trimmed)) return { ok: false, message: "coin_withdrawal.note_required" };
  const transfer = transferId?.trim() || null;
  if (outcome === "paid" && transfer && !transferIdOk(transfer)) return { ok: false, message: "coin_withdrawal.invalid_transfer" };
  const { data, error } = outcome === "paid"
    ? await client.rpc("mark_coin_withdrawal_paid", { p_withdrawal_id: id, p_note: trimmed, p_transfer_id: transfer })
    : await client.rpc("mark_coin_withdrawal_failed", { p_withdrawal_id: id, p_note: trimmed });
  const status = (data as { status?: unknown } | null)?.status;
  const expected = outcome === "paid" ? "completed" : "failed";
  if (error || status !== expected) return { ok: false, message: error?.message ?? "coin_withdrawal.not_processing" };
  return { ok: true, status: expected };
}
