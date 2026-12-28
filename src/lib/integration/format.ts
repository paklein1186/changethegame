/**
 * Dossier d'intégration d'un réseau (format ctg-integration/0.1), préparé par l'assistant IA d'une personne
 * et vérifié par elle sur /integrer/<id>. Spécification : docs/integration-reseau.md.
 *
 * Ce module est importé par le connecteur MCP (src/lib/mcp/tools), que le plugin Vite empaquette avec
 * esbuild : imports relatifs seulement, pas d'alias « @/ ».
 */
import { z } from "zod";
import { GENERATED_IMAGE } from "../mcp/entityProfiles";
import { METHODOLOGY_DEFINITION } from "../methodologyDefinition";

export const INTEGRATION_FORMAT = "ctg-integration/0.1";

/** Mêmes valeurs que les besoins saisis à la main (QuestNeedsManager). */
export const NEED_CATEGORY_VALUES = ["GENERAL", "SKILLS", "FUNDING", "TOOLS", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"] as const;
export const ORGANISATION_TYPES = ["reseau_apprenant", "association", "cooperative", "collectif", "lieu", "entreprise", "banque_finance", "fondation", "collectivite", "autre"] as const;
/** Qui porte le dossier sur changethegame (décision de PA du 2026-12-12) : guilde, organisation ou les deux. */
export const PORTEURS = ["guilde", "organisation", "les_deux"] as const;
export type Porteur = (typeof PORTEURS)[number];
/** Forme d'un projet du dossier : une quête (mission à objectif précis), ou un collectif ou un lieu, qui sont des guildes. */
export const PROJECT_FORMS = ["quete", "collectif", "lieu"] as const;
/** Rôle d'un acteur extérieur auprès des projets du dossier. */
export const ACTOR_ROLES = ["financeur", "partenaire", "sponsor", "lieu"] as const;
export const QUEST_STATES = ["en_cours", "ouverte", "idee"] as const;
// Listes écrites dans z.enum même : esbuild efface « as const » dans la fonction MCP générée, que Deno vérifie.
/**
 * Nature d'une quête (quests.quest_nature) : projet, mission ponctuelle, ou méthodologie (METHODOLOGY_DEFINITION),
 * jamais par défaut (décision de PA, 2026-12-14). Une méthodologie listée ici devient une quête « Méthodologie »,
 * que Formations affiche et que convert_methodology_quests peut reprendre en fiche : le format ne crée pas de fiche.
 */
const natureEnum = z.enum(["projet", "mission", "methode"]);
export const QUEST_NATURES = natureEnum.options;
export const MAX_THEMES = 5;
/** Ce qui fait qu'un projet a sa place sur changethegame (consigne de PA, 2026-12-12). */
const dimensionEnum = z.enum([
  "territorial", "impact_social", "impact_environnemental", "communaute", "cooperation", "multi_acteurs", "contributif",
]);
export const PROJECT_DIMENSIONS = dimensionEnum.options;

const source = z.string().trim().max(300).optional()
  .describe("Where this comes from: a document name, page or URL. Every item should cite one.");
// Une image publiée par le réseau lui-même (logo, photo de projet) : adresse https directe, jamais générée.
const image = z.object({
  url: z.string().trim().max(1000)
    .regex(/^https:\/\/\S+$/i, "must be a direct https:// image address")
    .refine((u) => !GENERATED_IMAGE.test(u), "points to a generated image: leave it out and list it in `manquant`"),
  source,
}).optional();

// Un profil sur un réseau social, à l'adresse du réseau lui-même.
const social = (hosts = [""]) => z.string().trim().max(300)
  .regex(new RegExp(`^https://([a-z0-9-]+\\.)?(${hosts.map((h) => h.replace(/\./g, "\\.")).join("|")})/\\S+$`, "i"),
    `must be an https:// address on ${hosts.join(" or ")}`)
  .optional();
// Thèmes du catalogue de la plateforme (topics.slug), donnés par describe_integration_format.
const themes = z.array(z.string().trim().min(1).max(60)).max(MAX_THEMES).default([])
  .describe(`Up to ${MAX_THEMES} theme slugs from the catalogue returned by describe_integration_format, chosen from what the documents say. Unknown slugs are ignored.`);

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
  forme: z.enum(["quete", "collectif", "lieu"]).default("quete")
    .describe("quete: a mission with a precise, actionable objective; collectif: a group or network of its own (becomes a guild); lieu: a place (garden, third place, farm), which is never a quest by itself (becomes a place guild, unticked by default)."),
  objectif: z.string().trim().max(300).optional()
    .describe("For a quete: what will be done or obtained, concrete and checkable (e.g. « Recruter 40 coopérateurs d'ici juin »), taken from the documents. A quete without one is left unticked on the review page."),
  echeance: z.string().trim().max(60).optional().describe("Deadline or period when the documents give one (e.g. « juin 2027 »)."),
  description: z.string().trim().max(4000).optional().describe("Taken from the network's documents, never invented."),
  statut: z.enum(QUEST_STATES).default("en_cours"),
  nature: natureEnum.default("projet")
    .describe("projet (the default): an ongoing project, programme, learning series, research, service offer or community; mission: a bounded task with a deliverable; methode: only for a methodology as defined in rule 2e of describe_integration_format, never for a project, an offer, a training or a research programme."),
  thematiques: themes,
  dimensions: z.array(dimensionEnum).max(7).default([])
    .describe("What the documents show about this project: territorial, social or environmental impact, a community, cooperation, several actors, a contributive way of working."),
  vitrine: z.object({
    raison: required(300).describe("In one or two sentences, what others could learn from it or why it deserves to be shown, taken from the documents."),
    source,
  }).optional().describe("Only for a project that deserves a showcase or could inspire other territories."),
  image: image.describe("A picture the network itself published for this project (main photo or og:image of the project page), with that page as source. Leave it out rather than use a stock or generated picture."),
  source,
  besoins: z.array(needSchema).max(20).default([]).describe("Needs written in the documents only: the platform suggests the others itself."),
});

