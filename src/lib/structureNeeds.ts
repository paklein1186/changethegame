/**
 * Needs without a quest (PA's decision, 2026-12-14: the job board « makes no sense for this kind of post, merge it
 * into Needs (job positions = needs without a quest?) »).
 * A `job_positions` row is shown as a need carried by an organisation (`company_id`), a structure named in free text
 * (`organization_name`) or a person (`created_by_user_id`), outside any quest. Nothing moved in the database: Explorer ›
 * Besoins › « Tous les besoins » reads `explore_open_needs`, which adds the open ones to `explore_needs`, and each has
 * its page at `/needs/<id>`. The former board (`/jobs`, `/jobs/<id>`) redirects here.
 */

export type StructureNeedBearerType = "company" | "named" | "person";

export interface StructureNeedBearerInput {
  bearer_type?: string | null;
  bearer_id?: string | null;
  bearer_name?: string | null;
}

export interface StructureNeedBearer {
  type: StructureNeedBearerType;
  /** Name to show; null when the reader may not see it (a person's name for a visitor without an account). */
  name: string | null;
  /** Page of whoever carries the need; null for a structure only named in free text. */
  link: string | null;
  /** i18n key of the visible marker (« Besoin d'une organisation »…). */
  labelKey: string;
}

export const STRUCTURE_NEEDS_PATH = "/explore?tab=needs&scope=all";

export function structureNeedPath(id: string): string {
  return `/needs/${encodeURIComponent(id)}`;
}

/** Who carries a need without a quest, from a row of `explore_open_needs` or a `job_positions` row turned into one. */
export function structureNeedBearer(row: StructureNeedBearerInput): StructureNeedBearer {
  const type: StructureNeedBearerType =
    row.bearer_type === "company" || row.bearer_type === "named" ? row.bearer_type : "person";
  const name = row.bearer_name?.trim() || null;
  const link = !row.bearer_id ? null
    : type === "company" ? `/companies/${row.bearer_id}`
    : type === "person" ? `/users/${row.bearer_id}`
    : null;
  return { type, name, link, labelKey: `structureNeeds.bearer.${type}` };
}

/** The same reading for a `job_positions` row read directly (detail page, organisation tab). */
export function bearerOfJobPosition(job: {
  company_id?: string | null;
  organization_name?: string | null;
  created_by_user_id?: string | null;
  companies?: { id?: string | null; name?: string | null } | null;
  creator_name?: string | null;
}): StructureNeedBearer {
  if (job.company_id && job.companies?.id) {
    return structureNeedBearer({ bearer_type: "company", bearer_id: job.companies.id, bearer_name: job.companies.name });
  }
  if (job.organization_name?.trim()) {
    return structureNeedBearer({ bearer_type: "named", bearer_name: job.organization_name });
  }
  return structureNeedBearer({ bearer_type: "person", bearer_id: job.created_by_user_id, bearer_name: job.creator_name });
}

/**
 * Where an address of the former job board leads now, keeping its other parameters:
 * `/jobs` → Explorer › Besoins › « Tous les besoins », `/jobs/<id>` → that need's page.
 */
export function jobsLegacyRedirect(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  const rest = pathname.replace(/^\/jobs\/?/, "").split("/").filter(Boolean);
  if (rest.length > 0) {
    const query = params.toString();
    return `${structureNeedPath(decodeURIComponent(rest[0]))}${query ? `?${query}` : ""}`;
  }
  const next = new URLSearchParams({ tab: "needs", scope: "all" });
  for (const [key, value] of params) {
    if (key !== "tab" && key !== "scope") next.append(key, value);
  }
  return `/explore?${next.toString()}`;
}

/**
 * The database does not know the function yet (code published before its migration): PostgREST answers PGRST202,
 * Postgres 42883. The Needs tab then falls back to `explore_needs` (quest needs only) rather than an error.
 */
export function isMissingFunction(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/** Contract and remote labels share the former board's values (`job_positions.contract_type`, `remote_policy`). */
export const CONTRACT_TYPES = ["full-time", "part-time", "contract", "freelance", "internship", "volunteer"] as const;
export const REMOTE_POLICIES = ["on-site", "remote", "hybrid"] as const;

/** Closest quest-need category, the same rule as `explore_open_needs`: a post asks for a skill, volunteering for hands. */
export function structureNeedCategory(contractType: string | null | undefined): "VOLUNTEER" | "SKILLS" {
  return contractType === "volunteer" ? "VOLUNTEER" : "SKILLS";
}

export function contractLabelKey(value: string | null | undefined): string | null {
  return value && (CONTRACT_TYPES as readonly string[]).includes(value) ? `structureNeeds.contract.${value}` : null;
}

export function remoteLabelKey(value: string | null | undefined): string | null {
  return value && (REMOTE_POLICIES as readonly string[]).includes(value) ? `structureNeeds.remote.${value}` : null;
}
