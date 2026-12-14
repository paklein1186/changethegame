/**
 * Les collèges publics de la coopérative sont les maisons thématiques d'Explorer (décision PA D2 du 2026-12-15,
 * migration 20270117200000_college_seats.sql) : un seul texte pour la home, l'équipe et la gouvernance.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { MAX_COLLEGE_SEATS } from "@/lib/colleges";

export function CollegesNote({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={`rounded-2xl border border-border bg-card p-6 flex gap-4 ${className}`}>
      <ShieldCheck className="h-5 w-5 text-primary shrink-0 mt-0.5" />
      <div className="space-y-2">
        <h3 className="font-display font-semibold">{t("collegesNote.title")}</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">{t("collegesNote.body", { count: MAX_COLLEGE_SEATS })}</p>
        <Link to="/explore?tab=houses" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          {t("collegesNote.link")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
