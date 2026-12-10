// @ts-nocheck
// Charge et purge le jeu de démonstration FEVE. Réservé aux administrateurs.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { z } from "npm:zod@3.23.8";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SEED = "feve-2026-12";
const TAGS = ["demo-feve"];
// Contraintes uniques (hors id) des tables de liaison que la démo remplit.
const NATURAL_KEYS: Record<string, string[]> = {
  user_territories: ["user_id", "territory_id"],
  guild_territories: ["guild_id", "territory_id"],
  quest_territories: ["quest_id", "territory_id"],
  company_territories: ["company_id", "territory_id"],
  service_territories: ["service_id", "territory_id"],
  course_territories: ["course_id", "territory_id"],
  quest_participants: ["quest_id", "user_id"],
  quest_hosts: ["quest_id", "entity_type", "entity_id"],
  course_enrollments: ["course_id", "user_id"],
  opportunity_needs: ["source", "source_id"],
  opportunity_matches: ["need_id", "capability_id"],
};
const BodySchema = z.object({ action: z.enum(["seed", "purge", "reset"]) });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

const slug = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
const idCache = new Map<string, string>();
async function did(key: string): Promise<string> {
  if (idCache.has(key)) return idCache.get(key)!;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${SEED}:${key}`))).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const value = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  idCache.set(key, value);
  return value;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Authentification requise" }, 401);
    const { data: userData, error: authError } = await anon.auth.getUser(token);
    if (authError || !userData.user) return json({ error: "Authentification requise" }, 401);
    const [{ data: isAdmin }, { data: isSuperAdmin }] = await Promise.all([
      admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" }),
      admin.rpc("has_role", { _user_id: userData.user.id, _role: "superadmin" }),
    ]);
    if (isAdmin !== true && isSuperAdmin !== true) return json({ error: "Réservé aux administrateurs" }, 403);
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const password = Deno.env.get("DEMO_FEVE_PASSWORD");
    if (!password && parsed.data.action !== "purge") return json({ error: "DEMO_FEVE_PASSWORD absent" }, 500);

    async function row(table: string, key: string, values: Record<string, unknown>, conflict = "id") {
      const rowId = await did(key);
      const payload = conflict === "user_id" ? { user_id: rowId, ...values } : { id: rowId, ...values };
      if (table === "feed_posts") {
        const { error } = await admin.rpc("demo_feve_upsert_post", {
          p_id: rowId, p_author_user_id: values.author_user_id, p_context_type: values.context_type,
          p_context_id: values.context_id, p_content: values.content, p_visibility: values.visibility,
          p_posted_as_label: values.posted_as_label,
        });
        if (error) throw new Error(`${table}/${key}: ${error.message}`);
      } else if (table === "company_members" || table === "guild_members") {
        // Même règle que les liaisons : un membre déjà présent sous un autre id est réutilisé.
        const ownerColumn = table === "company_members" ? "company_id" : "guild_id";
        const { data: member, error: memberError } = await admin.from(table).select("id")
          .eq(ownerColumn, values[ownerColumn] as string).eq("user_id", values.user_id as string).maybeSingle();
        if (memberError) throw new Error(`${table}/${key}: ${memberError.message}`);
        if (member && member.id !== rowId) {
          const { error: roleError } = await admin.from(table).update({ role: values.role }).eq("id", member.id);
          if (roleError) throw new Error(`${table}/${key}: ${roleError.message}`);
          const { error: regError } = await admin.from("demo_seed_registry").upsert({
            table_name: table, row_id: member.id, seed_key: SEED,
          }, { onConflict: "seed_key,table_name,row_id" });
          if (regError) throw new Error(`registre/${key}: ${regError.message}`);
          return member.id as string;
        }
        const { error } = await admin.rpc("demo_feve_upsert_membership", {
          p_table: table, p_id: rowId,
          p_owner_id: table === "company_members" ? values.company_id : values.guild_id,
          p_user_id: values.user_id, p_role: values.role,
        });
        if (error) throw new Error(`${table}/${key}: ${error.message}`);
      } else if (table === "services" || table === "guild_events") {
        const { error } = await admin.rpc("demo_feve_upsert_owned_row", {
          p_table: table, p_values: payload,
          p_actor_user_id: table === "services" ? values.provider_user_id : values.created_by_user_id,
        });
        if (error) throw new Error(`${table}/${key}: ${error.message}`);
      } else {
        // Une ligne de liaison peut déjà exister sous un autre id (retouche manuelle, ancien chargement) :
        // on la réutilise et la met à jour au lieu d'en créer une seconde que la contrainte unique refuserait.
        const naturalKey = conflict === "id" ? NATURAL_KEYS[table] : undefined;
        if (naturalKey && naturalKey.every((c) => values[c] != null)) {
          let q = admin.from(table).select("id");
          for (const c of naturalKey) q = q.eq(c, values[c] as string);
          const { data: found, error: findError } = await q.limit(1).maybeSingle();
          if (findError) throw new Error(`${table}/${key}: ${findError.message}`);
          if (found && found.id !== rowId) {
            const { error: updError } = await admin.from(table).update(values).eq("id", found.id);
            if (updError) throw new Error(`${table}/${key}: ${updError.message}`);
            const { error: regError } = await admin.from("demo_seed_registry").upsert({
              table_name: table, row_id: found.id, seed_key: SEED,
            }, { onConflict: "seed_key,table_name,row_id" });
            if (regError) throw new Error(`registre/${key}: ${regError.message}`);
            return found.id as string;
          }
        }
        const { error } = await admin.from(table).upsert(payload, { onConflict: conflict });
        if (error) throw new Error(`${table}/${key}: ${error.message}`);
      }
      const { error: registryError } = await admin.from("demo_seed_registry").upsert({
        table_name: table, row_id: rowId, seed_key: SEED,
      }, { onConflict: "seed_key,table_name,row_id" });
      if (registryError) throw new Error(`registre/${key}: ${registryError.message}`);
      return rowId;
    }

    // Les territoires de la démo portent tous « (démo) » : le chargeur les retrouve par leur nom, et sans
    // cette mention il prendrait la vraie région du même nom (Wallonie, Bourgogne-Franche-Comté…) et y
    // rattacherait des lieux fictifs.
    const demoTerritoryName = (name: string) => (name.endsWith("(démo)") ? name : `${name} (démo)`);

    async function ensureTerritory(name: string, lat: number, lng: number, summary: string, parentId: string | null = null) {
      const label = demoTerritoryName(name);
      const { data: existing, error } = await admin.from("territories").select("id,parent_id")
        .eq("name", label).eq("is_deleted", false).limit(1).maybeSingle();
      if (error) throw new Error(`territoire/${label}: ${error.message}`);
      if (existing) return existing.id as string;
      return row("territories", `territory:${slug(name)}`, {
        name: label, level: "LOCALITY", parent_id: parentId, slug: `${slug(name)}-demo-feve`, summary,
        latitude: lat, longitude: lng, public_visibility: "private", web_tags: TAGS,
        precision_level: "PERIMETER_MATCH", granularity: "CUSTOM_PERIMETER",
      });
    }

    async function ensureAuth(key: string, name: string) {
      const userId = await did(`auth:${key}`);
      const email = `demo+${slug(key)}@changethegame.xyz`;
      const { data: existing } = await admin.auth.admin.getUserById(userId);
      if (existing?.user) {
        const { error } = await admin.auth.admin.updateUserById(userId, {
          email, password, email_confirm: true, user_metadata: { name, demo_feve: true },
        });
        if (error) throw new Error(`auth/${key}: ${error.message}`);
      } else {
        const { error } = await admin.auth.admin.createUser({
          id: userId, email, password, email_confirm: true, user_metadata: { name, demo_feve: true },
        });
        if (error) throw new Error(`auth/${key}: ${error.message}`);
      }
      return { userId, email };
    }

    // Un profil de démo déjà chargé n'est pas réécrit : les retouches faites à la main pour la démonstration
    // (présentation, photo…) survivent à un rechargement. `refresh` force la mise à jour d'un profil précis.
    async function profile(key: string, name: string, values: Record<string, unknown> = {}, refresh = false) {
      const { userId, email } = await ensureAuth(key, name);
      if (!refresh) {
        const { data: existing, error: readError } = await admin.from("profiles").select("user_id").eq("user_id", userId).maybeSingle();
        if (readError) throw new Error(`profiles/${key}: ${readError.message}`);
        if (existing) {
          const { error: registryError } = await admin.from("demo_seed_registry").upsert({
            table_name: "profiles", row_id: userId, seed_key: SEED,
          }, { onConflict: "seed_key,table_name,row_id" });
          if (registryError) throw new Error(`registre/auth:${key}: ${registryError.message}`);
          return { userId, email };
        }
      }
      await row("profiles", `auth:${key}`, {
        name, email, has_completed_onboarding: true, preferred_language: "fr",
        persona_type: "IMPACT", public_visibility: "private", web_tags: TAGS,
        milestone_popups_enabled: false, onboarding_skipped: true, ...values,
      }, "user_id");
      return { userId, email };
    }

    async function purge() {
      const { data: entries, error } = await admin.from("demo_seed_registry").select("table_name,row_id").eq("seed_key", SEED);
      if (error) throw error;
      const rows = entries ?? [];
      const idsFor = (table: string) => rows.filter((r) => r.table_name === table).map((r) => r.row_id);
      const matchIds = idsFor("opportunity_matches");
      const serviceIds = idsFor("services");
      const userIds = idsFor("profiles");
      for (const table of ["opportunity_requests", "opportunity_feedback", "opportunity_outcomes"]) {
        if (matchIds.length) {
          const { error: cleanupError } = await admin.from(table).delete().in("match_id", matchIds);
          if (cleanupError) throw new Error(`nettoyage/${table}: ${cleanupError.message}`);
        }
      }
      if (serviceIds.length) {
        const { error: bookingError } = await admin.from("bookings").delete().in("service_id", serviceIds);
        if (bookingError) throw new Error(`nettoyage/bookings: ${bookingError.message}`);
      }
      const order = ["course_enrollments", "lessons", "course_territories", "courses", "opportunity_matches", "opportunity_needs", "capabilities", "natural_system_indicators", "natural_system_links",
        "feed_posts", "guild_events", "service_territories", "quest_territories", "company_territories", "guild_territories", "user_territories",
        "quest_hosts", "services", "quest_needs", "quest_participants", "company_members", "guild_members", "quests", "services", "natural_systems",
        "companies", "guilds", "territories", "profiles"];
      for (const table of [...new Set(order)]) {
        for (const rowId of idsFor(table)) {
          const keyColumn = table === "profiles" ? "user_id" : "id";
          const { error: deleteError } = await admin.from(table).delete().eq(keyColumn, rowId);
          if (deleteError) throw new Error(`purge/${table}/${rowId}: ${deleteError.message}`);
        }
      }
      for (const userId of userIds) {
        const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
        if (deleteError && !deleteError.message.toLowerCase().includes("not found")) throw new Error(`purge/auth/${userId}: ${deleteError.message}`);
      }
      const { error: registryError } = await admin.from("demo_seed_registry").delete().eq("seed_key", SEED);
      if (registryError) throw registryError;
      return { purged: rows.length, registry_remaining: 0 };
    }

    // Ce qui a quitté la démo est retiré au chargement, sans tout purger (ex. Terres Partagées, remplacée par FEVE).
    const RETIRED: [string, string][] = [
      ["opportunity_matches", "match:maurice-terres-partagees"],
      ["feed_posts", "post:entity-terres-partagees"],
      ["capabilities", "capability:terres-partagees"],
      ["service_territories", "service-territory:terres-partagees"],
      ["services", "service:terres-partagees"],
      ["company_territories", "company-territory:terres-partagees"],
      ["company_members", "company-member:terres-partagees"],
      ["companies", "company:terres-partagees"],
      ["profiles", "auth:terres-partagees"],
    ];
    async function retire() {
      let removed = 0;
      for (const [table, key] of RETIRED) {
        const rowId = await did(key);
        if (table === "opportunity_matches") {
          for (const t of ["opportunity_requests", "opportunity_feedback", "opportunity_outcomes"]) {
            const { error } = await admin.from(t).delete().eq("match_id", rowId);
            if (error) throw new Error(`retrait/${t}: ${error.message}`);
          }
        }
        if (table === "services") {
          const { error } = await admin.from("bookings").delete().eq("service_id", rowId);
          if (error) throw new Error(`retrait/bookings: ${error.message}`);
        }
        const keyColumn = table === "profiles" ? "user_id" : "id";
        const { data: deleted, error } = await admin.from(table).delete().eq(keyColumn, rowId).select(keyColumn);
        if (error) throw new Error(`retrait/${table}/${key}: ${error.message}`);
        removed += deleted?.length ?? 0;
        if (table === "profiles") {
          const { error: authError } = await admin.auth.admin.deleteUser(rowId);
          if (authError && !authError.message.toLowerCase().includes("not found")) throw new Error(`retrait/auth/${key}: ${authError.message}`);
        }
        const { error: registryError } = await admin.from("demo_seed_registry").delete()
          .eq("seed_key", SEED).eq("table_name", table).eq("row_id", rowId);
        if (registryError) throw new Error(`retrait/registre/${key}: ${registryError.message}`);
      }
      return removed;
    }

    async function seed() {
      const retired = await retire();
      const accountEmails: Record<string, string> = {};
      const maurice = await profile("maurice", "Maurice B. — éleveur en installation", {
        location: "Bresse (Ain)",
        headline: "Je lance un atelier de 600 poules pondeuses plein air en Bresse",
        bio: "Ancien technicien agricole, 2 ha en location. Je cherche des débouchés locaux pour mes œufs, un bâtiment mobile d’occasion, un financement solidaire et des coups de main pour les clôtures.",
      });
      accountEmails.maurice = maurice.email;

      const { data: parents } = await admin.from("territories").select("id,name")
        .in("name", ["Ain", "Saône-et-Loire"]).eq("is_deleted", false).limit(2);
      const parentId = parents?.find((t) => t.name === "Ain")?.id ?? parents?.[0]?.id ?? null;
      const territoryDefs = [
        ["Bresse (démo)", 46.45, 5.20, "Bocage d’élevage entre Saône et Revermont, volailles AOP, mares et prairies humides.", parentId],
        ["Saône-et-Loire", 46.65, 4.65, "Territoire des cas anonymisés La Grange.", null],
        ["Hautes-Pyrénées", 43.05, 0.15, "Territoire des cas anonymisés La Grange.", null],
        ["Ariège", 42.95, 1.50, "Territoire des cas anonymisés La Grange.", null],
        ["Vaucluse", 44.00, 5.15, "Territoire des cas anonymisés La Grange.", null],
        ["Côte-d'Or (Dijon)", 47.32, 5.04, "Territoire des cas anonymisés La Grange.", null],
        ["Bourgogne-Franche-Comté", 47.20, 5.00, "Réseau fictif de lieux nourriciers.", null],
        ["Wallonie", 50.50, 4.70, "Réseau fictif de lieux nourriciers.", null],
      ] as const;
      const territories: Record<string, string> = {};
      for (const [name, lat, lng, summary, parent] of territoryDefs) territories[name] = await ensureTerritory(name, lat, lng, summary, parent);
      const bresse = territories["Bresse (démo)"];
      // Maurice peut déjà être rattaché à la Bresse (retouche manuelle, ancien chargement) avec un autre id :
      // on garde ce rattachement au lieu d'en créer un second, que la contrainte (user_id, territory_id) refuserait.
      const { data: mauriceTerritory, error: mauriceTerritoryError } = await admin.from("user_territories")
        .select("id").eq("user_id", maurice.userId).eq("territory_id", bresse).maybeSingle();
      if (mauriceTerritoryError) throw new Error(`user_territories/maurice: ${mauriceTerritoryError.message}`);
      if (mauriceTerritory) {
        const { error: regError } = await admin.from("demo_seed_registry").upsert({
          table_name: "user_territories", row_id: mauriceTerritory.id, seed_key: SEED,
        }, { onConflict: "seed_key,table_name,row_id" });
        if (regError) throw new Error(`registre/user-territory:maurice: ${regError.message}`);
      } else {
        await row("user_territories", "user-territory:maurice", { user_id: maurice.userId, territory_id: bresse, attachment_type: "RESIDENCE", is_primary: true });
      }

      const naturalSystemId = await row("natural_systems", "natural-system:seille", {
        name: "La Seille et ses prairies humides (démo)", type: "river", system_type: "river_watershed",
        kingdom: "multi_species_guild", territory_id: bresse, created_by_user_id: maurice.userId,
        description: "Rivière bocagère et prairies humides au cœur de la Bresse.",
        location_text: "Bresse", health_index: 68, resilience_index: 61, regenerative_potential: 82,
        stress_signals: [{ signal: "sécheresses estivales", severity: "modéré" }], tags: TAGS,
      });
      await row("natural_system_links", "natural-link:seille-bresse", { natural_system_id: naturalSystemId, linked_type: "territory", linked_id: bresse, linked_via: "demo-feve" }, "natural_system_id,linked_type,linked_id");
      await row("natural_system_indicators", "indicator:water", { natural_system_id: naturalSystemId, indicator: "qualité de l’eau", value: 78 });
      await row("natural_system_indicators", "indicator:hedges", { natural_system_id: naturalSystemId, indicator: "linéaire de haies", value: 120 });

      async function quest(key: string, ownerId: string, title: string, description: string, territoryId: string, nature = "PROJECT") {
        const questId = await row("quests", `quest:${key}`, {
          title, description, created_by_user_id: ownerId, owner_type: "USER", owner_id: ownerId,
          quest_nature: nature, status: "OPEN", monetization_type: "FREE", is_draft: false, is_deleted: false,
          universe_visibility: "both", public_visibility: "private", web_tags: TAGS, ocu_enabled: false,
        });
        await row("quest_territories", `quest-territory:${key}`, { quest_id: questId, territory_id: territoryId, relation_type: "primary", is_primary: true, is_hidden: false });
        await row("quest_participants", `quest-participant:${key}`, { quest_id: questId, user_id: ownerId, role: "ADMIN", status: "APPROVED" });
        return questId;
      }
      async function need(key: string, questId: string, ownerId: string, label: string, category: string, description = label) {
        const needId = await row("quest_needs", `need:${key}`, { quest_id: questId, title: label, description, category, status: "open", created_by_user_id: ownerId });
        const opportunityNeedId = await row("opportunity_needs", `opportunity-need:${key}`, {
          source: "quest_need", source_id: needId, quest_id: questId, label, category, kind: "explicit", content_hash: await did(`hash:${key}`),
        });
        return { needId, opportunityNeedId };
      }
      async function capability(key: string, ownerType: string, ownerId: string, label: string, serviceId: string | null = null, description = label) {
        return row("capabilities", `capability:${key}`, {
          owner_type: ownerType, owner_id: ownerId, label, description, category: "SKILLS", status: "confirmed", source: "manual", confidence: 0.95,
          evidence: serviceId ? [{ kind: "service", url: `/services/${serviceId}` }] : [],
        });
      }
      async function match(key: string, opportunityNeedId: string, capabilityId: string, questId: string, score: number, reason: string) {
        return row("opportunity_matches", `match:${key}`, {
          need_id: opportunityNeedId, capability_id: capabilityId, quest_id: questId, score, similarity: score, reason_fr: reason, reason_en: reason,
        });
      }
      async function post(key: string, authorId: string, contextType: string, contextId: string, content: string) {
        return row("feed_posts", `post:${key}`, {
          author_user_id: authorId, context_type: contextType, context_id: contextId, content,
          visibility: "PRIVATE", is_deleted: false, posted_as_label: "Démo FEVE",
        });
      }

      const mauriceQuest = await quest("maurice", maurice.userId, "Installer un atelier de poules pondeuses en Bresse",
        "Installation d’un atelier plein air de 600 poules sur 2 ha, avec vente locale et chantiers participatifs.", bresse);
      const mauriceCaps: Record<string, string> = {};
      for (const [key, label] of [["elevage", "Élevage avicole plein air"], ["mecanique", "Mécanique agricole"], ["vente", "Vente directe sur les marchés"]]) {
        mauriceCaps[key] = await capability(`maurice-${key}`, "profile", maurice.userId, label);
      }
      const mauriceNeeds: Record<string, { needId: string; opportunityNeedId: string }> = {};
      mauriceNeeds.debouches = await need("maurice-debouches", mauriceQuest, maurice.userId, "Débouchés : 300 œufs/semaine à écouler localement", "debouches");
      mauriceNeeds.batiment = await need("maurice-batiment", mauriceQuest, maurice.userId, "Bâtiment mobile pour 300 poules, occasion", "materiel");
      mauriceNeeds.financement = await need("maurice-financement", mauriceQuest, maurice.userId, "Financement : 18 000 €", "financement", "Prêt solidaire ou investissement citoyen");
      mauriceNeeds.clotures = await need("maurice-clotures", mauriceQuest, maurice.userId, "Chantier participatif clôtures, 2 week-ends", "main-d-oeuvre");
      mauriceNeeds.sanitaire = await need("maurice-sanitaire", mauriceQuest, maurice.userId, "Conseil sanitaire / vétérinaire volailles", "expertise");
      await post("maurice-installation", maurice.userId, "USER", maurice.userId, "Je m’installe en Bresse avec 600 poules pondeuses plein air. Les 2 ha sont sécurisés; je prépare maintenant le bâtiment et les clôtures.");
      await post("maurice-debouches", maurice.userId, "USER", maurice.userId, "Je cherche des débouchés pour environ 300 œufs par semaine, en magasin de producteurs, AMAP ou cantine locale.");
      await post("maurice-prairie", maurice.userId, "USER", maurice.userId, "Photo de prairie : les haies et la mare offrent déjà un bon abri. Prochaine étape, un poulailler mobile d’occasion.");

      const entities = [
        { key: "bresse-paniers", name: "Bresse en Paniers", kind: "company", type: "coopérative de producteurs", contact: "Contact — Bresse en Paniers", service: "Collecte et vente d’œufs en magasin de producteurs", description: "Collecte et vente d’œufs dans 2 points de vente de producteurs.", price: 0, cap: "Collecte et vente d’œufs plein air", need: "debouches", score: 0.92, reason: "Bresse en Paniers écoule déjà les œufs de 6 fermes à moins de 15 km et cherche un fournisseur plein air." },
        { key: "amap-seille", name: "AMAP Les Jardins de la Seille", kind: "guild", type: "association", contact: "Contact — AMAP Les Jardins de la Seille", service: "Contrat œufs hebdomadaire, 40 familles", description: "Contrat hebdomadaire d’œufs pour 40 familles, réservable à la saison.", price: 12, cap: "Contrat œufs hebdomadaire AMAP", need: "debouches", score: 0.88, reason: "Les 40 familles de l’AMAP veulent ajouter un contrat œufs hebdomadaire local." },
        { key: "cantine-montrevel", name: "Restaurant scolaire de Montrevel (démo)", kind: "company", type: "collectivité", contact: "Contact — Restaurant scolaire", service: "Appel à fournisseurs locaux, œufs bio", description: "Appel à fournisseurs locaux pour les menus de la cantine.", price: 0, cap: "Achat local d’œufs pour restauration collective", need: "debouches", score: 0.79, reason: "La cantine cherche des œufs locaux et peut réserver un volume hebdomadaire régulier." },
        { key: "atelier-mobile", name: "Atelier Mobile Volailles", kind: "company", type: "entreprise", contact: "Contact — Atelier Mobile Volailles", service: "Location et vente de poulaillers mobiles d’occasion", description: "Bâtiments mobiles révisés pour 300 poules, location ou achat.", price: 2800, cap: "Poulaillers mobiles d’occasion", need: "batiment", score: 0.90, reason: "Un bâtiment mobile révisé pour 300 poules est disponible à 42 km." },
        { key: "reseau-bras", name: "Le Réseau des Bras", kind: "guild", type: "collectif d’entraide", contact: "Contact — Le Réseau des Bras", service: "Chantiers participatifs le week-end", description: "Organisation gratuite de chantiers participatifs sur deux week-ends.", price: 0, cap: "Chantiers participatifs de clôtures", need: "clotures", score: 0.85, reason: "Le collectif organise des chantiers clôtures le week-end avec outillage partagé." },
        { key: "dr-lefort", name: "Dr Lefort, vétérinaire rurale (démo)", kind: "profile", type: "indépendante", contact: "Dr Lefort — vétérinaire fictive", service: "Visite conseil biosécurité volailles", description: "Visite de conseil en biosécurité et suivi sanitaire des volailles.", price: 90, cap: "Conseil sanitaire et biosécurité volailles", need: "sanitaire", score: 0.82, reason: "La vétérinaire rurale intervient en Bresse pour la biosécurité des petits ateliers plein air." },
      ];
      const entityRefs: Record<string, any> = {};
      for (const e of entities) {
        const contact = await profile(e.key, e.contact, { location: "Bresse", headline: e.type, bio: `Contact fictif pour ${e.name}.` });
        accountEmails[e.key] = contact.email;
        let ownerId = contact.userId;
        let ownerType = "profile";
        let contextType = "USER";
        if (e.kind === "company") {
          ownerId = await row("companies", `company:${e.key}`, {
            name: e.name, description: `${e.description} Structure fictive de démonstration.`, org_type: e.type,
            contact_user_id: contact.userId, is_deleted: false, universe_visibility: "both", public_visibility: "private", web_tags: TAGS,
          });
          ownerType = "company"; contextType = "COMPANY";
          await row("company_members", `company-member:${e.key}`, { company_id: ownerId, user_id: contact.userId, role: "ADMIN" });
          await row("company_territories", `company-territory:${e.key}`, { company_id: ownerId, territory_id: bresse, relation_type: "primary", is_primary: true });
        } else if (e.kind === "guild") {
          ownerId = await row("guilds", `guild:${e.key}`, {
            name: e.name, description: `${e.description} Structure fictive de démonstration.`, type: "COLLECTIVE",
            created_by_user_id: contact.userId, is_approved: true, is_draft: false, is_deleted: false, join_policy: "INVITE_ONLY",
            universe_visibility: "both", public_visibility: "private", web_tags: TAGS,
          });
          ownerType = "guild"; contextType = "GUILD";
          await row("guild_members", `guild-member:${e.key}`, { guild_id: ownerId, user_id: contact.userId, role: "ADMIN" });
          await row("guild_territories", `guild-territory:${e.key}`, { guild_id: ownerId, territory_id: bresse, relation_type: "primary", is_primary: true });
        }
        const serviceId = await row("services", `service:${e.key}`, {
          title: e.service, description: e.description, provider_user_id: contact.userId,
          provider_guild_id: e.kind === "guild" ? ownerId : null, owner_type: ownerType === "profile" ? "USER" : ownerType.toUpperCase(), owner_id: ownerId,
          duration_minutes: 60, price_currency: "EUR", price_amount: e.price, is_active: true, is_draft: false, is_deleted: false,
          universe_visibility: "both", public_visibility: "private", web_tags: TAGS, service_type: "OFFER", location_type: "ON_SITE", location_text: "Bresse",
        });
        await row("service_territories", `service-territory:${e.key}`, { service_id: serviceId, territory_id: bresse, relation_type: "primary", is_primary: true });
        const capId = await capability(e.key, ownerType, ownerId, e.cap, serviceId, e.description);
        await match(`maurice-${e.key}`, mauriceNeeds[e.need].opportunityNeedId, capId, mauriceQuest, e.score, e.reason);
        await post(`entity-${e.key}`, contact.userId, contextType, ownerId, `${e.name} : ${e.description}`);
        entityRefs[e.key] = { ownerId, ownerType, contact, serviceId, capId };
      }

      const nextSaturday = new Date();
      nextSaturday.setUTCDate(nextSaturday.getUTCDate() + ((6 - nextSaturday.getUTCDay() + 7) % 7 || 7));
      nextSaturday.setUTCHours(9, 0, 0, 0);
      const endSaturday = new Date(nextSaturday.getTime() + 5 * 3600 * 1000);
      await row("guild_events", "event:clotures", {
        guild_id: entityRefs["reseau-bras"].ownerId, title: "Chantier clôtures chez Maurice — samedi",
        description: "Chantier participatif fictif : pose des clôtures, repas partagé et outillage fourni.",
        start_at: nextSaturday.toISOString(), end_at: endSaturday.toISOString(), location_type: "PHYSICAL", location_text: "Bresse (adresse communiquée après inscription)",
        created_by_user_id: entityRefs["reseau-bras"].contact.userId, visibility: "PUBLIC", is_cancelled: false, status: "PUBLISHED",
      });

      const projects = [
        { key: "couple-dijon", title: "Un lieu pour une ferme collective autour de Dijon", description: "Un couple formé aux fermes collectives cherche un lieu autour de Dijon depuis plus de 15 mois.", territory: "Côte-d'Or (Dijon)", need: "Lieu et associés pour installer une ferme collective", cap: "Installation en ferme collective", nature: "IDEA" },
        { key: "ecovillage-30", title: "Écovillage agricole — 30 à 45 ha recherchés", description: "Un projet d’écovillage cherche 30 à 45 ha entre Allier, Saône-et-Loire et Nièvre.", territory: "Saône-et-Loire", need: "Foncier de 30 à 45 ha et porteurs de projets", cap: "Projet d’écovillage agricole", nature: "IDEA" },
        { key: "gaec-associes", title: "Trois GAEC cherchent des associés en Saône-et-Loire", description: "Trois GAEC de Saône-et-Loire souhaitent transmettre et accueillir de nouveaux associés.", territory: "Saône-et-Loire", need: "Associés pour trois GAEC", cap: "Transmission et association en GAEC", nature: "PROJECT" },
        { key: "paysans-90", title: "Paysans-boulangers cherchent un éleveur pour 90 ha", description: "Une ferme de 90 ha conduite par des paysans-boulangers cherche un éleveur.", territory: "Hautes-Pyrénées", need: "Éleveur pour une ferme de 90 ha", cap: "Paysannerie-boulangerie sur 90 ha", nature: "PROJECT" },
        { key: "foncier-groupe", title: "Acheter du foncier à plusieurs", description: "Une personne souhaite acheter du foncier à plusieurs dans le Gers, les Landes ou les Hautes-Pyrénées.", territory: "Hautes-Pyrénées", need: "Projet collectif d’achat de foncier", cap: "Achat collectif de foncier", nature: "IDEA" },
        { key: "fournil-experimente", title: "Paysan-boulanger expérimenté cherche un fournil", description: "Un paysan-boulanger expérimenté cherche un lieu avec fournil pour porter son activité.", territory: "Ariège", need: "Fournil et lieu d’installation", cap: "Paysannerie-boulangerie expérimentée", nature: "PROJECT" },
        { key: "fournil-vaucluse", title: "Un lieu cherche un paysan-boulanger en Vaucluse", description: "Un lieu disposant d’un fournil cherche un paysan-boulanger.", territory: "Vaucluse", need: "Paysan-boulanger pour le fournil", cap: "Fournil disponible en Vaucluse", nature: "PROJECT" },
        { key: "fournil-ariege", title: "Un lieu cherche un paysan-boulanger en Ariège", description: "Un lieu collectif cherche un paysan-boulanger pour animer son fournil.", territory: "Ariège", need: "Paysan-boulanger pour le fournil", cap: "Fournil disponible en Ariège", nature: "PROJECT" },
        { key: "ecovillage-ariege", title: "Écovillage ariégeois — 45 ha de prairies bio", description: "45 ha de prairies bio cherchent des porteurs de projets; appel republié un an après sans réponse.", territory: "Ariège", need: "Éleveur et paysan-boulanger sur 45 ha de prairies bio", cap: "Accueil de projets sur 45 ha bio", nature: "PROJECT" },
      ];
      const projectRefs: Record<string, any> = {};
      for (const p of projects) {
        const contact = await profile(p.key, "Porteur·se de projet (anonymisé)", { location: p.territory, headline: p.title, bio: "Cas réel anonymisé issu de La Grange; aucune donnée personnelle." });
        accountEmails[p.key] = contact.email;
        const questId = await quest(p.key, contact.userId, p.title, p.description, territories[p.territory], p.nature);
        const n = await need(p.key, questId, contact.userId, p.need, "installation");
        const capId = await capability(p.key, "profile", contact.userId, p.cap);
        await post(`project-${p.key}`, contact.userId, "USER", contact.userId, `${p.title} — ${p.need}.`);
        projectRefs[p.key] = { contact, questId, need: n, capId };
      }
      const lagrangeMatches = [
        ["couple-gaec", "couple-dijon", "gaec-associes", 0.91, "Trois GAEC proches cherchent précisément des associés formés aux fermes collectives."],
        ["couple-ecovillage", "couple-dijon", "ecovillage-30", 0.80, "Le couple et l’écovillage partagent un projet collectif et une zone de recherche compatible."],
        ["paysans-foncier", "paysans-90", "foncier-groupe", 0.89, "Le projet d’achat à plusieurs couvre les Hautes-Pyrénées et peut compléter la ferme de 90 ha."],
        ["fournil-vaucluse", "fournil-experimente", "fournil-vaucluse", 0.92, "Le fournil en Vaucluse est disponible et cherche exactement un paysan-boulanger expérimenté."],
        ["fournil-ariege", "fournil-experimente", "fournil-ariege", 0.90, "Le lieu ariégeois cherche un paysan-boulanger et dispose déjà d’un fournil."],
        ["fournil-ecovillage", "fournil-experimente", "ecovillage-ariege", 0.88, "Les 45 ha bio peuvent accueillir une activité de paysannerie-boulangerie avec fournil."],
        ["ecovillage-maurice", "ecovillage-ariege", "maurice", 0.78, "Maurice porte une compétence d’élevage plein air recherchée par l’écovillage ariégeois."],
        ["ecovillage-foncier", "ecovillage-30", "foncier-groupe", 0.77, "L’achat groupé peut élargir la recherche de foncier de l’écovillage."],
        ["paysans-ecovillage", "paysans-90", "ecovillage-ariege", 0.81, "L’écovillage cherche aussi un éleveur et offre des prairies bio adaptées au projet de 90 ha."],
      ] as const;
      for (const [key, needProject, helperProject, score, reason] of lagrangeMatches) {
        const target = projectRefs[needProject];
        const helperCap = helperProject === "maurice" ? mauriceCaps.elevage : projectRefs[helperProject].capId;
        await match(`lagrange-${key}`, target.need.opportunityNeedId, helperCap, target.questId, score, `La Grange — ${reason}`);
      }

      const places = [
        { key: "grange-bocage", name: "La Grange du Bocage (fictif)", territory: "Bourgogne-Franche-Comté", service: "Résidence d’installation agricole", target: "couple-dijon" },
        { key: "couveuse-vallee", name: "La Couveuse de la Vallée (fictif)", territory: "Bourgogne-Franche-Comté", service: "Couveuse agricole et formation à l’installation", target: "ecovillage-30" },
        { key: "atelier-wallonie", name: "L’Atelier des Cultures (fictif)", territory: "Wallonie", service: "Résidence d’installation et essai d’activité", target: "paysans-90" },
        { key: "maison-semences", name: "La Maison des Semences (fictif)", territory: "Wallonie", service: "Formation à la paysannerie-boulangerie", target: "fournil-experimente" },
      ];
      for (const [index, p] of places.entries()) {
        const contact = await profile(p.key, `Contact — ${p.name}`, { location: p.territory, headline: "Lieu hybride nourricier fictif", bio: "Lieu de formation et d’accueil du réseau fictif de démonstration." });
        accountEmails[p.key] = contact.email;
        const companyId = await row("companies", `company:${p.key}`, {
          name: p.name, description: `${p.service}. Lieu hybride nourricier fictif, sans auteur réel nommé.`,
          org_type: "lieu hybride nourricier", contact_user_id: contact.userId, is_deleted: false,
          universe_visibility: "both", public_visibility: "private", web_tags: TAGS,
        });
        await row("company_members", `company-member:${p.key}`, { company_id: companyId, user_id: contact.userId, role: "ADMIN" });
        await row("company_territories", `company-territory:${p.key}`, { company_id: companyId, territory_id: territories[p.territory], relation_type: "primary", is_primary: true });
        const serviceId = await row("services", `service:${p.key}`, {
          title: p.service, description: `${p.service} proposée par un lieu fictif du réseau.`, provider_user_id: contact.userId,
          owner_type: "COMPANY", owner_id: companyId, duration_minutes: 120, price_currency: "EUR", price_amount: 0,
          is_active: true, is_draft: false, is_deleted: false, universe_visibility: "both", public_visibility: "private", web_tags: TAGS,
          service_type: "FORMATION", location_type: "ON_SITE", location_text: p.territory,
        });
        await row("service_territories", `service-territory:${p.key}`, { service_id: serviceId, territory_id: territories[p.territory], relation_type: "primary", is_primary: true });
        const capId = await capability(p.key, "company", companyId, p.service, serviceId);
        const target = projectRefs[p.target];
        await match(`network-${p.key}`, target.need.opportunityNeedId, capId, target.questId, 0.75 + index * 0.03, `Formation / accueil — ${p.name} peut accueillir le projet avec « ${p.service} ».`);
        await post(`place-${p.key}`, contact.userId, "COMPANY", companyId, `${p.name} ouvre une offre : ${p.service}.`);
      }

      // Guilde « FEVE (Ferme en Vie) » : relie Maurice, les projets La Grange, citoyens et investisseurs.
      const animatrice = await profile("ferme-en-vie", "Claire — animatrice FEVE", { location: "Bresse", headline: "Animatrice du réseau FEVE (Ferme en Vie)", bio: "Compte fictif : anime la guilde qui relie les projets de fermes." }, true);
      accountEmails["ferme-en-vie"] = animatrice.email;
      const fermeGuild = await row("guilds", "guild:ferme-en-vie", {
        name: "FEVE (Ferme en Vie)", description: "Finance le foncier agricole pour permettre l’installation : les fermes (terres et bâtiments) sont louées aux agriculteurs avec option d’achat. Relie porteurs de projets, citoyens et investisseurs solidaires, et a créé La Grange, plateforme gratuite pour trouver sa ferme. Fiche de démonstration.",
        website_url: "https://www.feve.co", type: "NETWORK", created_by_user_id: animatrice.userId, is_approved: true, is_draft: false, is_deleted: false, join_policy: "APPROVAL_REQUIRED",
        universe_visibility: "both", public_visibility: "private", web_tags: TAGS,
      });
      await row("guild_members", "guild-member:ferme-en-vie", { guild_id: fermeGuild, user_id: animatrice.userId, role: "ADMIN" });
      await row("guild_territories", "guild-territory:ferme-en-vie", { guild_id: fermeGuild, territory_id: bresse, relation_type: "primary", is_primary: true });
      const porteurs = [["maurice", maurice.userId], ...Object.entries(projectRefs).map(([k, r]) => [k, r.contact.userId])] as [string, string][];
      for (const [k, uid] of porteurs) await row("guild_members", `guild-member:ferme-en-vie:${k}`, { guild_id: fermeGuild, user_id: uid, role: "MEMBER" });
      const supporters = [
        { key: "citoyenne-lea", name: "Léa — citoyenne mangeuse", headline: "Citoyenne : achète local et donne des coups de main" },
        { key: "citoyen-karim", name: "Karim — citoyen bénévole", headline: "Citoyen : chantiers participatifs le week-end" },
        { key: "citoyenne-odile", name: "Odile — citoyenne retraitée", headline: "Citoyenne : accueil et transmission de savoir-faire" },
        { key: "investisseur-paul", name: "Paul — investisseur solidaire", headline: "Investisseur : épargne solidaire dans les fermes" },
        { key: "investisseuse-ines", name: "Inès — investisseuse citoyenne", headline: "Investisseuse : prise de parts dans le foncier agricole" },
      ];
      for (const s of supporters) {
        const u = await profile(s.key, s.name, { location: "Bresse", headline: s.headline, bio: `Compte fictif de démonstration — ${s.headline}.` });
        accountEmails[s.key] = u.email;
        await row("guild_members", `guild-member:ferme-en-vie:${s.key}`, { guild_id: fermeGuild, user_id: u.userId, role: "MEMBER" });
        await row("quest_participants", `quest-participant:maurice:${s.key}`, { quest_id: mauriceQuest, user_id: u.userId, role: "MEMBER", status: "APPROVED" });
      }

      // Banque coopérative fictive en soutien de chaque projet de ferme.
      const banquier = await profile("banque-cooperative", "Contact — Banque Coopérative du Bocage", { location: "Bresse", headline: "Chargé de financement solidaire", bio: "Contact fictif d’une banque coopérative de démonstration." });
      accountEmails["banque-cooperative"] = banquier.email;
      const bank = await row("companies", "company:banque-cooperative", {
        name: "Banque Coopérative du Bocage (fictif)", description: "Banque coopérative qui soutient les installations agricoles : prêts solidaires, garanties et épargne citoyenne fléchée. Structure fictive de démonstration.",
        org_type: "banque coopérative", contact_user_id: banquier.userId, is_deleted: false, universe_visibility: "both", public_visibility: "private", web_tags: TAGS,
      });
      await row("company_members", "company-member:banque-cooperative", { company_id: bank, user_id: banquier.userId, role: "ADMIN" });
      await row("company_territories", "company-territory:banque-cooperative", { company_id: bank, territory_id: bresse, relation_type: "primary", is_primary: true });
      const bankCap = await capability("banque-cooperative", "company", bank, "Prêt solidaire et garantie pour l’installation agricole");
      await match("maurice-banque-cooperative", mauriceNeeds.financement.opportunityNeedId, bankCap, mauriceQuest, 0.87, "La banque coopérative finance les installations agricoles avec prêt solidaire et épargne citoyenne fléchée.");
      await post("banque-cooperative", banquier.userId, "COMPANY", bank, "Banque Coopérative du Bocage : nous soutenons chaque projet de ferme du réseau FEVE.");
      await post("ferme-en-vie", animatrice.userId, "GUILD", fermeGuild, "Bienvenue chez FEVE (Ferme en Vie) : porteurs de projets, citoyens et investisseurs, réunis pour installer des fermes vivantes.");
      const farmQuests = [["maurice", mauriceQuest, maurice.userId], ...Object.entries(projectRefs).map(([k, r]) => [k, r.questId, r.contact.userId])] as [string, string, string][];
      for (const [k, questId, ownerId] of farmQuests) {
        await row("quest_hosts", `quest-host:guild:${k}`, { quest_id: questId, entity_type: "GUILD", entity_id: fermeGuild, role: "CO_HOST", created_by_user_id: ownerId });
        await row("quest_hosts", `quest-host:bank:${k}`, { quest_id: questId, entity_type: "COMPANY", entity_id: bank, role: "CO_HOST", created_by_user_id: ownerId });
      }
      const { error: guildLinkError } = await admin.from("quests").update({ guild_id: fermeGuild }).in("id", farmQuests.map((q) => q[1]));
      if (guildLinkError) throw new Error(`quests/guild: ${guildLinkError.message}`);

      // FEVE (Ferme en Vie) : la guilde est la foncière elle-même ; elle finance les terres et les loue avec option
      // d'achat. Ses parcours reformulent le guide public « La formation agricole pour adultes » et le dossier de La Grange.
      const feveCap = await capability("feve", "guild", fermeGuild, "Financement du foncier agricole, location avec option d’achat",
        null, "FEVE achète les terres et bâtiments et les loue à l’agriculteur, qui peut en devenir propriétaire à terme.");
      await match("lagrange-feve-ecovillage", projectRefs["ecovillage-30"].need.opportunityNeedId, feveCap, projectRefs["ecovillage-30"].questId, 0.86,
        "FEVE finance l’achat du foncier et le loue avec option d’achat : une piste pour les 30 à 45 ha recherchés.");
      await match("lagrange-feve-dijon", projectRefs["couple-dijon"].need.opportunityNeedId, feveCap, projectRefs["couple-dijon"].questId, 0.80,
        "FEVE peut porter le foncier d’une ferme collective, que le couple rachète ensuite.");
      await post("feve-formations", animatrice.userId, "GUILD", fermeGuild, "Nouveaux parcours : choisir et financer sa formation agricole, construire sa feuille de route, rédiger son dossier de projet et trouver sa ferme avec La Grange.");
      const FEVE_SOURCE = "Source : guide « La formation agricole pour adultes » de FEVE, feve.co/installation/ressources-installation/formation-agricole-pour-adulte (contenu de démonstration, reformulé).";

      // Parcours de formation : ce que le réseau FEVE transmet, au plus près des besoins de la démo
      // (foncier, financement, débouchés, bâtiment, sanitaire, chantiers, installation à plusieurs),
      // plus la formation au fournil de La Maison des Semences pour les projets de paysannerie-boulangerie.
      const courses = [
        {
          key: "installation", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "BEGINNER",
          territory: bresse,
          title: "S’installer en ferme vivante : le parcours FEVE",
          description: "Huit étapes pour passer d’une envie de ferme à une installation viable : foncier, financement, débouchés, bâtiment, santé animale, chantiers et installation à plusieurs. Avec les cas du réseau (Maurice en Bresse, les projets de La Grange). Parcours fictif de démonstration.",
          lessons: [
            ["Clarifier son projet de ferme", `Avant de chercher des terres, posez votre projet sur une page.

**Ce que vous produisez, pour qui, à quelle échelle.** Maurice part de 600 poules pondeuses plein air sur 2 ha, pour 300 œufs par semaine en circuit court.

**Votre système.** Une ferme vivante s’appuie sur son milieu : haies, mares, prairies, rotation des parcours. Notez ce que le lieu vous offre déjà.

**Vos limites.** Temps, argent, compétences : qu’apprendrez-vous, que confierez-vous ?

> Exercice : rédigez votre projet en dix lignes et publiez-le comme quête sur changethegame. Les besoins que vous y listez seront rapprochés de ceux qui peuvent aider.`],
            ["Trouver du foncier", `Trois chemins, souvent combinés :

1. **La transmission** : des fermes cherchent un repreneur ou des associés, comme les trois GAEC de Saône-et-Loire.
2. **L’achat à plusieurs** : un groupe acquiert ensemble, puis loue aux paysans (projet d’achat collectif dans les Hautes-Pyrénées).
3. **La foncière citoyenne** : des citoyens investissent dans la terre, qui reste agricole et est louée par bail rural.

**À vérifier** : la qualité des sols, l’accès à l’eau, le logement, les bâtiments, et le bail (durée, clauses environnementales).

> Les appels qui restent sans réponse un an (l’écovillage ariégeois) montrent qu’il faut aussi aller chercher les porteurs : rendez votre recherche visible.`],
            ["Monter son plan de financement", `Un budget d’installation réaliste, ligne par ligne : bâtiment, clôtures, cheptel, trésorerie des premiers mois.

**Les ressources :**
- les aides à l’installation, quand vous y êtes éligible ;
- le **prêt solidaire** et la garantie d’une banque coopérative (la Banque Coopérative du Bocage dans la démo) ;
- l’**épargne citoyenne fléchée** : des citoyens prêtent ou prennent des parts ;
- le financement participatif pour un équipement précis.

Maurice cherche 18 000 € : un tiers en prêt solidaire, un tiers en épargne citoyenne, un tiers en autofinancement.

> Exercice : chiffrez vos trois premières années de trésorerie, mois par mois.`],
            ["Construire ses débouchés avant de produire", `Vendre se prépare avant la première récolte.

- **Magasins de producteurs** : réguliers, mais ils demandent une gamme et des permanences.
- **AMAP** : un contrat à la saison, payé d’avance ; 40 familles de l’AMAP des Jardins de la Seille veulent des œufs.
- **Restauration collective** : volumes réguliers, appels à fournisseurs locaux (cantine de Montrevel).

**Règle simple** : avant d’investir, sécurisez la moitié de vos volumes par écrit.

> Sur changethegame, un besoin « débouchés » est rapproché des coopératives, AMAP et cantines qui achètent déjà localement.`],
            ["Bâtiment et matériel : mutualiser et réemployer", `Le neuf n’est pas toujours le bon choix.

- **Occasion révisée** : un poulailler mobile pour 300 poules d’occasion coûte une fraction du neuf.
- **Location** pour démarrer, achat ensuite.
- **CUMA et prêts entre fermes** pour le gros matériel.

Avant d’acheter, listez : ce que vous utiliserez chaque semaine (à posséder), et ce qui sert trois jours par an (à partager).

> Notez l’entretien : un matériel d’occasion sans suivi coûte vite plus cher que prévu.`],
            ["Santé animale et biosécurité en petit atelier", `Un petit atelier plein air a ses propres risques : faune sauvage, parcours partagés, visiteurs.

**Les bases :**
- un sas de change à l’entrée du bâtiment ;
- un registre d’élevage tenu à jour ;
- des parcours tournants pour éviter la pression parasitaire ;
- une visite conseil d’un vétérinaire rural avant l’arrivée des animaux.

> Dans la démo, la Dr Lefort propose une visite biosécurité en Bresse : un service réservable directement depuis le besoin de Maurice.`],
            ["Mobiliser citoyens et chantiers participatifs", `Une ferme vivante est aussi un lieu de liens.

**Un chantier participatif réussi :** un objectif clair (poser 400 m de clôture), une date, l’outillage prévu, un repas partagé, et un temps pour expliquer le projet.

**Au-delà du chantier :** les citoyens deviennent mangeurs, ambassadeurs, parfois investisseurs.

> Le Réseau des Bras organise les chantiers clôtures de Maurice sur deux week-ends : publiez votre chantier comme événement de guilde, les bénévoles s’inscrivent.`],
            ["S’installer à plusieurs : GAEC, ferme collective, gouvernance", `Beaucoup de projets aboutissent à plusieurs : charge de travail partagée, compétences complémentaires, remplacements possibles.

**Les formes juridiques** : GAEC entre agriculteurs, SCEA, ou société civile pour porter le foncier.

**La gouvernance** compte plus que le statut : qui décide de quoi, comment on entre et on sort, comment on se rémunère.

> Le couple formé aux fermes collectives qui cherche autour de Dijon et les GAEC qui cherchent des associés sont faits pour se rencontrer : c’est ce que fait le rapprochement de la plateforme.

**Fin du parcours** : publiez votre projet complet, avec vos besoins, et demandez à rejoindre la guilde FEVE.`],
          ],
        },
        {
          key: "soutenir", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "BEGINNER",
          territory: bresse,
          title: "Soutenir une ferme du réseau : citoyens et investisseurs",
          description: "Manger, donner des coups de main, investir : quatre façons d’aider des fermes vivantes à s’installer et à durer, et comment en suivre l’impact. Parcours fictif de démonstration.",
          lessons: [
            ["Pourquoi les fermes ont besoin des citoyens", `Un paysan sur deux partira à la retraite dans les dix ans, et les terres libérées vont souvent à l’agrandissement plutôt qu’à l’installation.

Les citoyens peuvent changer la donne : en achetant local, en rendant le foncier accessible, en donnant du temps.

> Ce parcours vous montre comment agir, du plus simple au plus engageant.`],
            ["Acheter local et s’engager en AMAP", `Le premier soutien, c’est un débouché sûr.

- **L’AMAP** : vous payez la saison d’avance, le paysan sait ce qu’il produira.
- **Le magasin de producteurs** : vous achetez directement à ceux qui produisent.
- **La cantine de vos enfants** : demandez des produits locaux, les élus écoutent.

> Léa, citoyenne de la démo, a rejoint le contrat œufs de l’AMAP des Jardins de la Seille.`],
            ["Donner du temps : chantiers et transmission", `Un week-end de chantier, c’est une clôture posée, un bâtiment monté, et souvent le début d’une amitié.

Les retraités ont aussi beaucoup à transmettre : savoir-faire, réseau local, accueil des nouveaux venus.

> Karim vient aux chantiers du Réseau des Bras ; Odile accueille et conseille les porteurs de projets.`],
            ["Investir dans le foncier et les fermes", `Votre épargne peut rendre la terre accessible.

- **Les parts d’une foncière citoyenne** : la terre reste agricole, louée à des paysans.
- **L’épargne solidaire fléchée** auprès d’une banque coopérative.
- **Le prêt direct** à une ferme, encadré par un contrat.

**À savoir** : ce sont des placements de long terme, peu rémunérés en argent, très rémunérés en sens. Renseignez-vous sur la liquidité avant d’investir.

> Paul et Inès, investisseurs de la démo, ont pris des parts dans le foncier du réseau.`],
            ["Suivre l’impact de votre soutien", `Une ferme vivante se mesure aussi à son milieu : linéaire de haies, qualité de l’eau, prairies humides.

Sur changethegame, le système naturel de la Seille suit ces indicateurs : 120 m de haies replantées, une qualité de l’eau en hausse.

> Fin du parcours : rejoignez la guilde FEVE pour suivre les fermes que vous soutenez.`],
          ],
        },
        {
          key: "boulangerie", ownerType: "COMPANY", guildId: null, companyId: await did("company:maison-semences"), ownerUser: null, level: "INTERMEDIATE",
          territory: territories["Wallonie"],
          title: "Paysan-boulanger : du grain au pain",
          description: "Cultiver ses céréales, les moudre et cuire son pain à la ferme : semences paysannes, meunerie, fournil et vente. Formation de La Maison des Semences, lieu fictif de démonstration.",
          lessons: [
            ["Le métier de paysan-boulanger", `Un métier complet : agronome, meunier, boulanger et commerçant.

**Une semaine type** : deux à trois fournées, la vente, le reste du temps aux champs.

**Ce qui fait tenir** : un fournil adapté, des débouchés réguliers, souvent une installation à plusieurs.

> Dans la démo, deux lieux disposent d’un fournil et cherchent un paysan-boulanger, en Vaucluse et en Ariège.`],
            ["Semences paysannes et céréales anciennes", `Les variétés de pays, sélectionnées à la ferme, s’adaptent à votre terroir et donnent des farines riches en goût.

- échanger des semences dans un réseau ;
- conduire un essai sur quelques ares avant de généraliser ;
- garder un lot de semences de chaque récolte.`],
            ["La meunerie à la ferme", `Le moulin à meules de pierre garde le germe et la saveur du grain.

**À prévoir** : un local sec, le nettoyage du grain, le stockage à l’abri des nuisibles, et la traçabilité de chaque lot.`],
            ["Le fournil : four, levain et organisation", `Un four à bois ou à sole, un pétrin, un levain entretenu chaque jour.

**L’organisation** : préparer la veille, cuire tôt, vendre l’après-midi. Comptez votre temps de fournil avant de fixer vos prix.`],
            ["Vendre son pain", `Vente à la ferme, marchés, AMAP pain, épiceries et restauration collective.

**Le bon prix** couvre le grain, la farine, l’énergie et votre temps. Le pain au levain de céréales paysannes se vend sur sa qualité et son histoire : racontez-la.

> Fin du parcours : un stage d’essai au fournil de La Maison des Semences.`],
          ],
        },
        {
          key: "feve-choisir", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "BEGINNER", territory: null,
          title: "Se former pour s’installer : choisir sa formation agricole",
          description: "Pour les adultes en reconversion : les questions à se poser, la capacité professionnelle agricole, le BPREA et les autres diplômes, la VAE, les formations certifiantes ou non. Parcours FEVE de démonstration.",
          lessons: [
            ["Formation continue et objectif de formation", `La **formation continue** s’adresse aux adultes qui ont déjà un parcours scolaire et veulent se reconvertir ; la formation initiale, aux jeunes encore dans le système éducatif.

Avant de chercher, fixez votre objectif : vous perfectionner, changer de métier, obtenir un diplôme qui ouvre la capacité professionnelle, vous faire un réseau, gagner en légitimité.

**Les questions à trancher :**
- généraliste ou spécialisée (maraîchage, élevage, apiculture, viticulture…) ?
- prêt·e à déménager, vers le centre ou vers votre futur lieu d’installation ?
- combien de temps, à temps plein ou partiel, avec ou sans emploi à côté ?
- de quoi vivre pendant la formation et les stages ?

> Cherchez des témoignages : groupes d’agriculteurs en ligne, communauté La Grange. ${FEVE_SOURCE}`],
            ["Comparer les formations", `Pour chaque formation repérée, vérifiez :

- la **durée** totale, et si elle se suit avec un emploi ;
- **à distance ou en présentiel**, et les regroupements éventuels ;
- le **diplôme ou la certification** reconnus par l’État ;
- la spécialité et l’établissement ;
- pour une formation longue : les **dispenses** possibles et les **semaines de stage** ;
- si l’organisme est **agréé organisme de formation** : c’est la condition pour qu’elle soit financée ;
- le **coût** et les financements possibles.

> Appelez les organismes avant de vous décider.`],
            ["La capacité professionnelle agricole", `C’est l’objectif de la plupart des reconversions : pour un projet d’installation aidée avant 40 ans, elle ouvre notamment la **Dotation Jeune Agriculteur**.

**Comment l’obtenir** : un diplôme agricole de **niveau 4 au moins** (niveau bac et plus) et un **PPP** validé.

Ces diplômes relèvent du ministère de l’Agriculture. Ils intègrent largement l’agroécologie et s’évaluent en contrôle continu ou par **unités capitalisables** validées au fil de l’eau. On les prépare surtout en CFPPA (public), en CFA ou en MFR.`],
            ["Le BPREA, diplôme de la reconversion", `Le diplôme le plus choisi : environ **10 mois à temps plein** si vous avez déjà le niveau bac.

**La théorie : 7 unités**
- 5 unités communes : se situer en professionnel ; piloter le système de production ; conduire la production dans l’agroécosystème ; gérer l’entreprise (technique, économie, finances, administratif) ; valoriser ses produits et services ;
- 2 unités régionales (UCARE), à choisir selon les centres.

**La pratique** : 8 à 12 semaines de stage dans plusieurs fermes, à trouver vous-même.

Avant 30 ans, il existe aussi en **alternance** sur deux ans, avec un statut de salarié, mais peu de centres le proposent.`],
            ["Autres diplômes et VAE", `**D’autres diplômes ouvrent la capacité** : BTS agricoles, brevets professionnels, bac pro agricole ; certains se font en moins d’un an avec un niveau bac ou bac +2. Les BTSA sont souvent plus techniques ; le BPREA prépare d’abord à l’installation.

**Déjà de l’expérience ?** La **VAE** valide un an d’expérience agricole (salariat, stages, bénévolat, wwoofing) :
1. demande à la DRAAF de votre région ;
2. dossier détaillé ;
3. entretien devant un jury, qui peut valider tout ou partie du diplôme.

Comptez 6 mois à un an pour un BPREA ; un accompagnement peut être financé.`],
            ["Formations certifiantes et formations courtes", `**Certifiantes** (inscrites au RNCP) : diplômes d’État, **certificats de spécialisation** (maraîchage, apiculture, élevage avicole, agriculture biologique, transformation fermière…) et **CQP** des branches professionnelles.

Selon votre projet, des formations **réglementaires** peuvent être obligatoires : conduite d’engins, Certiphyto, certificats d’élevage.

**Non certifiantes mais précieuses** : formations courtes des chambres d’agriculture, des ADEAR (« De l’idée au projet ») et des CIVAM, organismes spécialisés en agroécologie, MOOC.

> Fin du parcours : notez vos trois formations favorites et passez au parcours « Financer sa formation agricole ».`],
          ],
        },
        {
          key: "feve-financer", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "BEGINNER", territory: null,
          title: "Financer sa formation agricole",
          description: "CPF, France Travail, VIVEA, région : qui peut payer votre formation, à quelles conditions, et dans quel ordre s’y prendre. Parcours FEVE de démonstration.",
          lessons: [
            ["Les règles avant tout", `Une formation peut être financée en partie ou en totalité, surtout dans un projet de reconversion.

**Trois règles :**
1. l’organisme doit être **agréé organisme de formation** ;
2. **n’avancez jamais** le coût avant d’avoir sollicité les financeurs : vous ne seriez pas remboursé·e ;
3. **anticipez** : les démarches prennent des semaines, parfois des mois.

> ${FEVE_SOURCE}`],
            ["Le CPF, et deux dispositifs pour les salariés", `Ancien·ne salarié·e ? Votre **Compte personnel de formation** finance la formation de votre choix, sans regard de l’employeur ; à temps plein, il faut un congé sans solde. Montant et formations éligibles : moncompteformation.gouv.fr.

**Salarié·e qui veut se reconvertir :**
- le **dispositif démissionnaire** ouvre le chômage après une démission pour un projet de création ou de formation, sous condition d’ancienneté (5 ans) ;
- le **projet de transition professionnelle** maintient le salaire et paie la formation, si la commission régionale l’accepte ; l’employeur peut seulement la décaler.

Transitions Pro accompagne ces deux démarches.`],
            ["France Travail : l’aide individuelle à la formation", `Inscrit·e à France Travail ? L’**AIF** peut financer tout ou partie d’une formation cohérente avec votre projet.

**Le préalable** : l’accord de votre conseiller·ère, qui regarde la cohérence du projet, les chances de retour à l’emploi, la durée et le coût. Les formations de plus d’un an sont rarement financées. Le paiement va directement à l’organisme.`],
            ["VIVEA, le fonds des entrepreneurs du vivant", `En dernier recours, si ni le CPF ni France Travail ne s’appliquent : **VIVEA** peut aider les porteurs de projet **inscrits au parcours d’installation**, pour une formation **prescrite dans leur PPP**.

À savoir : VIVEA finance rarement le diplôme qui donne la capacité agricole, que l’on obtient en général avant d’entrer dans le parcours.`],
            ["La région, et l’ordre des démarches", `Le **conseil régional** finance parfois les formations agricoles : c’est l’organisme de formation qui fait la demande.

**Dans l’ordre :**
1. choisir la formation et vérifier l’agrément ;
2. CPF et dispositifs salariés si vous êtes en poste ;
3. France Travail si vous êtes demandeur d’emploi ;
4. région, via l’organisme ;
5. VIVEA une fois inscrit·e au parcours d’installation.

> Fin du parcours : publiez votre projet comme quête ; le besoin « financement » sera rapproché de ceux qui peuvent aider.`],
          ],
        },
        {
          key: "feve-ferme", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "BEGINNER", territory: null,
          title: "Accéder à une ferme avec FEVE et La Grange",
          description: "Trouver sa ferme, la visiter avec méthode, et s’installer sans tout acheter d’emblée grâce à la location avec option d’achat. Parcours FEVE de démonstration.",
          lessons: [
            ["Le modèle FEVE : louer d’abord, devenir propriétaire ensuite", `L’achat des terres est souvent le premier obstacle à l’installation.

**FEVE finance le foncier** : terres et bâtiments sont achetés, puis **loués à l’agriculteur avec option d’achat**. Vous vous installez sans emprunter pour le foncier, et vous pouvez devenir propriétaire à terme. Le modèle sert aussi la **transmission** des fermes.

> Dans la démo, cette piste est proposée à l’écovillage qui cherche 30 à 45 ha et au couple qui cherche autour de Dijon.`],
            ["Chercher sa ferme sur La Grange", `**La Grange** est la plateforme gratuite de FEVE : des milliers d’annonces de fermes en France, des **alertes** selon vos critères, et des guides pratiques.

**Bien chercher :**
- définissez vos critères (surface, production, région, logement, bâtiments) ;
- activez des alertes plutôt que de chercher chaque semaine ;
- échangez avec la communauté pour lire entre les lignes des annonces.`],
            ["Visiter une ferme avec méthode", `Une visite se prépare : utilisez une **check-list** pour ne rien oublier.

- les sols, l’eau, l’exposition ;
- l’état des bâtiments et le logement ;
- l’accès, les voisins, les débouchés locaux ;
- les conditions de la vente ou du bail.

> Fin du parcours : publiez votre recherche de ferme comme quête et rejoignez la guilde FEVE pour être accompagné·e.`],
          ],
        },
        {
          key: "feve-feuille-de-route", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "BEGINNER", territory: null,
          title: "Ma feuille de route d’installation, étape par étape",
          description: "Les grandes étapes d’une installation agricole sur deux ans environ, dans l’ordre où elles s’enchaînent et celles qui avancent en parallèle : de la découverte du métier jusqu’aux statuts de l’exploitation. Parcours FEVE de démonstration, d’après la feuille de route proposée sur La Grange.",
          lessons: [
            ["Vue d’ensemble : deux ans, des étapes qui se chevauchent", `Une installation prend souvent **deux ans ou plus**. Les étapes ne sont pas strictement successives : certaines tournent en continu, d’autres avancent en parallèle.

**Le fil conducteur :**
1. découvrir le monde agricole (environ 3 mois) ;
2. poser les bases du projet, puis le dimensionner (environ 5 mois) ;
3. diagnostic et PPP, et en parallèle les besoins de l’outil de production (environ 6 mois) ;
4. chercher et trouver sa ferme (6 mois et plus) ;
5. en parallèle : financements, démarches foncières, étude technico-économique ;
6. finaliser l’acquisition ou les baux, s’installer, créer sa structure.

**En fond, tout du long : monter en compétences.**

> Exercice : posez ces étapes sur votre propre calendrier, en partant de votre date d’installation souhaitée.`],
            ["Découvrir le monde agricole", `Avant de vous engager, confrontez votre envie au terrain : visites de fermes, stages courts, wwoofing, rencontres avec des paysans installés, réunions d’information du point accueil installation de votre département.

**À la fin de cette étape**, vous savez quelle production vous attire, quel rythme de vie vous acceptez, et si vous voulez vous installer seul·e ou à plusieurs.`],
            ["Monter en compétences, tout au long du projet", `La formation n’est pas une étape isolée : elle accompagne tout le projet, de la découverte jusqu’à l’installation.

- un **diplôme** qui ouvre la capacité professionnelle si vous visez les aides (voir le parcours « Se former pour s’installer ») ;
- des **stages** et de l’**expérience** en ferme ;
- des **formations courtes** ciblées sur vos ateliers, la gestion, la vente.

> Notez chaque formation et expérience au fur et à mesure : elles nourriront la partie « Expériences et formations » de votre dossier de projet.`],
            ["Poser les bases, puis dimensionner son projet", `**Poser les bases** : productions, territoire, pratiques, débouchés envisagés, seul·e ou à plusieurs. Écrivez votre projet en quelques lignes.

**Dimensionner** : quelles surfaces, quels volumes, quels ateliers lancer en première année et lesquels ensuite ; une première idée du chiffre d’affaires et du temps de travail.

> C’est le moment de démarrer votre dossier de projet (parcours « Mon dossier de projet agricole »).`],
            ["Diagnostic, PPP et besoins de l’outil de production", `Deux chantiers en parallèle, sur six mois environ :

- **le diagnostic et le PPP** (plan de professionnalisation personnalisé) avec le point accueil installation : il identifie vos besoins de formation et de stages, et conditionne les aides ;
- **les besoins de l’outil de production** : surfaces, bâtiments, matériel, cheptel. Ce sont vos critères de recherche de ferme.`],
            ["Chercher et trouver sa ferme", `L’étape la plus longue, souvent six mois à un an.

- définissez vos critères à partir de vos besoins ;
- activez des alertes sur La Grange et faites-vous connaître localement ;
- visitez avec une check-list ;
- envisagez le portage du foncier par FEVE : location avec option d’achat.

> Voir le parcours « Accéder à une ferme avec FEVE et La Grange ».`],
            ["En parallèle : financements, foncier, étude technico-économique", `Dès qu’une ferme se dessine, trois chantiers avancent ensemble, sur quelques mois :

- **chercher les financements** : apport, prêt bancaire, prêt d’honneur, financement participatif, aides à l’installation ;
- **les démarches liées au foncier** : autorisation d’exploiter, bail rural ou promesse de vente, droits éventuels de préemption ;
- **l’étude technico-économique** : votre prévisionnel sur plusieurs années, qui convainc banques et financeurs.`],
            ["S’installer et créer sa structure", `La dernière ligne droite :

- **finaliser l’acquisition ou les baux**, et vous installer ;
- **les démarches de la structure d’exploitation** : choix du statut (individuel, GAEC, société), immatriculation, affiliation à la protection sociale agricole, demande des aides.

> Fin du parcours : publiez votre projet comme quête avec vos besoins du moment ; la plateforme les rapproche de ceux qui peuvent aider.`],
          ],
        },
        {
          key: "feve-dossier", ownerType: "GUILD", guildId: fermeGuild, companyId: null, ownerUser: animatrice.userId, level: "INTERMEDIATE", territory: null,
          title: "Mon dossier de projet agricole, section par section",
          description: "Remplir le dossier « Présentation de mon projet agricole » proposé sur La Grange, de la présentation à la vision du projet, avec l’exemple fictif de Maurice (600 poules pondeuses en Bresse). Parcours FEVE de démonstration.",
          lessons: [
            ["À quoi sert le dossier, et pour qui", `Le dossier de projet est votre **carte de visite** auprès des cédants, des propriétaires, des banques et des financeurs du foncier comme FEVE.

**Sept parties** : présentation ; expériences et formations ; projet agricole ; chiffrage ; besoins ; financement ; vision du projet.

Il se remplit **au fil de la feuille de route** : quelques lignes au début, des chiffres ensuite. Mieux vaut un dossier honnête et incomplet qu’un dossier parfait mais irréaliste.`],
            ["Me présenter, mes expériences et formations", `**Ma présentation** : capacité agricole (obtenue ou en cours), ateliers envisagés, horizon d’installation, et quelques lignes sur qui vous êtes et ce qui vous mène à l’agriculture.

**Expériences et formations** : diplômes et formations agricoles (type, spécialité, année, organisme) ; expériences en agriculture (durée, années, responsabilités, productions) ; autres compétences utiles à la gestion d’une ferme.

**Valeurs et motivations** : ce qui vous fera tenir dans la durée.

> Exemple fictif : Maurice, ancien technicien agricole, vise une installation en Bresse dans l’année, avec un atelier de poules pondeuses plein air.`],
            ["Décrire mon projet agricole", `**En quelques mots** : productions, zone, échéance, seul·e ou à plusieurs, pratiques, débouchés.

**Mes pratiques** : bio, pâturage tournant, poulaillers mobiles, couverts végétaux… et leurs effets sur l’économie de la ferme.

**Mes ateliers**, avec des ordres de grandeur ; la **transformation** éventuelle et sa part ; la **mise en place** : quoi lancer en année 1, 2, 3.

> Exemple fictif : 600 poules plein air sur 2 ha en poulailler mobile, vente directe ; une transformation (pâtes aux œufs) envisagée en année 3.`],
            ["Chiffrer mon projet", `Une méthode simple, à affiner au fil du temps :

1. **rendements** estimés par production, avec vos sources ;
2. **débouchés** : volume vendu par canal (vente directe, AMAP, magasin, restauration collective) ;
3. **prix** visés par canal, avec vos références ;
4. **chiffre d’affaires** par atelier = volume × prix ;
5. **produit brut** = chiffre d’affaires + aides ;
6. **EBE** par atelier, une fois les charges estimées ;
7. **charge de travail** par activité : production, vente, accueil.

> Exemple fictif : Maurice vise 300 œufs par semaine en circuit court local dès la première année ; ses prix viennent d’échanges avec des producteurs voisins.`],
            ["Lister mes besoins", `Quatre familles de besoins, qui deviendront vos critères de recherche et vos investissements :

- **surfaces** : prairies, cultures, bois ;
- **matériel** par production et par tâche ;
- **cheptel** : race, nombre, âge, approvisionnement ;
- **bâtiments** : stockage, élevage, transformation, existants ou à construire.

> Exemple fictif : 2 ha de prairies avec haies et mare, un poulailler mobile pour 300 poules d’occasion, des clôtures pour les parcours.`],
            ["Financer mon projet", `Pour chaque investissement, la source envisagée : **apport personnel**, **emprunt bancaire**, **prêt solidaire**, **financement participatif**, aides.

Si l’achat du foncier est votre principal obstacle, indiquez votre intérêt pour le **financement FEVE** : FEVE achète la ferme et vous la loue avec option d’achat ; consultez les annonces de la sélection FEVE pour postuler.

> Exemple fictif : 18 000 € à réunir, en prêt solidaire auprès de la Banque Coopérative du Bocage, en épargne citoyenne et en autofinancement.`],
            ["Ma vision : forces, risques, conclusion", `**Mes forces** : expérience, formation, ressources, soutiens.

**Mes risques et points de vigilance** : soyez sincère. Un porteur de projet qui connaît ses risques rassure bien plus qu’un dossier sans risque affiché.

**Pour conclure** : en quelques lignes, pourquoi ce projet, ici, maintenant.

> Fin du parcours : partagez votre dossier avec la guilde FEVE et publiez votre projet comme quête.`],
          ],
        },
      ];
      for (const c of courses) {
        const courseId = await row("courses", `course:${c.key}`, {
          title: c.title, description: c.description, owner_type: c.ownerType, owner_user_id: c.ownerUser,
          owner_guild_id: c.guildId, owner_company_id: c.companyId, level: c.level, is_free: true, is_published: true,
          is_deleted: false, price_currency: "EUR", universe_visibility: "both",
        });
        if (c.territory) await row("course_territories", `course-territory:${c.key}`, { course_id: courseId, territory_id: c.territory, relation_type: "primary", is_primary: true });
        for (const [index, [title, content]] of c.lessons.entries()) {
          await row("lessons", `lesson:${c.key}:${index + 1}`, {
            course_id: courseId, title, content_markdown: content, position: index + 1, is_preview: index === 0,
          });
        }
      }
      // Qui suit quoi : Maurice à mi-parcours, un projet de La Grange qui commence, des citoyens et un investisseur.
      const enrollments: [string, string, string, number][] = [
        ["maurice", "installation", maurice.userId, 50],
        ["couple-dijon", "installation", projectRefs["couple-dijon"].contact.userId, 25],
        ["citoyenne-lea", "soutenir", await did("auth:citoyenne-lea"), 60],
        ["citoyen-karim", "soutenir", await did("auth:citoyen-karim"), 40],
        ["investisseur-paul", "soutenir", await did("auth:investisseur-paul"), 100],
        ["fournil-experimente", "boulangerie", projectRefs["fournil-experimente"].contact.userId, 40],
        ["couple-dijon", "feve-choisir", projectRefs["couple-dijon"].contact.userId, 100],
        ["couple-dijon", "feve-ferme", projectRefs["couple-dijon"].contact.userId, 30],
        ["ecovillage-30", "feve-ferme", projectRefs["ecovillage-30"].contact.userId, 70],
        ["foncier-groupe", "feve-financer", projectRefs["foncier-groupe"].contact.userId, 20],
        ["maurice", "feve-financer", maurice.userId, 80],
        ["maurice", "feve-dossier", maurice.userId, 70],
        ["couple-dijon", "feve-feuille-de-route", projectRefs["couple-dijon"].contact.userId, 40],
        ["ecovillage-30", "feve-dossier", projectRefs["ecovillage-30"].contact.userId, 30],
        ["citoyenne-odile", "feve-feuille-de-route", await did("auth:citoyenne-odile"), 100],
      ];
      for (const [who, course, userId, progress] of enrollments) {
        await row("course_enrollments", `enrollment:${course}:${who}`, {
          course_id: await did(`course:${course}`), user_id: userId, progress_percent: progress,
          completed_at: progress === 100 ? new Date().toISOString() : null,
        });
      }

      const { count, error: countError } = await admin.from("demo_seed_registry").select("id", { count: "exact", head: true }).eq("seed_key", SEED);
      if (countError) throw countError;
      return { seeded: true, retired_rows: retired, registry_count: count ?? 0, maurice_quest_id: mauriceQuest, accounts: accountEmails, demo_matches: 22 };
    }

    const report = parsed.data.action === "purge" ? await purge()
      : parsed.data.action === "reset" ? { purge: await purge(), seed: await seed() }
      : await seed();
    return json(report);
  } catch (error) {
    console.error("[DEMO-FEVE]", error);
    return json({
      error: error instanceof Error ? error.message : "Échec de la démo FEVE",
      details: typeof error === "object" && error && "details" in error ? String(error.details) : undefined,
      hint: typeof error === "object" && error && "hint" in error ? String(error.hint) : undefined,
    }, 500);
  }
});
