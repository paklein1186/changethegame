/**
 * Méthodologies proposées par l'assistant (PA, 2026-12-14 : « Permettre également de créer de nouvelles méthodologies et
 * ajouter ça au MCP »). L'outil MCP `propose_methodology` dépose une proposition (`propose_methodologies`, type
 * « methodologie » de assistant_proposals) ; la personne la valide dans « Mon espace › Mon assistant », ce qui appelle
 * `create_methodology` (ou `create_variant`) avec ses propres droits. Migration : 20270118140000_methodology_proposals.sql.
 *
 * Le MCP empaquette ce module avec esbuild, qui efface les annotations de type : les paramètres gardent une valeur par
 * défaut typée (voir assistantProposals.ts). Pas d'import du client du navigateur : le client est passé.
 */

// JSON.parse rend un any, comme le client Supabase : sert de valeur par défaut aux paramètres.
const ANY = (): any => JSON.parse("null");

export const METHODOLOGY_LICENSE = "CC BY-SA 4.0";

export interface MethodologyProposalPayload {
  title: string;
  summary?: string;
  description?: string;
  license?: string;
  topic_ids?: string[];
  facets?: { kind: string; code: string }[];
  audiences?: string[];
  publisher_type?: "GUILD" | "COMPANY";
  publisher_id?: string;
  publisher_name?: string;
  variant_of?: string;
  variant_of_slug?: string;
  variant_of_title?: string;
  /** Langue des textes proposés : la fiche est écrite dans cette langue (20270118100000). */
  language?: "fr" | "en";
  /** Écrite à la validation : l'adresse de la fiche créée. */
  slug?: string;
}

/** Comparaison de noms sans casse, accents ni ponctuation (comme methodology_slugify dans la base). */
export function normalizeName(value: string = ""): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Les maisons (thèmes du site) nommées par l'assistant, par nom, adresse (slug) ou id. Rend les ids trouvés (8 au plus,
 * comme la fiche) et les noms inconnus, pour les lui dire plutôt que de les perdre en silence.
 */
// Les valeurs par défaut gardent leur type une fois les annotations effacées (tableaux vides typés).
export function resolveThemes(
  names: string[] = [""].slice(1),
  topics: { id: string; name: string; slug?: string | null }[] = [{ id: "", name: "", slug: "" }].slice(1),
): { ids: string[]; unknown: string[] } {
  const ids = [""].slice(1);
  const unknown = [""].slice(1);
  for (const raw of names ?? []) {
    const key = normalizeName(String(raw ?? ""));
    if (!key) continue;
    const found = (topics ?? []).find((t) => t.id === String(raw).trim() || normalizeName(t.name) === key || normalizeName(t.slug ?? "") === key);
    if (!found) unknown.push(String(raw).trim());
    else if (!ids.includes(found.id)) ids.push(found.id);
  }
  return { ids: ids.slice(0, 8), unknown };
}

/** Les arguments de create_methodology pour une proposition (la base revérifie tout avec les droits de la personne). */
export function methodologyCreateArgs(p: MethodologyProposalPayload = ANY()): Record<string, unknown> {
  return {
    p_title: p.title.trim(),
    p_summary: p.summary?.trim() || null,
    p_description: p.description?.trim() || null,
    p_license: p.license?.trim() || METHODOLOGY_LICENSE,
    p_topic_ids: p.topic_ids ?? [],
    p_facets: p.facets ?? [],
    p_audiences: p.audiences ?? [],
    p_publisher_guild_id: p.publisher_type === "GUILD" ? p.publisher_id ?? null : null,
    p_publisher_company_id: p.publisher_type === "COMPANY" ? p.publisher_id ?? null : null,
    p_language: p.language ?? null,
  };
}

/** Une variante proposée complète-t-elle la fiche reprise de l'original (texte, maisons, facettes, publics) ? */
export function variantNeedsUpdate(p: MethodologyProposalPayload = ANY()): boolean {
  return !!(p.description?.trim() || p.topic_ids?.length || p.facets?.length || p.audiences?.length);
}

/**
 * La fiche d'une variante après création, complétée par la proposition : ce que la proposition porte remplace ce qui a
 * été repris de l'original, le reste est gardé (update_methodology réécrit toute la fiche). Le texte s'écrit dans la
 * langue de la proposition (sinon la langue d'origine de la fiche, 20270118100000) : on y reprend le texte de cette
 * langue, jamais celui de l'autre, qu'on enregistrerait sous la mauvaise étiquette. La licence n'est pas envoyée : une
 * variante garde celle de l'original.
 */
