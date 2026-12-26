import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Compass, Plus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MethodologyEditDialog } from "@/components/methodology/MethodologyEditDialog";
import { useEntityMethodologies, useMethodologyActivity } from "@/hooks/useMethodologies";
import { ENTITY_METHODOLOGIES_SHOWN, entityMethodologyBlock, entityMethodologyIds, rankEntityMethodologies, structureParam } from "@/lib/entityMethodologies";
import { METHODOLOGIES_TAB_PATH } from "@/lib/exploreTabs";
import { methodologySummary, methodologyTitle } from "@/lib/methodologyText";

/**
 * « Méthodologies » d'une guilde (un lieu est une guilde) ou d'une organisation : pour une guilde, d'abord son catalogue
 * (les fiches qu'elle référence sans les éditer, `catalog_guild_id` : AGORA 2030), puis celles qu'elle édite, celles qu'elle
 * déclare utiliser (ses admins, depuis la page de la méthodologie), puis celles que ses membres pratiquent, seulement quand la personne
 * a coché « afficher sur les pages de mes structures » (`entity_member_methodologies`). Rien à montrer : rien affiché,
 * sauf pour ses admins (`canCreate`), qui y créent une méthodologie éditée par la structure (create_methodology vérifie).
 * Organisation : six au plus, « Voir les N » ouvre Explorer › Méthodologies filtré. Guilde (PA, 2026-12-15) : les
 * `limit` plus actives (`rankEntityMethodologies`), et « Voir les N » ouvre son onglet Méthodologies (`onSeeAll`).
 */
export function EntityMethodologies({ entityType, entityId, entityName, canCreate = false, limit = ENTITY_METHODOLOGIES_SHOWN, onSeeAll }: {
  entityType: "GUILD" | "COMPANY"; entityId: string; entityName?: string; canCreate?: boolean;
  limit?: number; onSeeAll?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: all } = useEntityMethodologies(entityType, entityId);
  const ranked = !!onSeeAll;
  const { data: activity } = useMethodologyActivity(ranked ? [...entityMethodologyIds(all)] : []);
  const [createOpen, setCreateOpen] = useState(false);
  const data = entityMethodologyBlock(all, limit, ranked ? rankEntityMethodologies(all, activity) : undefined);
  const empty = data.total === 0;
  const seeAllHref = `${METHODOLOGIES_TAB_PATH}&structure=${encodeURIComponent(structureParam({ type: entityType, id: entityId }))}`;
  if (empty && !canCreate) return null;
  return (
    <section className="space-y-3" aria-labelledby={`methodologies-${entityId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`methodologies-${entityId}`} className="font-display font-semibold flex items-center gap-2">
          <Compass className="h-4 w-4 text-primary" /> {t("methodologies.entityBlock.title")}
        </h3>
        {canCreate && (
          <Button size="sm" variant="outline" className="h-8" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" /> {t("methodologyCreation.entityCreate")}
          </Button>
        )}
      </div>
      {canCreate && empty && <p className="text-sm text-muted-foreground">{t("methodologyCreation.entityEmpty")}</p>}
      {canCreate && (
        <MethodologyEditDialog open={createOpen} onOpenChange={setCreateOpen}
          initialPublisher={{ type: entityType, id: entityId, name: entityName ?? "" }} />
      )}
      {data.catalog.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("methodologies.entityBlock.catalog")}</p>
          <ul className="space-y-1">
            {data.catalog.map((m) => (
              <li key={m.methodology_id} className="text-sm">
                <Link to={`/methodologies/${m.slug}`} className="font-medium hover:text-primary">{methodologyTitle(m, i18n.language)}</Link>
                {methodologySummary(m, i18n.language) && <span className="text-muted-foreground"> — {methodologySummary(m, i18n.language)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.published.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("methodologies.entityBlock.wePublish")}</p>
          <ul className="space-y-1">
            {data.published.map((m) => (
              <li key={m.methodology_id} className="text-sm">
                <Link to={`/methodologies/${m.slug}`} className="font-medium hover:text-primary">{methodologyTitle(m, i18n.language)}</Link>
                {methodologySummary(m, i18n.language) && <span className="text-muted-foreground"> — {methodologySummary(m, i18n.language)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.uses.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("methodologies.entityBlock.weUse")}</p>
          <ul className="space-y-1">
            {data.uses.map((u) => (
              <li key={u.methodology_id} className="text-sm">
                <Link to={`/methodologies/${u.slug}`} className="font-medium hover:text-primary">{methodologyTitle(u, i18n.language)}</Link>
                {(u.note || methodologySummary(u, i18n.language)) && (
                  <span className="text-muted-foreground"> — {u.note || methodologySummary(u, i18n.language)}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.members.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("methodologies.entityBlock.membersPractise")}</p>
          <ul className="space-y-2">
            {data.members.map((m) => (
              <li key={m.methodology_id} className="flex flex-wrap items-center gap-2 text-sm">
                <Link to={`/methodologies/${m.slug}`} className="font-medium hover:text-primary">{methodologyTitle(m, i18n.language)}</Link>
                {m.people.map((p) => (
                  <Link key={p.user_id} to={`/users/${p.user_id}`}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-xs hover:border-primary/30">
                    <Avatar className="h-4 w-4"><AvatarImage src={p.avatar_url ?? undefined} /><AvatarFallback className="text-[11px]">{p.name?.[0] ?? "?"}</AvatarFallback></Avatar>
                    {p.name ?? "—"}
                    {p.status === "recognised" && (
                      <Badge className="h-4 px-1 bg-success/10 text-success-foreground border-0" title={t("methodologies.practitioners.recognised")}>
                        <BadgeCheck className="h-3 w-3" />
                      </Badge>
                    )}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.total > limit && (onSeeAll ? (
        <Button variant="link" size="sm" className="h-auto p-0" onClick={onSeeAll}>
          {t("methodologies.entityBlock.seeAll", { count: data.total })}
        </Button>
      ) : (
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link to={seeAllHref}>{t("methodologies.entityBlock.seeAll", { count: data.total })}</Link>
        </Button>
      ))}
    </section>
  );
}