export const actorSchema = z.object({
  nom: required(200),
  role: z.enum(["financeur", "partenaire", "sponsor", "lieu"]).default("partenaire"),
  site: z.string().trim().url().max(300).optional(),
  projets: z.array(z.string().trim().min(1).max(200)).max(30).default([]).describe("Titles of the dossier's quests this actor supports."),
  source,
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
    porteur: z.enum(["guilde", "organisation", "les_deux"]).optional()
      .describe("guilde: a network or collective that runs meetings and gatherings with its members; organisation: a legal structure that gives visibility, partnerships or funding (a company, a bank, a foundation, a local authority); les_deux: a structure that also hosts a community. The person confirms on the review page."),
    site: z.string().trim().url().max(300).optional(),
    reseaux: z.object({
      linkedin: social(["linkedin.com"]),
      instagram: social(["instagram.com"]),
      x: social(["x.com", "twitter.com"]),
      source,
    }).optional().describe("The organisation's own profiles, as linked from its website (footer, contact page). Never a person's profile."),
    thematiques: themes,
    logo: image.describe("The organisation's own logo as published on its website (header logo or og:image of the home page), with that page as source. Never a generated or stock image."),
    presentation: z.object({ texte: required(4000), source }).optional()
      .describe("A presentation found in the network's own documents or website. Leave it out rather than write one."),
    territoire: z.object({
      nom: z.string().trim().min(1).max(120).optional(),
      code: z.string().trim().max(20).optional().describe("Official code when known: ISO 3166-2 (BE-WNA, FR-BFC) or FR:89206 for a French commune."),
      source,
    }).optional(),
  }),
  quetes: z.array(questSchema).max(30).default([]),
  acteurs: z.array(actorSchema).max(30).default([])
    .describe("Outside actors of the projects (funders such as an ethical bank, partners, sponsors, places): those already on changethegame are linked to the projects once they agree. For the others, if the person keeps them, a public page with no manager is created when they validate, which the organisation can claim; the person also gets an invitation to send."),
  a_reprendre: z.boolean().optional()
    .describe("Only when the person is a platform admin who brings in a network on someone else's behalf and asked for it: the guilds this dossier creates are held for Pi until someone from the network claims them. The review page preselects it; others never see it."),
  manquant: z.array(z.string().trim().min(1).max(120)).max(30).default([])
    .describe("What was looked for and not found (logo, budget…). Those fields stay empty on the platform."),
}).passthrough();

export type IntegrationDossier = z.infer<typeof integrationSchema>;
export type IntegrationQuest = z.infer<typeof questSchema>;
export type IntegrationNeed = z.infer<typeof needSchema>;
export type IntegrationActor = z.infer<typeof actorSchema>;

