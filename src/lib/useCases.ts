import { supabase } from "@/integrations/supabase/client";

/**
 * Les douze cas d'usage (note « Signaux et collèges », 11/12). Les codes sont ceux que rend la base
 * (`use_case_signals`, migration 20270115100000) : gardez les deux listes alignées.
 * `door` est la porte qui existe aujourd'hui, ou null quand le cas n'a pas encore de parcours (lot D).
 * Un cas déduit reste une hypothèse tant que la personne ne l'a pas confirmé (lot B).
 */
export const USE_CASES = [
  { code: "porteur_projet", door: "/initiative" },
  { code: "entrepreneur", door: "/onboarding/organization" },
  { code: "organisation", door: "/onboarding/organization" },
  { code: "financeur", door: null as string | null },
  { code: "investisseur", door: null as string | null },
  { code: "reseau", door: "/initiative?pour=communaute" },
  { code: "lieu", door: "/initiative?pour=communaute" },
  { code: "territoire", door: null as string | null },
  { code: "contributeur", door: "/competences" },
  { code: "formateur", door: null as string | null },
  { code: "creatif", door: null as string | null },
  { code: "steward", door: null as string | null },
] as const;

export type UseCaseCode = (typeof USE_CASES)[number]["code"];

/** Score à partir duquel un cas est tenu pour reconnu (un signal fort, ou deux plus faibles). */
export const RECOGNIZED_SCORE = 3;

export function isUseCase(code: string): code is UseCaseCode {
  return USE_CASES.some((c) => c.code === code);
}

export type UseCaseSignal = { signal: string; n: number; points: number };
/** `confirmed` : la personne a choisi ce cas (confirm_use_cases) ; sinon ce n'est qu'une hypothèse. */
export type UseCaseScore = { use_case: UseCaseCode; score: number; confirmed: boolean; signals: UseCaseSignal[] };

/** Range les lignes de `use_case_scores()` : codes inconnus écartés, meilleur score d'abord. */
export function toUseCaseScores(rows: unknown): UseCaseScore[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r): r is { use_case: string; score: unknown; signals: unknown } =>
      !!r && typeof r === "object" && typeof (r as { use_case?: unknown }).use_case === "string")
    .filter((r) => isUseCase(r.use_case))
    .map((r) => ({
      use_case: r.use_case as UseCaseCode,
      score: Number(r.score) || 0,
      confirmed: (r as { confirmed?: unknown }).confirmed === true,
      signals: Array.isArray(r.signals) ? (r.signals as UseCaseSignal[]) : [],
    }))
    .sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || b.score - a.score || a.use_case.localeCompare(b.use_case));
}

/** Le cas reconnu, s'il y en a un : un cas confirmé d'abord, sinon le meilleur score à partir de 3. */
export function recognizedUseCase(scores: UseCaseScore[]): UseCaseScore | null {
  const confirmed = scores.find((s) => s.confirmed);
  if (confirmed) return confirmed;
  const best = [...scores].sort((a, b) => b.score - a.score)[0];
  return best && best.score >= RECOGNIZED_SCORE ? best : null;
}

/** Cas d'usage probables et confirmés de la personne connectée (rien sur les autres). */
export async function fetchMyUseCases(): Promise<UseCaseScore[]> {
  const { data, error } = await supabase.rpc("use_case_scores" as never);
  if (error) throw error;
  return toUseCaseScores(data);
}

export type UseCaseCoverage = {
  accounts: number;
  recognized: number;
  weak: number;
  unknown: number;
  confirmed: number;
  with_assistant_signals: number;
  by_case: { use_case: string; top: number; any: number; confirmed: number }[];
};

/** Admins de la plateforme : combien de comptes sont reconnus, en totaux seulement. */
export async function fetchUseCaseCoverage(): Promise<UseCaseCoverage> {
  const { data, error } = await supabase.rpc("use_case_coverage" as never);
  if (error) throw error;
  const d = (data ?? {}) as Partial<UseCaseCoverage>;
  return {
    accounts: Number(d.accounts) || 0,
    recognized: Number(d.recognized) || 0,
    weak: Number(d.weak) || 0,
    unknown: Number(d.unknown) || 0,
    confirmed: Number(d.confirmed) || 0,
    with_assistant_signals: Number(d.with_assistant_signals) || 0,
    by_case: Array.isArray(d.by_case) ? d.by_case : [],
  };
}

/** Confirme un ou deux cas d'usage ; un tableau vide retire la confirmation. */
export async function confirmMyUseCases(codes: UseCaseCode[]): Promise<UseCaseCode[]> {
  if (codes.length > 2) throw new Error("Confirm one or two use cases");
  const { data, error } = await supabase.rpc("confirm_use_cases" as never, { p_codes: codes } as never);
  if (error) throw error;
  return (Array.isArray(data) ? data : []).filter((c): c is UseCaseCode => typeof c === "string" && isUseCase(c));
}
