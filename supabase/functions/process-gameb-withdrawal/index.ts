import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import {
  authorizeWithdrawalCaller,
  bearerToken,
  stripeFailureIsDefinitive,
  withdrawalAmountCents,
} from "../_shared/coin-withdrawal.ts";

// Verse un retrait de Coins approuvé (migration 20270119140000_coins_withdrawal_guard.sql).
// Réservé au serveur (clé de service) et aux admins de la plateforme : la personne demande par
// request_coin_withdrawal, un admin approuve par decide_coin_withdrawal, puis ce versement :
//   1. claim_coin_withdrawal passe la demande « approved » → « processing » avant Stripe (un second appel échoue) ;
//   2. le montant envoyé est celui relu en base, avec la demande comme clé d'idempotence Stripe ;
//   3. complete_coin_withdrawal si Stripe accepte ; fail_coin_withdrawal (Coins rendus) si Stripe refuse ou si
//      rien n'est parti ; sinon (réponse incertaine) la demande reste « processing » pour vérification.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey, { auth: { persistSession: false } });

  const caller = await authorizeWithdrawalCaller(bearerToken(req.headers.get("Authorization")), {
    serviceKey,
    userIdFromToken: async (token) => {
      const { data, error } = await supabase.auth.getUser(token);
      return error ? null : data.user?.id ?? null;
    },
    hasRole: async (userId, role) => {
      const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
      return data === true;
    },
  });
  if (!caller) return json({ error: "Forbidden: platform admin required" }, 403);

  let withdrawalId: unknown;
  try {
    withdrawalId = (await req.json())?.withdrawal_id;
  } catch {
    return json({ error: "Invalid body" }, 400);
  }
  if (typeof withdrawalId !== "string" || !uuidRegex.test(withdrawalId)) {
    return json({ error: "Invalid withdrawal_id" }, 400);
  }

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeKey) return json({ error: "STRIPE_SECRET_KEY not configured" }, 500);
  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

  // 1. Prise en charge : une seule fois.
  const { data: claimed, error: claimError } = await supabase.rpc("claim_coin_withdrawal", { p_withdrawal_id: withdrawalId });
  if (claimError || !claimed) {
    return json({ error: claimError?.message ?? "coin_withdrawal.not_approved" }, 409);
  }
  const w = claimed as {
    id: string; user_id: string; amount_tokens: number; amount_fiat: number | string; currency: string | null;
    stripe_account_id: string | null; onboarding_complete: boolean;
  };

  const failSafely = async (note: string, status = 409) => {
    const { error } = await supabase.rpc("fail_coin_withdrawal", { p_withdrawal_id: w.id, p_note: note });
    if (error) console.error("[PROCESS-COIN-WITHDRAWAL] fail_coin_withdrawal:", w.id, error.message);
    return json({ error: note, status: "failed", coins_released: !error }, status);
  };

  // 2. Avant Stripe : rien n'est parti, un échec rend les Coins.
  const amountCents = withdrawalAmountCents(w.amount_fiat);
  if (amountCents === null || amountCents < 100) return failSafely("coin_withdrawal.below_minimum");
  if (!w.stripe_account_id || !w.onboarding_complete) return failSafely("coin_withdrawal.connect_required");
  try {
    const account = await stripe.accounts.retrieve(w.stripe_account_id);
    if (!account.payouts_enabled) return failSafely("coin_withdrawal.payouts_disabled");
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return failSafely(`coin_withdrawal.account_unreadable: ${msg}`, 502);
  }

  // 3. Le virement, montant relu en base, demande = clé d'idempotence.
  let transferId: string;
  try {
    const transfer = await stripe.transfers.create(
      {
        amount: amountCents,
        currency: (w.currency ?? "EUR").toLowerCase(),
        destination: w.stripe_account_id,
        description: `Coins withdrawal: ${w.amount_tokens} coins`,
        metadata: { withdrawal_id: w.id, user_id: w.user_id, tokens_burned: String(w.amount_tokens) },
      },
      { idempotencyKey: w.id },
    );
    transferId = transfer.id;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[PROCESS-COIN-WITHDRAWAL] Stripe:", w.id, msg);
    if (stripeFailureIsDefinitive(error)) return failSafely(`coin_withdrawal.stripe_refused: ${msg}`, 502);
    return json({
      error: `coin_withdrawal.stripe_uncertain: ${msg}`,
      status: "processing",
      hint: "Check Stripe for a transfer with metadata.withdrawal_id before completing or failing this request.",
    }, 502);
  }

  // 4. Fait.
  const { error: completeError } = await supabase.rpc("complete_coin_withdrawal", {
    p_withdrawal_id: w.id,
    p_transfer_id: transferId,
  });
  if (completeError) {
    console.error("[PROCESS-COIN-WITHDRAWAL] complete_coin_withdrawal:", w.id, transferId, completeError.message);
    return json({ error: completeError.message, status: "processing", transfer_id: transferId }, 500);
  }

  return json({
    success: true,
    transfer_id: transferId,
    amount_fiat: w.amount_fiat,
    tokens_burned: w.amount_tokens,
    processed_by: caller.kind === "admin" ? caller.userId : "server",
  });
});
