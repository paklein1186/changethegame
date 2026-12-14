import { useTranslation } from "react-i18next";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NewsList } from "@/components/feed/NewsList";
import { fetchNetworkNews, type NewsKind, type NewsScope } from "@/lib/networkNews";

const PAGE = 20;

/**
 * La liste complète, page par page : Guilde › Activité › Nouvelles (publications de la guilde et de ses quêtes,
 * nouvelles de toutes ses quêtes, PA 2026-12-14).
 */
export function NewsFeed({ scope, id, kinds, showPlace = true }: { scope: NewsScope; id?: string; kinds?: NewsKind[]; showPlace?: boolean }) {
  const { t } = useTranslation();
  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["network-news-feed", scope, id ?? null, kinds?.join(",") ?? "all"],
    queryFn: ({ pageParam }) => fetchNetworkNews(scope, { id, kinds, limit: PAGE, before: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length < PAGE ? undefined : last[last.length - 1].created_at),
    enabled: scope === "me" || !!id,
    staleTime: 60_000,
  });
  const items = (data?.pages ?? []).flat();

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!items.length) {
    return (
      <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        <Megaphone className="mx-auto mb-2 h-7 w-7 opacity-40" />{t("networkNews.empty")}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <NewsList items={items} showPlace={showPlace} excerpt={280} />
      {hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("networkNews.more")}
          </Button>
        </div>
      )}
    </div>
  );
}
