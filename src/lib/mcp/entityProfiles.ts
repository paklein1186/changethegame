/**
 * Fiches que l'assistant d'une personne peut lire et modifier par le MCP (décisions de PA, 2026-12-11) :
 * modification directe, avec les droits de la personne (la base refuse ce que le site refuse), sur la fiche publique
 * seulement. Jamais les soldes, la vérification, la visibilité, les membres ni les rôles ; jamais le nom d'un
 * territoire (référentiel officiel, AGENTS.md). La création de guildes, quêtes et besoins reste un brouillon
 * d'intégration.
 *
 * Ce module est regroupé par esbuild dans la fonction edge générée, qui perd toutes les annotations de type et que
 * Deno vérifie ensuite : chaque paramètre a une valeur par défaut dont le type se déduit, les tables sont lues par
 * `specOf` et les adresses sont des modèles (`{id}`), sans fonction à paramètre annoté (voir supabase.ts).
 */

export const ENTITY_TYPES = ["organisation", "guild", "quest", "territory", "course", "need", "profile"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export interface EntitySpec {
  table: string;
  idColumn: string;
  nameField: string;
  /** Champs modifiables, tous du texte (une adresse pour les `*_url`). */
  fields: string[];
  /** Champs qui ne peuvent pas être vidés. */
  required: string[];
  topics?: { table: string; fk: string };
  territories?: { table: string; fk: string };
  /** Colonnes lues en plus des champs (identifiant, rattachement). */
  extraColumns?: string[];
  /** Adresse de la fiche sur le site : `{colonne}` est remplacé par la valeur lue (`entityPath`). */
  path: string;
}

const LINKS = ["website_url", "linkedin_url", "twitter_url", "instagram_url"];

export const ENTITY_SPECS: Record<EntityType, EntitySpec> = {
  organisation: {
    table: "companies", idColumn: "id", nameField: "name",
    fields: ["name", "description", "mission_statement", "sector", "logo_url", "banner_url", ...LINKS],
    required: ["name"],
    topics: { table: "company_topics", fk: "company_id" },
    territories: { table: "company_territories", fk: "company_id" },
    path: "/companies/{id}",
  },
  guild: {
    table: "guilds", idColumn: "id", nameField: "name",
    fields: ["name", "description", "logo_url", "banner_url", ...LINKS],
    required: ["name"],
    topics: { table: "guild_topics", fk: "guild_id" },
    territories: { table: "guild_territories", fk: "guild_id" },
    path: "/guilds/{id}",
  },
  quest: {
    table: "quests", idColumn: "id", nameField: "title",
    fields: ["title", "description", "cover_image_url", "website_url"],
    required: ["title"],
    topics: { table: "quest_topics", fk: "quest_id" },
    territories: { table: "quest_territories", fk: "quest_id" },
    path: "/quests/{id}",
  },
  territory: {
    table: "territories", idColumn: "id", nameField: "name",
    fields: ["summary"],
    required: [],
    path: "/territories/{id}",
  },
  course: {
    table: "courses", idColumn: "id", nameField: "title",
    fields: ["title", "description", "cover_image_url", "level"],
    required: ["title", "level"],
    topics: { table: "course_topics", fk: "course_id" },
    territories: { table: "course_territories", fk: "course_id" },
    path: "/courses/{id}",
  },
  need: {
    table: "quest_needs", idColumn: "id", nameField: "title",
    fields: ["title", "description", "category"],
    required: ["title"],
    extraColumns: ["quest_id", "status"],
    path: "/quests/{quest_id}?tab=work",
  },
  profile: {
    table: "profiles", idColumn: "user_id", nameField: "name",
    fields: ["name", "headline", "bio", "location", "avatar_url", ...LINKS],
    required: ["name"],
    // Les territoires et thèmes d'une personne : sans eux, l'assistant concluait qu'un territoire choisi dans les
    // réglages manquait au profil (Joigny, 2026-12-13).
    topics: { table: "user_topics", fk: "user_id" },
    territories: { table: "user_territories", fk: "user_id" },
    path: "/users/{user_id}",
  },
};

export const SITE = "https://changethegame.xyz";

/** La description d'un type de fiche. */
export function specOf(type: EntityType = "organisation"): EntitySpec {
  return Object(ENTITY_SPECS)[type];
}

/** Adresse complète de la fiche sur le site. */
export function entityPath(type: EntityType = "organisation", row: Record<string, unknown> = Object({})): string {
  return SITE + String(specOf(type).path).replace(/\{(\w+)\}/g, (_match, column) => String(row[column] ?? ""));
}

/**
 * Colonnes lues pour une fiche, jamais `*` : certaines colonnes sont fermées (l'e-mail d'un profil), et un `*`
 * faisait refuser toute la lecture (« permission denied for table profiles », 2026-12-13).
 */
export function entityColumns(type: EntityType = "organisation"): string {
  const spec = specOf(type);
  return [...new Set([spec.idColumn, "id", spec.nameField, ...spec.fields, ...(spec.extraColumns ?? [])])].join(", ");
}

/**
 * Les seules colonnes de la fiche, prises dans une ligne lue en entier : un `select` aux colonnes calculées fait
 * diverger les types de supabase-js dans la fonction générée.
 */
export function pickColumns(type: EntityType = "organisation", row: Record<string, unknown> = Object({})): Record<string, unknown> {
  const picked: Record<string, unknown> = Object({});
  for (const column of entityColumns(type).split(", ")) if (column in row) picked[column] = row[column];
  return picked;
}

const MAX_LENGTH = 10_000;
// Texte de remplissage et images générées : ils seraient recopiés dans chaque carte, recherche et flux (AGENTS.md).
const FILLER = /(en cours de compl[ée]tion|fiche en cours|lorem ipsum|à compléter|a completer|to be completed|coming soon|placeholder)/i;
export const GENERATED_IMAGE = /(dicebear|ui-avatars\.com|robohash|placehold|via\.placeholder)/i;

/** Ce qui ne va pas dans une valeur proposée, ou null si elle est acceptable. */
export function valueProblem(field: string = "", value: unknown = Object(null)): string | null {
  if (value === null) return null;
  if (typeof value !== "string") return `${field} must be text or null`;
  if (value.length > MAX_LENGTH) return `${field} is longer than ${MAX_LENGTH} characters`;
  if (FILLER.test(value)) return `${field} looks like placeholder text: leave it empty rather than filling it`;
  if (field.endsWith("_url")) {
    if (!/^https:\/\/[^\s]+$/i.test(value)) return `${field} must be an https:// address`;
    if (GENERATED_IMAGE.test(value)) return `${field} points to a generated image: leave it empty rather than filling it`;
  }
  return null;
}

/**
 * Sépare les changements demandés : ceux que la fiche accepte (une chaîne vide devient null), et ceux qu'elle refuse,
 * avec la raison.
 */
export function pickPatch(type: EntityType = "organisation", changes: Record<string, unknown> = Object({})) {
  const spec = specOf(type);
  const patch: Record<string, string | null> = Object({});
  const rejected = new Array<string>();
  for (const [field, raw] of Object.entries(changes ?? {})) {
    if (!spec.fields.includes(field)) {
      rejected.push(`${field}: not editable here (editable: ${spec.fields.join(", ")})`);
      continue;
    }
    const value = typeof raw === "string" ? (raw.trim() === "" ? null : raw.trim()) : raw;
    if (value === null && spec.required.includes(field)) {
      rejected.push(`${field}: cannot be empty`);
      continue;
    }
    const problem = valueProblem(field, value);
    if (problem) { rejected.push(problem); continue; }
    patch[field] = value as string | null;
  }
  return { patch, rejected };
}
