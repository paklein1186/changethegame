import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BadgeCheck, GitBranch, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { UnitCoverImage } from "@/components/UnitCoverImage";
import { facetLabel, type MethodologyFacet, type MethodologyListItem } from "@/lib/methodologies";
import { methodologySummary, methodologyTitle } from "@/lib/methodologyText";

/** Carte d'une méthodologie (liste, Explorer › Formations). Sans image, la carte montre l'absence (AGENTS.md). */
export function MethodologyCard({ item, facets }: { item: MethodologyListItem; facets: MethodologyFacet[] }) {
  const { t, i18n } = useTranslation();
  const hazards = item.facets
    .filter((v) => v.kind === "hazard")
    .map((v) => facets.find((f) => f.kind === "hazard" && f.code === v.code))
    .filter(Boolean)
    .slice(0, 3);
  const title = methodologyTitle(item, i18n.language);
  const summary = methodologySummary(item, i18n.language);
  return (
    <Link to={`/methodologies/${item.slug}`}
      className="group block rounded-xl border border-border bg-card overflow-hidden hover:shadow-md hover:border-primary/30 transition-all">
      <UnitCoverImage type="COURSE" imageUrl={item.cover_image_url} name={title} height="h-32" />
      <div className="p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge className="bg-cyan-500/10 text-cyan-700 border-0 text-xs">{t("methodologies.badge")}</Badge>
          {item.parent_id && (
            <Badge variant="outline" className="text-[10px] gap-1"><GitBranch className="h-3 w-3" />{t("methodologies.variantBadge")}</Badge>
          )}
        </div>
        <h3 className="font-display font-semibold line-clamp-2">{title}</h3>
        {summary && <p className="text-sm text-muted-foreground line-clamp-3">{summary}</p>}
        {hazards.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {hazards.map((f) => <Badge key={f!.code} variant="secondary" className="text-[10px]">{facetLabel(f, i18n.language)}</Badge>)}
          </div>
        )}
        {item.practitioners > 0 && (
          <p className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><Users className="h-3 w-3" />{t("methodologies.practitionersCount", { count: item.practitioners })}</span>
            {item.recognised > 0 && (
              <span className="flex items-center gap-1"><BadgeCheck className="h-3 w-3" />{t("methodologies.recognisedCount", { count: item.recognised })}</span>
            )}
          </p>
        )}
      </div>
    </Link>
  );
}
