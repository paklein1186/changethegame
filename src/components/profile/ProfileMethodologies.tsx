import { Link } from "react-router-dom";
import { METHODOLOGIES_TAB_PATH } from "@/lib/exploreTabs";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Compass, Plus, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useUserMethodologies } from "@/hooks/useMethodologies";
import { CREATE_METHODOLOGY_HREF } from "@/lib/methodologyProposals";
import { methodologyTitle } from "@/lib/methodologyText";

/**
 * « Méthodologies » d'un profil : celles que la personne pratique (déclarée ou reconnue) et celles qu'elle garde.
 * Sur son propre profil (et dans Mon espace › Formations), la personne y trouve aussi « Proposer une méthodologie ».
 */
export function ProfileMethodologies({ userId, isOwner }: { userId: string; isOwner: boolean }) {
  const { t, i18n } = useTranslation();
  const { data: rows = [] } = useUserMethodologies(userId);
  const data = rows
    .map((m) => ({ ...m, shownTitle: methodologyTitle(m, i18n.language) }))
    .sort((a, b) => a.shownTitle.localeCompare(b.shownTitle));
  if (data.length === 0 && !isOwner) return null;
  return (
    <section className="space-y-3 mt-8" aria-labelledby="profile-methodologies">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="profile-methodologies" className="font-display font-semibold flex items-center gap-2">
          <Compass className="h-4 w-4 text-primary" /> {t("methodologies.profile.title")}
        </h3>
        {isOwner && (
          <Button size="sm" variant="outline" className="h-8" asChild>
            <Link to={CREATE_METHODOLOGY_HREF}><Plus className="h-3.5 w-3.5 mr-1" /> {t("methodologies.propose")}</Link>
          </Button>
        )}
      </div>
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("methodologies.profile.emptyOwner")}{" "}
          <Link to={METHODOLOGIES_TAB_PATH} className="text-primary hover:underline">{t("methodologies.profile.browse")}</Link>
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {data.map((m) => (
            <li key={m.methodology_id}>
              <Link to={`/methodologies/${m.slug}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-sm hover:border-primary/30">
                {m.shownTitle}
                {m.is_steward && (
                  <Badge variant="outline" className="h-5 gap-1 text-[11px]"><ShieldCheck className="h-3 w-3" />{t("methodologies.profile.steward")}</Badge>
                )}
                {m.status === "recognised" && (
                  <Badge className="h-5 gap-1 text-[11px] bg-success/10 text-success-foreground border-0"><BadgeCheck className="h-3 w-3" />{t("methodologies.practitioners.recognised")}</Badge>
                )}
                {m.status === "declared" && <Badge variant="outline" className="h-5 text-[11px]">{t("methodologies.practitioners.declared")}</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
