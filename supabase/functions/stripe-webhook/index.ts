// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import {
  invoiceSubscriptionId, shouldDropMemberDiscount, subscriptionPeriodEnd, subscriptionSeats,
} from "../_shared/subscription-plans.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
    apiVersion: "2025-08-27.basil",
  });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    const body = await req.text();
    const sig = req.headers.get("stripe-signature");
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");

    if (!webhookSecret) {
      console.error("STRIPE_WEBHOOK_SECRET not configured");
      return new Response(JSON.stringify({ error: "Webhook secret not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!sig) {
      return new Response(JSON.stringify({ error: "No signature" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
    } catch (err) {
      console.error("Webhook signature verification failed:", err.message);
      return new Response(JSON.stringify({ error: "Invalid signature" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`[WEBHOOK] Event: ${event.type}`);

     if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const metadata = session.metadata || {};

      if (metadata.type === "credit_bundle" || metadata.type === "xp_bundle") {
        // Credit bundle purchase (also handles legacy xp_bundle type)
        const userId = metadata.user_id;
        const bundleCode = metadata.bundle_code;
        const creditsAmount = parseInt(metadata.credits_amount || metadata.xp_amount || "0", 10);

        console.log(`[WEBHOOK] Credit bundle purchase: user=${userId}, bundle=${bundleCode}, credits=${creditsAmount}`);

        if (creditsAmount > 0) {
          // Get current credits balance
          const { data: profile } = await supabase
            .from("profiles")
            .select("credits_balance")
            .eq("user_id", userId)
            .single();

          if (profile) {
            const currentBalance = (profile as any).credits_balance ?? 0;

            // Update credits balance
            await supabase
              .from("profiles")
              .update({ credits_balance: currentBalance + creditsAmount })
              .eq("user_id", userId);
          }

          // Log credit transaction
          await supabase.from("credit_transactions").insert({
            user_id: userId,
            type: "PURCHASE",
            amount: creditsAmount,
            source: `Bought credit bundle: ${bundleCode}`,
          });

          // Also log to xp_transactions for backward compatibility
          await supabase.from("xp_transactions").insert({
            user_id: userId,
            type: "PURCHASE",
            amount_xp: creditsAmount,
            description: `Bought credit bundle: ${bundleCode}`,
          });

          console.log(`[WEBHOOK] Credits granted: ${creditsAmount} credits to user ${userId}`);
        }
      } else if (metadata.type === "plan_subscription") {
        // Plan payé : le plan, l'intervalle, les sièges et le payeur viennent des métadonnées écrites par create-checkout
        // (le serveur, signées par Stripe). Une session relivrée est sans effet (migration 20270119240000).
        const userId = metadata.user_id;
        const subscriptionId = session.subscription as string;
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const validUntil = subscriptionPeriodEnd(subscription);
        const interval = metadata.interval === "year" ? "year" : "month";
        let planCode = metadata.plan_code || null;
        if (!planCode) {
          // Session ouverte avant ce changement : le plan se retrouve par son identifiant de prix.
          const priceId = subscription.items.data[0]?.price?.id;
          const { data: plan } = await supabase.from("subscription_plans").select("code").eq("stripe_price_id", priceId).maybeSingle();
          planCode = plan?.code ?? null;
        }

        console.log(`[WEBHOOK] Plan subscription: user=${userId}, plan=${planCode}, sub=${subscriptionId}`);

        if (!planCode) {
          console.error(`[WEBHOOK] Plan introuvable pour ${subscriptionId}`);
        } else if (metadata.payer_type === "company" || metadata.payer_type === "guild") {
          const { data, error } = await supabase.rpc("record_entity_subscription", {
            p_entity_type: metadata.payer_type,
            p_entity_id: metadata.payer_id,
            p_plan_code: planCode,
            p_interval: interval,
            p_seats: subscriptionSeats(subscription) ?? parseInt(metadata.seats || "0", 10),
            p_stripe_subscription_id: subscriptionId,
            p_stripe_customer_id: typeof session.customer === "string" ? session.customer : session.customer?.id ?? null,
            p_valid_until: validUntil,
            p_member_discount: metadata.member_discount === "true",
            p_buyer: userId || null,
          });
          if (error) throw new Error(`record_entity_subscription: ${error.message}`);
          console.log(`[WEBHOOK] Structure ${data?.status} for ${metadata.payer_type} ${metadata.payer_id}`);
        } else {
          const { data, error } = await supabase.rpc("record_plan_subscription", {
            p_user: userId,
            p_plan_code: planCode,
            p_interval: interval,
            p_stripe_subscription_id: subscriptionId,
            p_valid_until: validUntil,
            p_member_discount: metadata.member_discount === "true",
          });
          if (error) throw new Error(`record_plan_subscription: ${error.message}`);
          console.log(`[WEBHOOK] Plan ${planCode} ${data?.status} for user ${userId}`);
        }
      } else if (metadata.type === "event_ticket") {
        // Event ticket purchase
        const eventId = metadata.event_id;
        const userId = metadata.user_id;
        const paymentIntentId = session.payment_intent as string;

        console.log(`[WEBHOOK] Event ticket: event=${eventId}, user=${userId}`);

        const { data: reg } = await supabase
          .from("guild_event_attendees")
          .select("id, status")
          .eq("event_id", eventId)
          .eq("user_id", userId)
          .order("registered_at", { ascending: false })
          .limit(1)
          .single();

        if (reg) {
          const { data: event } = await supabase
            .from("guild_events")
            .select("acceptance_mode, max_attendees")
            .eq("id", eventId)
            .single();

          const autoAccept = event?.acceptance_mode === "AUTO";

          await supabase
            .from("guild_event_attendees")
            .update({
              payment_status: "PAID",
              stripe_payment_intent_id: paymentIntentId,
              status: autoAccept ? "ACCEPTED" : "PENDING",
              accepted_at: autoAccept ? new Date().toISOString() : null,
            })
            .eq("id", reg.id);

          console.log(`[WEBHOOK] Event ticket paid for event ${eventId}, user ${userId}, auto=${autoAccept}`);
        }
      } else if (metadata.type === "booking_payment") {
        // Booking / service payment
        const bookingId = metadata.booking_id;
        const userId = metadata.user_id;
        const paymentIntentId = session.payment_intent as string;

        console.log(`[WEBHOOK] Booking payment: booking=${bookingId}, user=${userId}`);

        await supabase
          .from("bookings")
          .update({
            payment_status: "PAID",
            stripe_payment_intent_id: paymentIntentId,
            status: "CONFIRMED",
          })
          .eq("id", bookingId);

        console.log(`[WEBHOOK] Booking ${bookingId} marked as PAID and CONFIRMED`);
      } else if (metadata.type === "course_purchase") {
        // Course purchase
        const courseId = metadata.course_id;
        const userId = metadata.user_id;
        const paymentIntentId = session.payment_intent as string;

        console.log(`[WEBHOOK] Course purchase: course=${courseId}, user=${userId}`);

        // Update purchase record
        await supabase
          .from("course_purchases")
          .update({
            status: "PAID",
            stripe_payment_intent_id: paymentIntentId,
          })
          .eq("course_id", courseId)
          .eq("user_id", userId)
          .eq("status", "PENDING");

        // Auto-enroll the user
        const { data: existingEnrollment } = await supabase
          .from("course_enrollments")
          .select("id")
          .eq("course_id", courseId)
          .eq("user_id", userId)
          .maybeSingle();

        if (!existingEnrollment) {
          await supabase.from("course_enrollments").insert({
            course_id: courseId,
            user_id: userId,
          });
        }

        console.log(`[WEBHOOK] Course ${courseId} purchased and enrolled for user ${userId}`);
      } else if (metadata.type === "coins_topup") {
        // Coins top-up via Stripe Checkout
        const userId = metadata.user_id;
        const coinsAmount = parseInt(metadata.coins_amount || "0", 10);
        const eurAmount = (session.amount_total ?? 0) / 100;

        console.log(`[WEBHOOK] Coins top-up: user=${userId}, coins=${coinsAmount}, eur=${eurAmount}`);

        if (session.payment_status !== "paid") {
          console.log(`[WEBHOOK] Coins top-up not paid yet (${session.payment_status}), session=${session.id}`);
        } else if (userId && coinsAmount > 0) {
          // Une session ne crédite qu'une fois, même si Stripe relivre l'événement (credit_coins_topup,
          // migration 20270119140000) : solde et grand livre dans la même transaction.
          const { data: credited, error: creditError } = await supabase.rpc("credit_coins_topup", {
            p_user_id: userId,
            p_coins: coinsAmount,
            p_eur: eurAmount,
            p_checkout_session_id: session.id,
          });
          if (creditError) throw new Error(`credit_coins_topup: ${creditError.message}`);

          console.log(credited?.credited
            ? `[WEBHOOK] Coins minted: ${coinsAmount} for user ${userId}`
            : `[WEBHOOK] Coins top-up already credited for session ${session.id}`);
        }
      } else if (metadata.type === "share_purchase") {
        // Share purchase — record shareholding after payment
        const userId = metadata.user_id;
        const shareClass = metadata.share_class;
        const quantity = parseInt(metadata.quantity || "0", 10);
        const pricePerShare = parseFloat(metadata.price_per_share || "0");
        const paymentIntentId = session.payment_intent as string;

        console.log(`[WEBHOOK] Share purchase: user=${userId}, class=${shareClass}, qty=${quantity}`);

        // Idempotency: check if this payment was already processed
        const { data: existingShare } = await supabase
          .from("shareholdings")
          .select("id")
          .eq("stripe_payment_intent_id", paymentIntentId)
          .maybeSingle();

        if (!existingShare && quantity > 0) {
          await supabase.from("shareholdings").insert({
            user_id: userId,
            share_class: shareClass,
            number_of_shares: quantity,
            purchase_price_per_share: pricePerShare,
            total_paid: quantity * pricePerShare,
            stripe_payment_intent_id: paymentIntentId,
          });

          console.log(`[WEBHOOK] Shareholding recorded: ${quantity}x Class ${shareClass} for user ${userId}`);
        } else if (existingShare) {
          console.log(`[WEBHOOK] Share purchase already processed for payment ${paymentIntentId}, skipping`);
        }
      }
    } else if (event.type === "customer.subscription.deleted") {
      // Fin d'abonnement : la personne, ou chaque siège d'une structure, revient à la base gratuite.
      const subscription = event.data.object as Stripe.Subscription;
      const { data, error } = await supabase.rpc("end_plan_subscription", { p_stripe_subscription_id: subscription.id });
      if (error) throw new Error(`end_plan_subscription: ${error.message}`);
      console.log(`[WEBHOOK] Subscription ${subscription.id} ended: ${JSON.stringify(data)}`);
    } else if (event.type === "customer.subscription.updated") {
      // Renouvellement ou changement de sièges (portail) : nouvelle échéance, sièges suivis.
      const subscription = event.data.object as Stripe.Subscription;
      if (subscription.status === "active" || subscription.status === "trialing") {
        const { error } = await supabase.rpc("sync_plan_subscription", {
          p_stripe_subscription_id: subscription.id,
          p_valid_until: subscriptionPeriodEnd(subscription),
          p_seats: subscriptionSeats(subscription),
        });
        if (error) throw new Error(`sync_plan_subscription: ${error.message}`);
      }
    } else if (event.type === "invoice.upcoming" || event.type === "invoice.created") {
      // Remise sociétaire au renouvellement : retirée si le payeur n'est plus sociétaire (décision PA 2026-12-15).
      // invoice.upcoming arrive avant l'échéance (réglage Stripe « Upcoming renewal events ») ; invoice.created sur
      // une facture de renouvellement encore en brouillon rattrape le cas où il n'est pas envoyé.
      const invoice = event.data.object as Stripe.Invoice;
      const isRenewalDraft = event.type === "invoice.created"
        && invoice.billing_reason === "subscription_cycle" && invoice.status === "draft";
      const subscriptionId = invoiceSubscriptionId(invoice);
      if (subscriptionId && (event.type === "invoice.upcoming" || isRenewalDraft)) {
        const { data: status, error } = await supabase.rpc("plan_subscription_member_status", {
          p_stripe_subscription_id: subscriptionId,
        });
        if (error) throw new Error(`plan_subscription_member_status: ${error.message}`);
        if (shouldDropMemberDiscount(status)) {
          await stripe.subscriptions.update(subscriptionId, { discounts: "" });
          if (isRenewalDraft && invoice.id) {
            try {
              await stripe.invoices.update(invoice.id, { discounts: "" });
            } catch (invoiceError) {
              console.error(`[WEBHOOK] Remise non retirée de la facture ${invoice.id}: ${invoiceError.message}`);
            }
          }
          const { error: flagError } = await supabase.rpc("set_plan_subscription_discount", {
            p_stripe_subscription_id: subscriptionId, p_member_discount: false,
          });
          if (flagError) throw new Error(`set_plan_subscription_discount: ${flagError.message}`);
          console.log(`[WEBHOOK] Remise sociétaire retirée de ${subscriptionId}`);
        }
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[WEBHOOK] Error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
