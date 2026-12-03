// @ts-nocheck — même convention que guild-euro-checkout.
// Adhésion par siège payée par virement. Corps : { action, … }
//   request : mêmes champs que guild-euro-checkout + billing { name, line1, postal_code, city, country, company_number, reference }
//   confirm : { order_id } — admin de la guilde, quand le virement est arrivé
//   invoice : { order_id, invoice_number } — admin de la guilde, numéro de la facture émise par sa comptabilité
//   cancel  : { order_id } — la personne qui a fait la demande, ou un admin
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { OrderError } from "../_shared/guild-euro-order.ts";
import { cancelTransfer, confirmTransfer, requestTransfer } from "../_shared/membership-transfer.ts";
import { BASE_URL, esc, renderBrandEmail, sendBrandEmail } from "../_shared/brand-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const money = (cents: number, currency: string) =>
  (cents / 100).toLocaleString("fr-BE", { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 2 });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
  const notify = async (ids: string[], guildId: string, type: string, title: string, body: string, link: string) => {
    if (ids.length) {
      await admin.from("notifications").insert(ids.map((uid) => ({
        user_id: uid, type, title, body, related_entity_type: "guild", related_entity_id: guildId, deep_link_url: link,
      })));
    }
  };

  try {
    const { data: auth } = await anon.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    const user = auth?.user;
    if (!user?.email) return json({ error: "Not authenticated" }, 401);
    const body = await req.json().catch(() => ({}));

    if (body?.action === "request") {
      const r = await requestTransfer(admin, { id: user.id, email: user.email }, body);
      const { guild, plan } = r.order;
      const amount = money(r.amount_cents, plan.currency);
      const { data: admins } = await admin.from("guild_members").select("user_id").eq("guild_id", guild.id).eq("role", "ADMIN");
      const ids = new Set([...(admins ?? []).map((a) => a.user_id), guild.created_by_user_id].filter(Boolean));
      ids.delete(user.id);
      await notify([...ids], guild.id, "GUILD_MEMBERSHIP_TRANSFER", "Facture d'adhésion à émettre",
        `${r.billing.name} paiera ${amount} par virement (${r.reference}). Émettez la facture, puis confirmez le virement à son arrivée.`,
        `/guilds/${guild.id}/settings?tab=membership-contributions`);
      // Un confort : la demande reste visible sur la page de la guilde si l'e-mail ne part pas.
      await sendBrandEmail(user.email, `Votre adhésion à ${guild.name} : paiement par virement`, renderBrandEmail({
        lang: "fr",
        heading: "Votre demande est enregistrée",
        paragraphs: [
          `<strong>${esc(guild.name)}</strong> vous enverra une facture. L'adhésion commence quand le virement est reçu, pour une période complète.`,
          ...(r.instructions ? [esc(r.instructions).replace(/\n/g, "<br>")] : []),
        ],
        details: [
          ["Formule", plan.label], ["Montant", amount],
          ...(r.bank.beneficiary ? [["Bénéficiaire", r.bank.beneficiary]] : []),
          ...(r.bank.iban ? [["IBAN", r.bank.iban.replace(/(.{4})/g, "$1 ").trim()]] : []),
          ...(r.bank.bic ? [["BIC", r.bank.bic]] : []),
          ["Communication", `${r.reference}, ou celle de la facture`],
        ],
        cta: { label: "Voir ma demande", url: `${BASE_URL}/guilds/${guild.id}?cotisation=gerer` },
        footer: `Vous recevez cet e-mail parce que vous avez demandé à payer votre adhésion à ${esc(guild.name)} par virement.`,
      })).catch(() => false);
      // De quoi faire le virement tout de suite, sans attendre l'e-mail ni la facture.
      return json({
        ok: true, order_id: r.id, reference: r.reference, amount_cents: r.amount_cents, currency: plan.currency,
        payer: r.billing.name, instructions: r.instructions, ...r.bank,
      });
    }

    if (!["confirm", "invoice", "cancel"].includes(body?.action)) return json({ error: "Unknown action" }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(String(body?.order_id ?? ""))) return json({ error: "Invalid order_id" }, 400);
    const { data: order } = await admin.from("guild_seat_orders").select("*").eq("id", body.order_id).eq("payment_method", "transfer").maybeSingle();
    const isAdmin = order
      ? (await admin.rpc("is_guild_admin", { _guild_id: order.guild_id, _user_id: user.id })).data === true
      : false;
    // Même réponse pour une demande absente ou celle de quelqu'un d'autre.
    if (!order || (!isAdmin && order.ordered_by !== user.id)) return json({ error: "Order not found" }, 404);
    if (body.action === "cancel") {
      await cancelTransfer(admin, order);
      return json({ ok: true });
    }
    if (!isAdmin) return json({ error: "Only guild admins can do this" }, 403);
    if (body.action === "invoice") {
      const number = String(body?.invoice_number ?? "").trim().slice(0, 60) || null;
      const { error } = await admin.from("guild_seat_orders").update({ invoice_number: number }).eq("id", order.id);
      if (error) throw error;
      return json({ ok: true });
    }

    const { data: guild } = await admin.from("guilds").select("id, name, stripe_account_ref").eq("id", order.guild_id).single();
    const result = await confirmTransfer(admin, guild, order, user.id);
    if (order.ordered_by) {
      await notify([order.ordered_by], guild.id, "GUILD_MEMBERSHIP_TRANSFER_RECEIVED", "Virement reçu : adhésion active",
        `Votre virement pour ${guild.name} est arrivé. Merci !`, `/guilds/${guild.id}`);
    }
    return json({ ok: true, current_period_end: result.current_period_end });
  } catch (error) {
    if (error instanceof OrderError) return json({ error: error.message, code: error.code }, error.status);
    console.log(`[GUILD-MEMBERSHIP-TRANSFER] ERROR - ${error instanceof Error ? error.message : JSON.stringify(error)}`);
    return json({ error: "The request could not be processed. Please try again." }, 500);
  }
});
