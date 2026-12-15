// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import {
  memberCouponId, parsePlanCheckoutBody, planMetadata, quotePlan, type PlanPriceRow,
} from "../_shared/subscription-plans.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Credit Bundle config (maps bundle codes to Stripe price IDs)
const CREDIT_BUNDLES: Record<string, { credits: number; priceId: string; name: string }> = {
  STARTER_100: { credits: 100, priceId: "price_1SzRJsBttrYxqJqzDOZdcEfR", name: "Starter (100 Credits)" },
  CREATOR_300: { credits: 300, priceId: "price_1SzRJtBttrYxqJqz6Uwn7fN8", name: "Creator (300 Credits)" },
  CATALYST_1000: { credits: 1000, priceId: "price_1SzRJuBttrYxqJqzUnFTnprq", name: "Catalyst (1000 Credits)" },
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  );

  try {
    const authHeader = req.headers.get("Authorization")!;
    const token = authHeader.replace("Bearer ", "");
    const { data } = await supabaseClient.auth.getUser(token);
    const user = data.user;
    if (!user?.email) throw new Error("User not authenticated");

    const body = await req.json();
    const allowedModes = new Set(["credit_bundle", "xp_bundle", "subscription", "shares", "coins_topup"]);
    const mode = typeof body.mode === "string" ? body.mode : "";
    if (!allowedModes.has(mode)) {
      return new Response(JSON.stringify({ error: "Invalid mode. Use 'credit_bundle', 'xp_bundle', 'subscription', 'shares', or 'coins_topup'." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const bundleCode = typeof body.bundleCode === "string" ? body.bundleCode : "";
    const coinsAmount = typeof body.coinsAmount === "number" ? body.coinsAmount : (Number(body.coinsAmount) || 0);
    const shareClass = typeof body.shareClass === "string" ? body.shareClass : "";
    const quantity = typeof body.quantity === "number" ? body.quantity : (Number(body.quantity) || 0);
    const pricePerShare = typeof body.pricePerShare === "number" ? body.pricePerShare : (Number(body.pricePerShare) || 0);
    const origin = req.headers.get("origin") || "http://localhost:5173";

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Find or create customer
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    let customerId: string | undefined;
    if (customers.data.length > 0) {
      customerId = customers.data[0].id;
    }

    if (mode === "credit_bundle") {
      // One-off credit bundle purchase
      const bundle = CREDIT_BUNDLES[bundleCode];
      if (!bundle) throw new Error(`Invalid bundle code: ${bundleCode}`);

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        customer_email: customerId ? undefined : user.email,
        line_items: [{ price: bundle.priceId, quantity: 1 }],
        mode: "payment",
        success_url: `${origin}/me/credits?success=true&bundle=${bundleCode}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/me/credits?canceled=true`,
        metadata: {
          type: "credit_bundle",
          bundle_code: bundleCode,
          credits_amount: String(bundle.credits),
          user_id: user.id,
        },
      });

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } else if (mode === "subscription") {
      // Plan d'abonnement : le navigateur ne donne que le plan, l'intervalle et, pour Structure, les sièges et l'entité
      // payeuse. Le prix vient de subscription_plans, la remise sociétaire de la base (subscription_payer_is_member) ;
      // un identifiant de prix envoyé par le navigateur est ignoré. Les prix sont passés en ligne (price_data) : aucun
      // prix Stripe à créer à la main, et la base reste la seule source des montants (migration 20270119240000).
      const reply = (status: number, code: string) =>
        new Response(JSON.stringify({ error: code, code }), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const request = parsePlanCheckoutBody(body);
      if ("error" in request) return reply(400, request.error);

      const admin = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
        { auth: { persistSession: false } },
      );
      const { data: plan } = await admin
        .from("subscription_plans")
        .select("code, name, monthly_price_amount, yearly_price_amount, monthly_price_currency, price_per_seat, min_seats, member_discount_percent, is_public")
        .eq("code", request.planCode)
        .maybeSingle();
      if (!plan) return reply(400, "plan_not_offered");

      let payingCustomer = customerId;
      if (request.payer) {
        const { data: allowed, error: allowedError } = await admin.rpc("can_pay_structure_plan", {
          p_user: user.id, p_entity_type: request.payer.type, p_entity_id: request.payer.id,
        });
        if (allowedError) throw new Error(`can_pay_structure_plan: ${allowedError.message}`);
        if (allowed !== true) return reply(403, "not_entity_admin");
        const { data: previous } = await admin
          .from("entity_subscriptions")
          .select("status, stripe_customer_id")
          .eq("entity_type", request.payer.type)
          .eq("entity_id", request.payer.id)
          .order("started_at", { ascending: false });
        if ((previous ?? []).some((r) => r.status === "ACTIVE" || r.status === "TRIAL")) return reply(409, "entity_already_subscribed");
        // Le client Stripe de l'entité, jamais celui de la personne qui paie pour elle.
        payingCustomer = (previous ?? []).find((r) => r.stripe_customer_id)?.stripe_customer_id ?? undefined;
      } else {
        const { data: current } = await admin
          .from("user_subscriptions")
          .select("status, subscription_plans(code)")
          .eq("user_id", user.id)
          .eq("is_current", true)
          .maybeSingle();
        const currentCode = (current as { subscription_plans?: { code?: string } | null } | null)?.subscription_plans?.code ?? "FREE";
        if (current && currentCode !== "FREE" && ["ACTIVE", "TRIAL"].includes(current.status)) return reply(409, "already_subscribed");
      }

      const { data: isMember, error: memberError } = await admin.rpc("subscription_payer_is_member", {
        p_user: user.id, p_entity_type: request.payer?.type ?? null, p_entity_id: request.payer?.id ?? null,
      });
      if (memberError) throw new Error(`subscription_payer_is_member: ${memberError.message}`);

      const quote = quotePlan(plan as PlanPriceRow, request.interval, request.seats, isMember === true);
      if ("error" in quote) return reply(400, quote.error);

      // Remise sociétaire : un coupon Stripe « pour toujours », retiré au renouvellement par stripe-webhook si le
      // payeur n'est plus sociétaire. Créé ici s'il manque (en mode test sur le compte de test).
      let discounts: { coupon: string }[] | undefined;
      if (quote.discountPercent > 0) {
        const couponId = memberCouponId(quote.discountPercent);
        try {
          await stripe.coupons.retrieve(couponId);
        } catch {
          try {
            await stripe.coupons.create({
              id: couponId, percent_off: quote.discountPercent, duration: "forever", name: `Remise sociétaire ${quote.discountPercent} %`,
            });
          } catch (couponError) {
            if ((couponError as { code?: string }).code !== "resource_already_exists") throw couponError;
          }
        }
        discounts = [{ coupon: couponId }];
      }

      const metadata = planMetadata(user.id, request, quote);
      const session = await stripe.checkout.sessions.create({
        customer: payingCustomer,
        customer_email: payingCustomer ? undefined : user.email,
        line_items: [{
          price_data: {
            currency: quote.currency,
            product_data: { name: `${plan.name} (${request.interval === "year" ? "annuel" : "mensuel"})` },
            unit_amount: quote.unitAmountCents,
            recurring: { interval: request.interval },
          },
          quantity: quote.quantity,
        }],
        mode: "subscription",
        discounts,
        subscription_data: { metadata },
        success_url: `${origin}/plans?success=true`,
        cancel_url: `${origin}/plans?canceled=true`,
        metadata,
      });

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } else if (mode === "xp_bundle") {
      // Legacy XP bundle support — redirect to credit bundles
      const legacyMap: Record<string, string> = {
        STARTER: "STARTER_100",
        GROWTH: "CREATOR_300",
        PRO: "CATALYST_1000",
      };
      const mappedCode = legacyMap[bundleCode] || bundleCode;
      const bundle = CREDIT_BUNDLES[mappedCode];
      if (!bundle) throw new Error(`Invalid bundle code: ${bundleCode}`);

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        customer_email: customerId ? undefined : user.email,
        line_items: [{ price: bundle.priceId, quantity: 1 }],
        mode: "payment",
        success_url: `${origin}/me/credits?success=true&bundle=${mappedCode}`,
        cancel_url: `${origin}/me/credits?canceled=true`,
        metadata: {
          type: "credit_bundle",
          bundle_code: mappedCode,
          credits_amount: String(bundle.credits),
          user_id: user.id,
        },
      });

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } else if (mode === "shares") {
      // Share purchase — only Class B allowed from frontend
      if (shareClass !== "B") {
        throw new Error("Class A shares require manual application. Please contact hello@changethegame.xyz");
      }
      const qty = Math.max(1, Math.min(100, Math.floor(quantity) || 1));
      // Server-enforced price — ignore client-supplied pricePerShare to prevent manipulation
      const unitPrice = 10;
      const totalAmount = qty * unitPrice * 100; // cents

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        customer_email: customerId ? undefined : user.email,
        line_items: [{
          price_data: {
            currency: "eur",
            product_data: { name: `Class B Community Shares (×${qty})` },
            unit_amount: unitPrice * 100,
          },
          quantity: qty,
        }],
        mode: "payment",
        success_url: `${origin}/shares?success=true&class=B&qty=${qty}`,
        cancel_url: `${origin}/shares?canceled=true`,
        metadata: {
          type: "share_purchase",
          share_class: "B",
          quantity: String(qty),
          price_per_share: String(unitPrice),
          user_id: user.id,
        },
      });

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } else if (mode === "coins_topup") {
      if (!coinsAmount || coinsAmount < 100) {
        throw new Error("Minimum top-up is 100 Coins");
      }

      // Fetch rate from cooperative_settings
      const { data: rateSetting } = await supabaseClient
        .from("cooperative_settings")
        .select("value")
        .eq("key", "coins_eur_rate")
        .single();
      const rate = parseFloat((rateSetting as any)?.value ?? "0.04");
      const eurAmountCents = Math.ceil(coinsAmount * rate * 100); // in cents

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        customer_email: customerId ? undefined : user.email,
        line_items: [{
          price_data: {
            currency: "eur",
            product_data: {
              name: `🟩 ${coinsAmount.toLocaleString()} Coins`,
              description: `Adds ${coinsAmount} Coins to your wallet. 1 Coin ≈ €${rate}`,
            },
            unit_amount: eurAmountCents,
          },
          quantity: 1,
        }],
        mode: "payment",
        success_url: `${origin}/work?tab=wallet&coins_success=true&coins_amount=${coinsAmount}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/work?tab=wallet`,
        metadata: {
          type: "coins_topup",
          user_id: user.id,
          coins_amount: String(coinsAmount),
        },
      });

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } else {
      throw new Error("Invalid mode.");
    }
  } catch (error) {
    console.error("Error in create-checkout:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
