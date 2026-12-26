import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NewsList } from "@/components/feed/NewsList";
import { fetchNetworkNews, freshNews, type NewsKind, type NewsScope } from "@/lib/networkNews";

/**
 * Un bloc « dernières nouvelles » : home (portée `me`), aperçu d'une guilde ou Explorer d'une quête. Caché s'il n'y a
 * rien ; « Tout voir » mène à la liste complète (Fil › Suivis, Activité › Nouvelles, onglet Nouvelles de la quête).
 */
export function NewsSection({ scope, id, limit = 5, maxAgeDays, kinds, title, subtitle, seeAllTo, onSeeAll, showPlace = true }: {
  scope: NewsScope;
  id?: string;
  limit?: number;
  /** Ne garde que les nouvelles de moins de N jours (home). */
  maxAgeDays?: number;
  kinds?: NewsKind[];
  title: string;
  subtitle?: string;
  seeAllTo?: string;
  onSeeAll?: () => void;
  showPlace?: boolean;
}) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["network-news", scope, id ?? null, limit, kinds?.join(",") ?? "all", maxAgeDays ?? null],
    queryFn: async () => {
      const items = await fetchNetworkNews(scope, { id, limit, kinds });
      return maxAgeDays ? freshNews(items, maxAgeDays) : items;
    },
    enabled: scope === "me" || !!id,
    staleTime: 60_000,
  });
  if (!data.length) return null;
  const headingId = `news-${scope}-${id ?? "me"}`;

  return (
    <section aria-labelledby={headingId}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h2 id={headingId} className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Megaphone className="h-4 w-4 text-primary" />{title}
          </h2>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {seeAllTo ? (
          <Button asChild variant="link" size="sm" className="h-auto p-0 text-xs"><Link to={seeAllTo}>{t("networkNews.seeAll")}</Link></Button>
        ) : onSeeAll ? (
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={onSeeAll}>{t("networkNews.seeAll")}</Button>
        ) : null}
      </div>
      <NewsList items={data} showPlace={showPlace} />
    </section>
  );
}
