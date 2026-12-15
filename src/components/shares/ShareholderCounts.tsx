/**
 * Sociétaires de la coopérative : un nombre par classe de parts, jamais un nom (décision PA du 2026-12-15). Lisible
 * sans compte, par `cooperative_shareholder_counts()`. Pas de total : une personne qui détient deux classes compte
 * dans chacune, l'addition se tromperait.
 */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SHARE_CLASS_ORDER } from "@/lib/shareClassFacts";
import { fetchShareholderCounts } from "@/lib/cooperativeShareholders";

export const SHAREHOLDER_COUNTS_KEY = ["cooperative-shareholder-counts"] as const;

export function ShareholderCounts() {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery({
    queryKey: SHAREHOLDER_COUNTS_KEY,
    queryFn: fetchShareholderCounts,
    staleTime: 300_000,
  });

  if (isError) {
    return <p className="text-sm text-muted-foreground">{t("shareholderCounts.unavailable")}</p>;
  }

  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-3">
        {SHARE_CLASS_ORDER.map((c) => (
          <div key={c} className="rounded-xl border border-border bg-card p-4" data-testid={`shareholders-${c}`}>
            <dt className="text-xs text-muted-foreground">{t(`shareClasses.${c}.title`)}</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-foreground">
              {isLoading || !data ? "…" : t("shareholderCounts.holders", { count: data[c] })}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">{t("shareholderCounts.note")}</p>
    </div>
  );
}
