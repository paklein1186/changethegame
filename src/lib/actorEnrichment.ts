/**
 * Fiches d'acteurs complétées par la lecture de leur site (PA, 2026-12-14) : brève description, logo et thèmes,
 * dans les champs vides seulement. La fonction serveur enrich-actor-company lit l'adresse de la fiche elle-même ;
 * la base décide qui la déclenche (begin_company_site_reading) : la personne qui vient d'ajouter la fiche, ou un
 * admin de la plateforme, et seulement sur une fiche sans gestionnaire.
 */
import { callFunction } from "@/lib/callFunction";

export interface SiteReadingOutcome {
  company_id: string;
  status: "enriched" | "nothing_found" | "skipped" | "refused" | "error";
  filled?: string[];
  reason?: string;
}

/** Fiches par appel au plus : la limite de la fonction serveur (une lecture prend jusqu'à une vingtaine de secondes). */
export const ENRICH_BATCH = 10;

export const chunked = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += Math.max(1, size)) out.push(items.slice(i, i + Math.max(1, size)));
  return out;
};

/** Complète une fiche qu'on vient d'ajouter. Ne lève jamais : une lecture manquée laisse simplement la fiche telle quelle. */
export async function enrichActorCompany(companyId: string): Promise<SiteReadingOutcome | null> {
  try {
    const res = await callFunction<{ results: SiteReadingOutcome[] }>("enrich-actor-company", { company_id: companyId });
    return res.data?.results?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Complète, l'une après l'autre, les fiches ajoutées d'un coup (« Tout ajouter ») : une lecture à la fois, pour ne
 * pas lancer trente lectures de sites en même temps depuis un navigateur.
 */
export async function enrichActorCompaniesInTurn(companyIds: string[], onEach?: (o: SiteReadingOutcome | null) => void): Promise<void> {
  for (const id of [...new Set(companyIds)]) onEach?.(await enrichActorCompany(id));
}

/**
 * Par lot, pour les admins de la plateforme (import AGORA…) : ENRICH_BATCH fiches par appel, appels successifs.
 * Rend le résultat de chaque fiche ; une erreur d'appel marque les fiches du lot en « error ».
 */
export async function enrichCompaniesAsAdmin(companyIds: string[]): Promise<SiteReadingOutcome[]> {
  const results: SiteReadingOutcome[] = [];
  for (const ids of chunked([...new Set(companyIds)], ENRICH_BATCH)) {
    const res = await callFunction<{ results: SiteReadingOutcome[] }>("enrich-actor-company", { company_ids: ids });
    if (res.data) results.push(...res.data.results);
    else results.push(...ids.map((id) => ({ company_id: id, status: "error" as const, reason: res.error?.message ?? undefined })));
  }
  return results;
}