export function variantUpdateArgs(
  variant: {
    id: string; current_version: number; source_language?: string | null; cover_image_url: string | null; audiences: string[] | null;
    summary_i18n?: Record<string, string> | null; description_i18n?: Record<string, string> | null;
  } = ANY(),
  topicIds: string[] = ANY(),
  facets: { kind: string; code: string }[] = ANY(),
  p: MethodologyProposalPayload = ANY(),
): Record<string, unknown> {
  const lang = p.language ?? (variant.source_language === "en" ? "en" : "fr");
  return {
    p_methodology_id: variant.id,
    p_expected_version: variant.current_version,
    p_language: lang,
    p_title: p.title.trim(),
    p_summary: p.summary?.trim() || variant.summary_i18n?.[lang] || null,
    p_description: p.description?.trim() || variant.description_i18n?.[lang] || null,
    p_cover_image_url: variant.cover_image_url,
    p_license: null,
    p_topic_ids: p.topic_ids?.length ? p.topic_ids : topicIds ?? [],
    p_facets: p.facets?.length ? p.facets : facets ?? [],
    p_audiences: p.audiences?.length ? p.audiences : variant.audiences ?? [],
    p_note: "Complétée à partir de la proposition de l'assistant",
  };
}

/**
 * Crée la méthodologie proposée avec les droits de la personne (client authentifié) : create_methodology, ou
 * create_variant puis update_methodology pour une variante qui apporte plus qu'un titre et un résumé.
 * Rend { id, slug }. Lève si la base refuse : rien n'est marqué créé dans ce cas.
 */
export async function createProposedMethodology(client: any = ANY(), p: MethodologyProposalPayload = ANY()): Promise<{ id: string; slug: string }> {
  if (!p.variant_of) {
    const { data, error } = await client.rpc("create_methodology", methodologyCreateArgs(p));
    if (error) throw error;
    return { id: String(data.id), slug: String(data.slug) };
  }
  const publisher = methodologyCreateArgs(p);
  const { data, error } = await client.rpc("create_variant", {
    p_parent_id: p.variant_of, p_title: p.title.trim(), p_summary: p.summary?.trim() || null, p_language: p.language ?? null,
    p_publisher_guild_id: publisher.p_publisher_guild_id, p_publisher_company_id: publisher.p_publisher_company_id,
  });
  if (error) throw error;
  const created = { id: String(data.id), slug: String(data.slug) };
  if (!variantNeedsUpdate(p)) return created;
  const [card, topics, facets] = await Promise.all([
    client.from("methodologies").select("id, current_version, source_language, summary_i18n, description_i18n, cover_image_url, audiences").eq("id", created.id).single(),
    client.from("methodology_topics").select("topic_id").eq("methodology_id", created.id),
    client.from("methodology_facet_values").select("kind, code").eq("methodology_id", created.id),
  ]);
  if (card.error) throw card.error;
  const topicIds = Array.from(topics.data ?? [], (r) => String(Object(r).topic_id));
  const facetValues = Array.from(facets.data ?? [], (r) => ({ kind: String(Object(r).kind), code: String(Object(r).code) }));
  const updated = await client.rpc("update_methodology", variantUpdateArgs(card.data, topicIds, facetValues, p));
  if (updated.error) throw updated.error;
  return created;
}

/** Où créer une méthodologie depuis un autre écran (Explorer, profil, Mon espace) : la liste ouvre le formulaire. */
export const CREATE_METHODOLOGY_HREF = "/explore?tab=methodologies&nouvelle=1";

/**
 * Les structures au nom desquelles publier, avec l'éditrice préremplie depuis sa page (en tête si la liste ne la
 * contient pas, par exemple pour un admin de la plateforme). create_methodology revérifie ce droit.
 */
export function withInitialPublisher(
  options: { value: string; label: string }[] = ANY(),
  initial: { type: "GUILD" | "COMPANY"; id: string; name: string } | undefined = undefined,
): { value: string; label: string }[] {
  if (!initial) return options;
  const value = `${initial.type}:${initial.id}`;
  return options.some((o) => o.value === value) ? options : [{ value, label: initial.name }, ...options];
}
