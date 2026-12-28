import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Ce qu'on peut traduire, et où relire le texte (PA, 2026-12-28). Le texte n'est jamais pris de la requête : il est
// relu avec les droits de l'appelant, donc on ne traduit que ce qu'on voit, et personne ne peut faire afficher à tous
// une fausse « traduction ». Une traduction déjà en cache est rendue telle quelle ; la base l'efface quand le texte
// d'origine change (clear_content_translations).
const SOURCES: Record<string, { table: string; key: string[]; fields: string[] }> = {
  QUEST: { table: "quests", key: ["id"], fields: ["title", "description", "ai_summary"] },
  QUEST_NEED: { table: "quest_needs", key: ["id"], fields: ["title", "description"] },
  GUILD: { table: "guilds", key: ["id"], fields: ["name", "description"] },
  COMPANY: { table: "companies", key: ["id"], fields: ["name", "description"] },
  PROFILE: { table: "profiles_public", key: ["user_id", "id"], fields: ["bio"] },
  FEED_POST: { table: "feed_posts", key: ["id"], fields: ["content"] },
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 20_000;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Auth check
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAuth = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { entityType, entityId, fieldName, targetLanguage, audienceUserIds } = await req.json();
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    if (!targetLanguage || !entityType || !entityId || !fieldName) return reply({ error: "Missing required fields" }, 400);
    const source = SOURCES[String(entityType)];
    if (!source || !source.fields.includes(String(fieldName)) || !UUID.test(String(entityId))) {
      return reply({ error: "Not translatable" }, 400);
    }
    const lang = String(targetLanguage).slice(0, 2).toLowerCase();
    if (!/^[a-z]{2}$/.test(lang)) return reply({ error: "Unsupported language" }, 400);

    const adminClient = createClient(supabaseUrl, supabaseKey);

    // Déjà traduit : rien à refaire (et rien à payer).
    const { data: cachedRow } = await adminClient.from("content_translations").select("translated_text")
      .eq("entity_type", entityType).eq("entity_id", entityId).eq("field_name", fieldName).eq("language_code", lang).maybeSingle();
    if (cachedRow?.translated_text) return reply({ translatedText: cachedRow.translated_text, language: lang, priorityLanguages: [] });

    // Le texte d'origine, relu avec les droits de la personne.
    let text: string | null = null;
    for (const key of source.key) {
      const { data: row, error } = await supabaseAuth.from(source.table).select(String(fieldName)).eq(key, entityId).maybeSingle();
      if (!error && row) { text = (row as unknown as Record<string, unknown>)[String(fieldName)] as string | null; break; }
    }
    if (typeof text !== "string" || !text.trim()) return reply({ error: "Not found" }, 404);
    text = text.slice(0, MAX_TEXT);

    // If audienceUserIds provided, determine priority languages from their spoken languages
    let priorityLanguages: string[] = [];
    if (audienceUserIds && Array.isArray(audienceUserIds) && audienceUserIds.length > 0) {
      const { data: spokenRows } = await adminClient
        .from("user_spoken_languages")
        .select("language_code")
        .in("user_id", audienceUserIds);
      const codes = new Set((spokenRows ?? []).map((r: any) => r.language_code));
      codes.add("en");
      codes.add("fr");
      priorityLanguages = Array.from(codes);
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      return new Response(JSON.stringify({ error: "Translation service not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LANG_NAMES: Record<string, string> = {
      en: "English",
      fr: "French",
      es: "Spanish",
      sv: "Swedish",
      de: "German",
      it: "Italian",
      pt: "Portuguese",
      nl: "Dutch",
    };

    const targetLangName = LANG_NAMES[lang] || lang;

    const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-lite",
        messages: [
          {
            role: "system",
            content: `You are a professional translator. Translate the following text to ${targetLangName}. Return ONLY the translated text, nothing else. Preserve any markdown formatting. Keep proper nouns, brand names, and technical terms unchanged. CRITICAL: Preserve all @mention tokens exactly as they appear. They follow the format @[Name](type:id) — do NOT modify, translate, or remove these tokens. Copy them verbatim into the translated output.`,
          },
          { role: "user", content: text },
        ],
      }),
    });

    if (!aiResponse.ok) {
      const status = aiResponse.status;
      if (status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (status === 402) {
        return new Response(JSON.stringify({ error: "Translation service credits depleted." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.error("AI gateway error:", status, await aiResponse.text());
      return new Response(JSON.stringify({ error: "Translation failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiData = await aiResponse.json();
    const translatedText = aiData.choices?.[0]?.message?.content?.trim();

    if (!translatedText) {
      return new Response(JSON.stringify({ error: "No translation returned" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Store in DB using service role (adminClient already created above)
    const { error: upsertError } = await adminClient
      .from("content_translations")
      .upsert(
        {
          entity_type: entityType,
          entity_id: entityId,
          field_name: fieldName,
          language_code: lang,
          translated_text: translatedText,
          translated_by: "AI",
          auto_generated: true,
        },
        { onConflict: "entity_type,entity_id,field_name,language_code" }
      );

    if (upsertError) {
      console.error("DB upsert error:", upsertError);
      return new Response(JSON.stringify({ error: "Failed to store translation" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({ translatedText, language: lang, priorityLanguages }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("translate-content error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
