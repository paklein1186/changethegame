import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { Megaphone, MessageSquare } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { postExcerpt } from "@/lib/homeActivity";
import { newsLink, newsPlace, type NewsItem } from "@/lib/networkNews";
import { cn } from "@/lib/utils";

/**
 * Une liste compacte de nouvelles de quête et de publications (home, aperçus, Activité › Nouvelles d'une guilde).
 * Une nouvelle de quête montre son titre ; une publication, un extrait. Chaque ligne mène à l'original.
 */
export function NewsList({ items, showPlace = true, excerpt = 140, className }: {
  items: NewsItem[];
  showPlace?: boolean;
  excerpt?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <ul className={cn("divide-y divide-border rounded-xl border border-border bg-card", className)}>
      {items.map((n) => {
        const place = showPlace ? newsPlace(n) : null;
        const text = postExcerpt(n.content, excerpt);
        return (
          <li key={`${n.kind}:${n.item_id}`}>
            <Link to={newsLink(n)} className="flex items-start gap-3 p-3 transition-colors hover:bg-accent/30">
              <Avatar className="mt-0.5 h-8 w-8 shrink-0">
                {n.author_avatar && <AvatarImage src={n.author_avatar} alt="" />}
                <AvatarFallback className="text-xs">{(n.author_name ?? "?").slice(0, 1)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    {n.kind === "quest_update"
                      ? <Megaphone className="h-3 w-3 shrink-0 text-primary" aria-label={t("networkNews.questUpdate")} />
                      : <MessageSquare className="h-3 w-3 shrink-0" aria-label={t("networkNews.post")} />}
                    <span className="truncate"><span className="font-medium text-foreground">{n.author_name ?? t("networkNews.someone")}</span>{place && <> · {place}</>}</span>
                  </span>
                  <span className="shrink-0 text-[11px]">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</span>
                </div>
                {n.title && <p className="line-clamp-1 text-sm font-medium text-foreground">{n.title}</p>}
                {text && <p className="line-clamp-2 text-xs text-foreground/80">{text}</p>}
              </div>
              {n.image_url && <img src={n.image_url} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-md object-cover" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
