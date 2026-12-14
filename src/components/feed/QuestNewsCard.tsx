import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { Megaphone } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { postExcerpt } from "@/lib/homeActivity";
import { newsLink, newsPlace, type NewsItem } from "@/lib/networkNews";

/** Une nouvelle de quête dans le Fil › Suivis, à côté des publications : titre, extrait, image, et d'où elle vient. */
export function QuestNewsCard({ item, compact = false }: { item: NewsItem; compact?: boolean }) {
  const { t } = useTranslation();
  const place = newsPlace(item);
  const text = postExcerpt(item.content, compact ? 140 : 420);
  return (
    <Link to={newsLink(item)} className="block rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/30">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Avatar className="h-7 w-7">
          {item.author_avatar && <AvatarImage src={item.author_avatar} alt="" />}
          <AvatarFallback className="text-[10px]">{(item.author_name ?? "?").slice(0, 1)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate"><span className="font-medium text-foreground">{item.author_name ?? t("networkNews.someone")}</span> · {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}</p>
          <p className="inline-flex max-w-full items-center gap-1 truncate text-primary">
            <Megaphone className="h-3 w-3 shrink-0" />{t("networkNews.updateOf", { place: place ?? "" })}
          </p>
        </div>
      </div>
      {item.title && <h3 className="mt-2 font-display text-sm font-semibold leading-snug">{item.title}</h3>}
      {text && <p className={`mt-1 text-sm text-foreground/80 ${compact ? "line-clamp-3" : "line-clamp-6 whitespace-pre-line"}`}>{text}</p>}
      {item.image_url && <img src={item.image_url} alt="" loading="lazy" className={`mt-3 w-full rounded-lg object-cover ${compact ? "max-h-32" : "max-h-72"}`} />}
    </Link>
  );
}
