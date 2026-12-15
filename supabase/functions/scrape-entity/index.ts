import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { extractFavicon, extractImages, isBlockedHost, readSite } from "../_shared/site-reading.ts";
import { authorizeSiteReading } from "../_shared/site-reading-auth.ts";
import { siteReadingDeps } from "../_shared/site-reading-clients.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function inferSector(text: string): string | null {
  const keywords: Record<string, string[]> = {
    "Technology": ["tech", "software", "saas", "ai", "machine learning", "data", "cloud", "digital"],
    "Sustainability": ["sustain", "green", "eco", "environment", "climate", "renewable", "clean energy"],
    "Education": ["education", "learning", "training", "school", "university", "teach", "course"],
    "Health": ["health", "medical", "wellness", "pharma", "biotech", "care"],
    "Finance": ["finance", "fintech", "banking", "invest", "insurance"],
    "Creative Arts": ["art", "design", "creative", "music", "film", "media", "content"],
    "Social Impact": ["non-profit", "nonprofit", "ngo", "social", "community", "charity", "impact"],
    "Agriculture": ["agri", "farm", "food", "organic"],
    "E-Commerce": ["shop", "store", "retail", "ecommerce", "e-commerce", "marketplace"],
  };
  const lower = text.toLowerCase();
  for (const [sector, words] of Object.entries(keywords)) {
    if (words.some(w => lower.includes(w))) return sector;
  }
  return null;
}

function inferTopicKeywords(text: string): string[] {
  const lower = text.toLowerCase();
  const topicMap: [string, string[]][] = [
    ["AI & Machine Learning", ["artificial intelligence", "machine learning", "deep learning", "neural network", "llm", "generative ai"]],
    ["Technology", ["software", "saas", "cloud", "developer", "api", "open source", "devops", "cybersecurity"]],
    ["Sustainability", ["sustainability", "circular economy", "net zero", "carbon", "climate change", "renewable energy", "biodiversity"]],
    ["Education", ["education", "learning", "e-learning", "curriculum", "pedagogy", "training", "mentoring", "bootcamp"]],
    ["Health & Wellbeing", ["health", "wellness", "mental health", "biotech", "medtech", "pharma", "healthcare"]],
    ["Finance & Impact Investing", ["finance", "fintech", "impact investing", "venture capital", "crowdfunding", "defi", "blockchain"]],
    ["Creative Arts", ["art", "design", "music", "film", "photography", "animation", "game", "fashion"]],
    ["Social Impact", ["social impact", "nonprofit", "ngo", "humanitarian", "community development", "social enterprise"]],
    ["Agriculture & Food", ["agriculture", "food", "farming", "agroecology", "food security", "urban farming"]],
    ["Governance & Policy", ["governance", "policy", "regulation", "democracy", "civic", "public sector"]],
    ["Research & Science", ["research", "science", "laboratory", "academic", "innovation", "r&d"]],
    ["Community Building", ["community", "co-op", "cooperative", "collective", "network", "peer-to-peer"]],
    ["Entrepreneurship", ["startup", "entrepreneur", "founder", "accelerator", "incubator", "growth hacking"]],
    ["Media & Communication", ["media", "journalism", "content creation", "podcast", "newsletter", "publishing"]],
    ["Mobility & Urban", ["mobility", "urban", "transportation", "smart city", "logistics", "infrastructure"]],
  ];
  const matches: string[] = [];
  for (const [label, words] of topicMap) {
    if (words.some(w => lower.includes(w))) {
      matches.push(label);
      if (matches.length >= 5) break;
    }
  }
  return matches;
}

function inferTerritoryKeywords(text: string): string[] {
  const lower = text.toLowerCase();
  const regionMap: [string, string[]][] = [
    ["Africa", ["africa", "african", "sub-saharan", "west africa", "east africa", "north africa"]],
    ["Asia", ["asia", "asian", "southeast asia", "south asia", "east asia", "pacific rim"]],
    ["Europe", ["europe", "european", "eu", "eurozone", "western europe", "eastern europe"]],
    ["Latin America", ["latin america", "latam", "south america", "central america", "caribbean"]],
    ["Middle East", ["middle east", "mena", "gulf", "arab world"]],
    ["North America", ["north america", "usa", "united states", "canada", "american"]],
    ["Oceania", ["oceania", "australia", "new zealand", "pacific islands"]],
    ["Global", ["global", "worldwide", "international", "cross-border", "transnational"]],
  ];
  const matches: string[] = [];
  for (const [label, words] of regionMap) {
    if (words.some(w => lower.includes(w))) {
      matches.push(label);
      if (matches.length >= 3) break;
    }
  }
  return matches;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Une personne connectée seulement (jeton vérifié), 30 lectures par heure (PA, 2026-12-14) : la plateforme ne lit
    // pas d'adresse pour un visiteur anonyme.
    const auth = await authorizeSiteReading(req.headers.get("Authorization"), siteReadingDeps());
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, code: auth.code }), {
        status: auth.status, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { url } = await req.json();
    if (!url || typeof url !== "string") {
      return new Response(JSON.stringify({ error: "url is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let parsedUrl: URL;
    try { parsedUrl = new URL(url); } catch {
      return new Response(JSON.stringify({ error: "Invalid URL" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      return new Response(JSON.stringify({ error: "Only HTTP/HTTPS URLs allowed" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (isBlockedHost(parsedUrl.hostname)) {
      return new Response(JSON.stringify({ error: "URL not allowed" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const result = {
      name: null as string | null,
      description: null as string | null,
      logo: null as string | null,
      sector: null as string | null,
      url: url,
      suggestedTopics: [] as string[],
      suggestedTerritories: [] as string[],
      pagesVisited: 1,
      images: [] as string[],
      excerpt: "" as string,
    };

    // La lecture du site (page d'accueil et pages « à propos »…) est partagée avec enrich-actor-company.
    const site = await readSite(url);
    if (!site.ok) {
      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const finalUrl = url;
    result.name = site.name;
    result.description = site.metaDescription;
    if (site.ogImage) {
      try { result.logo = new URL(site.ogImage, finalUrl).href; } catch { result.logo = site.ogImage; }
    } else {
      result.logo = extractFavicon(site.homeHtml, finalUrl);
    }
    result.images = extractImages(site.homeHtml, finalUrl);
    result.pagesVisited = site.pagesVisited;
    // Un extrait du texte du site, pour rédiger une présentation fidèle à ce qu'il dit.
    result.excerpt = site.text.slice(0, 3000);
    const allText = site.text;

    // Sans description assez longue, le premier vrai paragraphe de la page d'accueil.
    if ((!result.description || result.description.length < 40) && site.paragraph) {
      result.description = site.paragraph.slice(0, 300);
    }

    // ── Step 4: Infer metadata from combined corpus ──────────────────────────
    const metaText = [result.name, result.description, site.ogTitle, site.titleTag].filter(Boolean).join(" ");
    result.sector = inferSector(metaText + " " + allText.slice(0, 4000));
    result.suggestedTopics = inferTopicKeywords(allText);
    result.suggestedTerritories = inferTerritoryKeywords(allText);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch {
    return new Response(JSON.stringify({ error: "Failed to scrape" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
