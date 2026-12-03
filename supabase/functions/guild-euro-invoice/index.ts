// @ts-nocheck — comme guild-euro-checkout : le SDK Stripe chargé depuis esm.sh n'est pas typé dans la vérification de prévisualisation.
// Adhésion payée sur facture et par virement. Corps : { action, … }
//   create    : mêmes champs que guild-euro-checkout + billing { name, line1, postal_code, city, country, company_number, reference }
//   mark_paid : { order_id } — admin de la guilde, quand le virement est arrivé
//   cancel    : { order_id } — la personne qui a demandé la facture, ou un admin
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { OrderError } from "../_shared/guild-euro-order.ts";
import { cancelInvoice, createInvoice, markInvoicePaid } from "../_shared/guild-euro-invoice.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const stripeFor = (ref: string) => {
  const secret = Deno.env.get(`STRIPE_SECRET_KEY_${ref}`);
  if (!secret) throw new OrderError("Payments are not configured for this guild yet.", 503);
  return new Stripe(secret, { apiVersion: "2025-08-27.basil" });
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  try {
    const { data: auth } = await anon.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    const user = auth?.user;
    if (!user?.email) return json({ error: "Not authenticated" }, 401);
    const body = await req.json().catch(() => ({}));

    if (body?.action === "create") {
      const { order, ...invoice } = await createInvoice(admin, stripeFor, { id: user.id, email: user.email }, body);
      const { data: admins } = await admin.from("guild_members").select("user_id").eq("guild_id", order.guild.id).eq("role", "ADMIN");
      const ids = new Set([...(admins ?? []).map((a) => a.user_id), order.guild.created_by_user_id].filter(Boolean));
      ids.delete(user.id);
      if (ids.size) {
        await admin.from("notifications").insert([...ids].map((uid) => ({
          user_id: uid,
          type: "GUILD_MEMBERSHIP_INVOICE",
          title: "Facture d'adhésion à suivre",
          body: `Une facture (${order.plan.label}) a été émise pour ${order.guild.name}. Indiquez quand le virement arrive.`,
          related_entity_type: "guild",
          related_entity_id: order.guild.id,
          deep_link_url: `/guilds/${order.guild.id}/settings?tab=membership-contributions`,
        })));
      }
      return json({ ok: true, ...invoice });
    }

    if (body?.action !== "mark_paid" && body?.action !== "cancel") return json({ error: "Unknown action" }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(String(body?.order_id ?? ""))) return json({ error: "Invalid order_id" }, 400);
    const { data: order } = await admin.from("guild_invoice_orders").select("*").eq("id", body.order_id).maybeSingle();
    const isAdmin = order
      ? (await admin.rpc("is_guild_admin", { _guild_id: order.guild_id, _user_id: user.id })).data === true
      : false;
    // Même réponse pour une facture absente ou celle d'une autre guilde.
    if (!order || (!isAdmin && order.user_id !== user.id)) return json({ error: "Invoice not found" }, 404);
    if (body.action === "mark_paid" && !isAdmin) return json({ error: "Only guild admins can confirm a transfer" }, 403);

    const { data: guild } = await admin.from("guilds").select("stripe_account_ref").eq("id", order.guild_id).single();
    const stripe = stripeFor(guild.stripe_account_ref);
    if (body.action === "cancel") {
      await cancelInvoice(admin, stripe, order);
      return json({ ok: true });
    }
    const result = await markInvoicePaid(admin, stripe, guild.stripe_account_ref, order, user.id);
    await admin.from("notifications").insert({
      user_id: order.user_id,
      type: "GUILD_MEMBERSHIP_INVOICE_PAID",
      title: "Virement reçu : adhésion active",
      body: `Votre paiement${order.invoice_number ? ` (facture ${order.invoice_number})` : ""} est arrivé. Merci !`,
      related_entity_type: "guild",
      related_entity_id: order.guild_id,
      deep_link_url: `/guilds/${order.guild_id}`,
    });
    return json({ ok: true, current_period_end: result.current_period_end });
  } catch (error) {
    if (error instanceof OrderError) return json({ error: error.message, code: error.code }, error.status);
    console.log(`[GUILD-EURO-INVOICE] ERROR - ${error instanceof Error ? error.message : JSON.stringify(error)}`);
    return json({ error: "The invoice could not be processed. Please try again." }, 500);
  }
});
