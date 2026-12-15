/**
 * Explorer's former « Opportunités » tab (`?tab=jobs`, PA's decision, 2026-12-14) mixed services, job offers, missions
 * and courses; services and courses have their own tabs, job offers are needs without a quest in this tab
 * (`src/lib/structureNeeds.ts`), missions are quests.
 * What it was meant for, the quests and needs that match the person's skills, is Explorer › Besoins › « Pour moi ».
 * Old addresses (`?tab=jobs`, `?tab=jobs&sub=opportunities`, `?tab=opportunities`, `/opportunities`) land there.
 */
export const NEEDS_TAB_PATH = "/explore?tab=needs";

/**
 * Explorer › Méthodologies (PA, 2026-12-14 : leur propre onglet, plus une section de Formations). L'ancienne page
 * `/methodologies` y mène avec ses paramètres (`?nouvelle=1`, `?structure=…`) ; les fiches restent à `/methodologies/<slug>`.
 */
export const METHODOLOGIES_TAB_PATH = "/explore?tab=methodologies";

export function methodologiesPageRedirect(search: string): string {
  const next = new URLSearchParams({ tab: "methodologies" });
  for (const [key, value] of new URLSearchParams(search)) if (key !== "tab") next.append(key, value);
  return `/explore?${next.toString()}`;
}

const FORMER_OPPORTUNITY_TABS = new Set(["jobs", "opportunities", "opportunites", "opportunités", "opportunity"]);

/** Where an Explorer address with a removed tab now leads, keeping its other parameters; null if the tab still exists. */
export function exploreLegacyRedirect(search: string): string | null {
  const params = new URLSearchParams(search);
  const tab = (params.get("tab") ?? "").trim().toLowerCase();
  return FORMER_OPPORTUNITY_TABS.has(tab) ? toNeedsTab(params) : null;
}

/** The former standalone page `/opportunities` (same mixed list): Explorer › Besoins, with the address's parameters. */
export function opportunitiesPageRedirect(search: string): string {
  return toNeedsTab(new URLSearchParams(search));
}

function toNeedsTab(params: URLSearchParams): string {
  const next = new URLSearchParams({ tab: "needs" });
  for (const [key, value] of params) {
    if (key !== "tab" && key !== "sub") next.append(key, value);
  }
  return `/explore?${next.toString()}`;
}