/** Avancement enregistré dans le brouillon pendant la validation, pour qu'une reprise ne recrée rien. */
export interface IntegrationProgress {
  guild_id?: string;
  territory_linked?: boolean;
  quests?: Record<string, string>;
  needs?: Record<string, string>;
  /** Projets rattachés à une quête ou une guilde existante : « quest|guild:id:statut du lien ». */
  links?: Record<string, string>;
  /** Organisation porteuse créée ou reprise, et son lien avec la guilde quand le porteur est « les deux ». */
  company_id?: string;
  holder_link?: string;
  /** Projets devenus guildes (collectifs et lieux), par index du projet. */
  guilds?: Record<string, string>;
  /** Acteurs reliés : « index acteur.index projet » → statut du lien. */
  actor_links?: Record<string, string>;
  /** Fiches créées (sans gestionnaire) pour les acteurs cochés qui n'en avaient pas, par index de l'acteur. */
  actor_companies?: Record<string, string>;
  /** Champs de la guilde ou de l'organisation existantes mis à jour à partir du dossier. */
  guild_updated?: string[];
  company_updated?: string[];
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

/** Le porteur proposé : celui que l'assistant a indiqué, sinon d'après le type (une banque n'est pas une guilde). */
export function porteurFor(org: Pick<IntegrationDossier["organisation"], "type" | "porteur">): Porteur {
  if (org.porteur) return org.porteur;
  if (["entreprise", "banque_finance", "fondation", "collectivite"].includes(org.type)) return "organisation";
  if (org.type === "cooperative") return "les_deux";
  return "guilde";
}

/** Une quête se crée cochée seulement si elle a un objectif : un projet sans objectif n'est pas actionnable. */
export function questReady(q: Pick<IntegrationQuest, "forme" | "objectif">): boolean {
  return q.forme === "quete" && !!q.objectif?.trim();
}

/** La description d'une quête créée : l'objectif et l'échéance d'abord, puis le texte repris des documents. */
export function questText(q: Pick<IntegrationQuest, "objectif" | "echeance">, description = ""): string {
  const head = [q.objectif?.trim() ? `Objectif : ${q.objectif.trim()}` : "", q.echeance?.trim() ? `Échéance : ${q.echeance.trim()}` : ""].filter(Boolean).join("\n");
  return [head, description.trim()].filter(Boolean).join("\n\n");
}

/** companies.org_type d'une organisation porteuse. */
export function companyTypeFor(type: IntegrationDossier["organisation"]["type"]): string {
  const map: Record<string, string> = {
    entreprise: "corporation", banque_finance: "corporation", fondation: "foundation", collectivite: "public_sector",
    cooperative: "cooperative", association: "ngo",
  };
  return map[type] ?? "other";
}

/** quests.quest_nature d'un projet du dossier. */
export function questNatureFor(nature: IntegrationQuest["nature"]): "PROJECT" | "MISSION" | "METHODOLOGY" {
  if (nature === "mission") return "MISSION";
  if (nature === "methode") return "METHODOLOGY";
  return "PROJECT";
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
    porteur: "guilde",
    site: "https://exemple.org",
    logo: { url: "https://exemple.org/images/logo.png", source: "exemple.org (en-tête du site)" },
    reseaux: { linkedin: "https://www.linkedin.com/company/exemple", instagram: "https://www.instagram.com/exemple", source: "exemple.org (pied de page)" },
    thematiques: ["land-regeneration", "transformative-education"],
    presentation: { texte: "Texte repris de la page « Qui sommes-nous » du site.", source: "exemple.org/qui-sommes-nous" },
    territoire: { nom: "Province de Namur", code: "BE-WNA" },
  },
  quetes: [{
    titre: "Ouvrir un jardin-école dans 5 communes",
    forme: "quete",
    objectif: "Un jardin-école ouvert dans chacune des 5 communes partenaires, avec un maraîcher référent",
    echeance: "juin 2027",
    description: "Résumé repris du rapport d'activité.",
    statut: "en_cours",
    nature: "projet",
    thematiques: ["land-regeneration"],
    dimensions: ["territorial", "impact_environnemental", "communaute", "multi_acteurs"],
    vitrine: { raison: "Cinq communes, leurs écoles et des maraîchers partagent un même jardin-école : la méthode est décrite pour être reprise.", source: "rapport-2026.pdf, p. 6" },
    image: { url: "https://exemple.org/images/jardins-ecoles.jpg", source: "exemple.org/projets/jardins-ecoles" },
    source: "rapport-2026.pdf, p. 4",
    besoins: [{ titre: "Animateur·rice nature, 2 jours par mois", categorie: "SKILLS", source: "note-jardins-ecoles.docx" }],
  }],
  acteurs: [{ nom: "Banque éthique (exemple)", role: "financeur", projets: ["Ouvrir un jardin-école dans 5 communes"], source: "rapport-2026.pdf, p. 9" }],
  manquant: ["budget par projet"],
};

