import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Compass } from "lucide-react";
import { USE_CASES, fetchUseCaseCoverage } from "@/lib/useCases";

/** Combien de comptes la base sait déjà reconnaître, par cas d'usage (lot A des signaux). Totaux seulement. */
export function UseCaseCoverageCard() {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-use-case-coverage"],
    queryFn: fetchUseCaseCoverage,
    staleTime: 5 * 60_000,
  });

  const byCase = new Map((data?.by_case ?? []).map((c) => [c.use_case, c]));
  const figures = data
    ? [
        { label: t("useCases.accounts"), value: data.accounts },
        { label: t("useCases.recognized"), value: data.recognized },
        { label: t("useCases.weak"), value: data.weak },
        { label: t("useCases.unknown"), value: data.unknown },
        { label: t("useCases.confirmedAccounts"), value: data.confirmed },
        { label: t("useCases.withAssistantSignals"), value: data.with_assistant_signals },
      ]
    : [];

  return (
    <section className="rounded-xl border border-border p-4 space-y-3">
      <h3 className="font-display text-lg font-semibold flex items-center gap-2">
        <Compass className="h-5 w-5 text-primary" /> {t("useCases.title")}
      </h3>
      <p className="text-sm text-muted-foreground max-w-prose">{t("useCases.intro")}</p>
      {isLoading && <p className="text-sm text-muted-foreground">…</p>}
      {isError && <p className="text-sm text-destructive">{t("useCases.error")}</p>}
      {data && (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {figures.map((f) => (
              <div key={f.label} className="rounded-lg bg-muted/50 px-3 py-2">
                <dt className="text-xs text-muted-foreground">{f.label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{f.value}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-3 font-medium">{t("useCases.case")}</th>
                  <th className="py-1 pr-3 font-medium text-right">{t("useCases.top")}</th>
                  <th className="py-1 pr-3 font-medium text-right">{t("useCases.any")}</th>
                  <th className="py-1 font-medium text-right">{t("useCases.confirmedColumn")}</th>
                </tr>
              </thead>
              <tbody>
                {USE_CASES.map((c) => {
                  const row = byCase.get(c.code);
                  return (
                    <tr key={c.code} className="border-t border-border">
                      <td className="py-1 pr-3">
                        {t(`useCases.cases.${c.code}`)}
                        {!c.door && <span className="ml-2 text-xs text-muted-foreground">({t("useCases.noDoor")})</span>}
                      </td>
                      <td className="py-1 pr-3 text-right tabular-nums">{row?.top ?? 0}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{row?.any ?? 0}</td>
                      <td className="py-1 text-right tabular-nums">{row?.confirmed ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
