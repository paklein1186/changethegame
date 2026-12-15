import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Échéances passées : un abonnement personnel ou Structure dont la période est finie revient à la base gratuite,
// sièges compris. Tout se passe dans la base (expire_lapsed_plan_subscriptions, migration 20270119240000) ; un
// paiement réglé plus tard rend le plan (sync_plan_subscription, appelé par stripe-webhook).
serve(async () => {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data, error } = await supabase.rpc("expire_lapsed_plan_subscriptions");
    if (error) throw error;

    console.log(`Subscription enforcement: ${JSON.stringify(data)}`);
    return new Response(JSON.stringify({ success: true, processed: data?.users ?? 0, entities: data?.entities ?? 0 }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err);
    console.error("Subscription enforcement failed:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