/** Ce que l'outil describe_integration_format renvoie à l'assistant. */
export const INTEGRATION_GUIDE = [
  `Format ${INTEGRATION_FORMAT}: a dossier that brings a learning network (or another organisation) onto changethegame.`,
  "You prepare it from the person's own documents, website and notes; the person then reviews it on changethegame, and nothing is created before they validate it.",
  "Rules:",
  "0. Start from what the person and you already know, not from the website: your conversations and memory with them, their project files, notes, documents and knowledge base. These usually say what a website does not: the precise scope of each project, its deliverables, expected outcomes, deadlines, who is involved and what is really missing. Prefer them whenever they are more precise; use public websites to confirm names, addresses, logos and pictures, and to fill gaps. A dossier built only from a website is rarely mobilising: say so in `manquant` and ask the person what each project will deliver.",
  "1. Only write what you found. Every presentation, quest and need cites its source: a document's name, a page or URL, or « conversation » for what the person told you. From private sources, keep only what the network would show publicly (no personal details, no figures they keep internal).",
  "2. Never invent filler text, logos or figures. List what you looked for and did not find in `manquant`: those fields stay empty.",
  "2b. Images: look for the organisation's logo (site header, or the home page's og:image) and, for each project, the picture its own page publishes (main photo or og:image). Give `organisation.logo` and each quest's `image` as a direct https address of that image file, with the page as `source`. Never a generated, stock or AI image, never a picture of an identifiable person without the network's say; if you find none, leave it out and add it to `manquant`. The person ticks each image before it is used.",
  "2c. Social media: give the organisation's own LinkedIn, Instagram and X pages in `organisation.reseaux`, as its website links them. Never a person's profile.",
  "2d. Categories: pick up to 5 themes for the organisation and for each project from the catalogue `themes` returned by this tool (use the slug), only where the documents support it. Give each project its `nature` (projet, mission or methode, see 2e).",
  `2e. Methodologies: ${METHODOLOGY_DEFINITION} Use nature methode only for such a method, never by default: a programme, an offer or a training that applies a method stays projet or mission. A methodology belongs on changethegame as a Methodology card (/methodologies), not as a project: call search_methodologies first, and if it is already there, leave it out of the dossier and tell the person they can declare that they practise it (declare_my_practice). This format cannot create a Methodology card yet: a methodology that is not there yet goes in \`quetes\` with nature methode (listed under Formations, and the platform can turn it into a card), and tell the person they can also describe it directly on /methodologies.`,
  "3. Who carries it (`organisation.porteur`): guilde for a network or collective that gathers members (meetings, events); organisation for a legal structure that gives visibility, partnerships or funding (company, ethical bank, foundation, local authority: never a guild); les_deux for a structure that also hosts a community. Set `type` accordingly (banque_finance for a bank or a funder).",
  "3b. Quests are precise missions: something to do or obtain, with an actionable `objectif` (« Recruter 40 coopérateurs d'ici juin », « Ouvrir un jardin-école dans 5 communes ») and an `echeance` when the documents give one. A place (garden, third place, farm) or an ongoing activity without a goal is not a quest: give it `forme: lieu` (or `collectif` for a group of its own), and turn into quests only the concrete missions the documents describe there. Focus on territorial projects or projects with a social or environmental impact, that involve a community, cooperation or several actors, that work in a contributive way, and that deserve a showcase; say which apply in `dimensions`, add `vitrine` with the reason when one deserves to be shown. Leave out internal or purely administrative projects. Needs are what those missions say they are looking for.",
  "3c. Outside actors (funders, partners, sponsors, places) go in `acteurs`, with the titles of the quests they support. Never as a quest or as the organisation.",
  "4. Do not include people's personal details. Invitations, know-how and meetings come in later versions of the format and are ignored for now.",
  "5. Call find_existing first, with the titles of its projects: if the network, a guild of it, one of its projects or its territory already exists, reuse its exact name and the territory's official code; existing projects are linked, not created again.",
  "6. Then call propose_integration with the dossier and give the person the review link it returns.",
  "7. A platform admin who brings in a network they do not run themselves (to be taken over by its members later) can ask for `a_reprendre: true`: the guilds created are held for Pi, stay out of the admin's home, and the network claims them. Set it only when the person asks.",
  `Need categories: ${NEED_CATEGORY_VALUES.join(", ")}. Organisation types: ${ORGANISATION_TYPES.join(", ")}. Carriers: ${PORTEURS.join(", ")}. Project forms: ${PROJECT_FORMS.join(", ")}. Actor roles: ${ACTOR_ROLES.join(", ")}. Quest states: ${QUEST_STATES.join(", ")}.`,
].join("\n");
