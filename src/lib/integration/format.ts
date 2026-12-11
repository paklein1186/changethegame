/**
 * Dossier d'intégration d'un réseau (format ctg-integration/0.1), préparé par l'assistant IA d'une personne
 * et vérifié par elle sur /integrer/<id>. Spécification : docs/integration-reseau.md.
 *
 * Ce module est importé par le connecteur MCP (src/lib/mcp/tools), que le plugin Vite empaquette avec
 * esbuild : imports relatifs seulement, pas d'alias « @/ ».
 */
import { z } from "zod";

export const INTEGRATION_FORMAT = "ctg-integration/0.1";

/** Mêmes valeurs que les besoins saisis à la main (QuestNeedsManager). */
export const NEED_CATEGORY_VALUES = ["GENERAL", "SKILLS", "FUNDING", "TOOLS", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"] as const;
export const ORGANISATION_TYPES = ["reseau_apprenant", "association", "cooperative", "collectif", "entreprise", "autre"] as const;
export const QUEST_STATES = ["en_cours", "ouverte", "idee"] as const;

const source = z.string().trim().max(300).optional()
  .describe("Where this comes from: a document name, page or URL. Every item should cite one.");
// Valeur par défaut nécessaire : esbuild efface l'annotation dans la fonction MCP générée, que Deno vérifie.
const required = (max = 200) => z.string().trim().min(1).max(max);

export const needSchema = z.object({
  titre: required(200).describe("What the project is looking for, in the network's own words."),
  description: z.string().trim().max(2000).optional(),
  categorie: z.enum(NEED_CATEGORY_VALUES).default("GENERAL"),
  source,
});

export const questSchema = z.object({
  titre: required(200),
  description: z.string().trim().max(4000).optional().describe("Taken from the network's documents, never invented."),
  statut: z.enum(QUEST_STATES).default("en_cours"),
  source,
  besoins: z.array(needSchema).max(20).default([]).describe("Needs written in the documents only: the platform suggests the others itself."),
});

export const integrationSchema = z.object({
  format: z.literal(INTEGRATION_FORMAT),
  prepare_par: z.object({
    assistant: z.string().trim().max(60).optional().describe("Name of the AI assistant that prepared the dossier."),
    le: z.string().trim().max(30).optional(),
  }).optional(),
  organisation: z.object({
    nom: required(200),
    type: z.enum(ORGANISATION_TYPES).default("reseau_apprenant"),
    site: z.string().trim().url().max(300).optional(),
    presentation: z.object({ texte: required(4000), source }).optional()
      .describe("A presentation found in the network's own documents or website. Leave it out rather than write one."),
    territoire: z.object({
      nom: z.string().trim().min(1).max(120).optional(),
      code: z.string().trim().max(20).optional().describe("Official code when known: ISO 3166-2 (BE-WNA, FR-BFC) or FR:89206 for a French commune."),
      source,
    }).optional(),
  }),
  quetes: z.array(questSchema).max(30).default([]),
  manquant: z.array(z.string().trim().min(1).max(120)).max(30).default([])
    .describe("What was looked for and not found (logo, budget…). Those fields stay empty on the platform."),
}).passthrough();

export type IntegrationDossier = z.infer<typeof integrationSchema>;
export type IntegrationQuest = z.infer<typeof questSchema>;
export type IntegrationNeed = z.infer<typeof needSchema>;

/** Avancement enregistré dans le brouillon pendant la validation, pour qu'une reprise ne recrée rien. */
export interface IntegrationProgress {
  guild_id?: string;
  territory_linked?: boolean;
  quests?: Record<string, string>;
  needs?: Record<string, string>;
  /** Projets rattachés à une quête ou une guilde existante : « quest|guild:id:statut du lien ». */
  links?: Record<string, string>;
}

/** Lit un brouillon : le dossier validé par le schéma, ou la liste des problèmes. */
export function parseDossier(payload: unknown):
  { ok: true; dossier: IntegrationDossier; progress: IntegrationProgress } | { ok: false; problems: string[] } {
  const raw = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const parsed = integrationSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".") || "dossier"}: ${i.message}`) };
  }
  const progress = (raw._progress && typeof raw._progress === "object" ? raw._progress : {}) as IntegrationProgress;
  return { ok: true, dossier: parsed.data, progress };
}

/** Rôle d'une guilde selon le type d'organisation déclaré. */
export function guildTypeFor(type: IntegrationDossier["organisation"]["type"]): "NETWORK" | "COLLECTIVE" | "GUILD" {
  if (type === "reseau_apprenant") return "NETWORK";
  if (type === "collectif") return "COLLECTIVE";
  return "GUILD";
}

/** Statut d'une quête créée à partir du dossier. */
export function questStatusFor(state: IntegrationQuest["statut"]): "IN_PROGRESS" | "OPEN" | "IDEA" {
  if (state === "idee") return "IDEA";
  if (state === "ouverte") return "OPEN";
  return "IN_PROGRESS";
}

export const INTEGRATION_EXAMPLE = {
  format: INTEGRATION_FORMAT,
  prepare_par: { assistant: "Claude", le: "2026-12-10" },
  organisation: {
    nom: "Réseau apprenant (exemple)",
    type: "reseau_apprenant",
    site: "https://exemple.org",
    presentation: { texte: "Texte repris de la page « Qui sommes-nous » du site.", source: "exemple.org/qui-sommes-nous" },
    territoire: { nom: "Province de Namur", code: "BE-WNA" },
  },
  quetes: [{
    titre: "Jardins-écoles dans 5 communes",
    description: "Résumé repris du rapport d'activité.",
    statut: "en_cours",
    source: "rapport-2026.pdf, p. 4",
    besoins: [{ titre: "Animateur·rice nature, 2 jours par mois", categorie: "SKILLS", source: "note-jardins-ecoles.docx" }],
  }],
  manquant: ["logo", "budget par projet"],
};

/** Ce que l'outil describe_integration_format renvoie à l'assistant. */
export const INTEGRATION_GUIDE = [
  `Format ${INTEGRATION_FORMAT}: a dossier that brings a learning network (or another organisation) onto changethegame.`,
  "You prepare it from the person's own documents, website and notes; the person then reviews it on changethegame, and nothing is created before they validate it.",
  "Rules:",
  "1. Only write what you found. Every presentation, quest and need cites its source (document, page or URL).",
  "2. Never invent filler text, logos or figures. List what you looked for and did not find in `manquant`: those fields stay empty.",
  "3. Quests are the network's projects or learning communities that are active or about to start. Needs are what those projects say they are looking for.",
  "4. Do not include people's personal details. Invitations, places, know-how and meetings come in later versions of the format and are ignored for now.",
  "5. Call find_existing first, with the titles of its projects: if the network, a guild of it, one of its projects or its territory already exists, reuse its exact name and the territory's official code; existing projects are linked, not created again.",
  "6. Then call propose_integration with the dossier and give the person the review link it returns.",
  `Need categories: ${NEED_CATEGORY_VALUES.join(", ")}. Organisation types: ${ORGANISATION_TYPES.join(", ")}. Quest states: ${QUEST_STATES.join(", ")}.`,
].join("\n");
