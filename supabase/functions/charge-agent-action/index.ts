// Facturation à l'action des agents : neutralisée le 2026-12-15 (décision de PA).
//
// Aucun écran ni agent ne l'appelait, et elle ne pouvait rien débiter (elle appelait spend_credits et
// grant_credits_admin, qui n'existent pas dans la base). Elle laissait surtout l'appelant désigner qui touchait les
// revenus (un identifiant passé dans la requête). Elle répond 410 jusqu'à ce qu'un vrai agent en ait besoin ; elle sera alors
// reconstruite dans la base, comme pay_agent (20270119280000) : la base lit l'appelant, fixe le prix et trouve le
// propriétaire réel des données. Barème (monetized_action_types), forfaits (agent_plans) et profils de facturation
// restent en base, lus par les écrans de facturation.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  return new Response(JSON.stringify({ error: "Per-action agent billing is not available." }), {
    status: 410,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
