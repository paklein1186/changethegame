import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";

/**
 * Invitation à faire entrer un réseau existant par son assistant IA (décision de PA, 11/12) : sur la home des
 * visiteurs et dans le parcours « J'anime un territoire ou un réseau ». La page /integrer explique le reste.
 */
export function IntegrateNetworkTeaser() {
  const { t } = useTranslation();
  const steps = ["account", "connector", "dossier"] as const;
  return (
    <section className="border-b border-border">
      <div className="container px-5 sm:px-6 lg:px-8 py-14 md:py-20">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary mb-3">{t("integrateTeaser.label")}</p>
            <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight leading-tight">{t("integrateTeaser.title")}</h2>
            <p className="mt-5 text-muted-foreground leading-relaxed">{t("integrateTeaser.lead")}</p>
            <Link to="/integrer" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              {t("integrateTeaser.cta")} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <ol className="space-y-3">
            {steps.map((step, i) => (
              <li key={step} className="flex gap-4 rounded-2xl border border-border bg-card p-5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-display font-semibold leading-snug">{t(`integrateTeaser.steps.${step}.title`)}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed mt-1">{t(`integrateTeaser.steps.${step}.desc`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
