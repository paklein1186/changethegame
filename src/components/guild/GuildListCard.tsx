import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MapPin, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { approxCount } from "@/lib/publicMode";
import { translateEntityType, translateTopicName } from "@/lib/entityLabels";
import type { GuildCardView } from "@/lib/guildCard";

interface Props {
  guildId: string;
  name: string;
  type: string | null | undefined;
  view: GuildCardView;
  isLoggedIn: boolean;
}

/** Carte d'une guilde dans la liste : ce qui la distingue, sans remplissage. */
export function GuildListCard({ guildId, name, type, view, isLoggedIn }: Props) {
  const { t } = useTranslation();
  const kind = view.isPlace ? t("guildCard.place") : translateEntityType(type, t);

  return (
    <Link
      to={`/guilds/${guildId}`}
      className="flex h-full flex-col rounded-xl border border-border bg-card overflow-hidden hover:shadow-md hover:border-primary/30 transition-all group"
    >
      {view.coverUrl && (
        <div className="h-32 w-full overflow-hidden bg-muted">
          <img src={view.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          {view.logoUrl ? (
            <img src={view.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover bg-muted" loading="lazy" />
          ) : (
            <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold text-muted-foreground">
              {view.initials}
            </span>
          )}
          <div className="min-w-0">
            <h3 className="font-display font-semibold leading-snug line-clamp-2 group-hover:text-primary transition-colors">{name}</h3>
            <p className="mt-0.5 flex items-start gap-1 text-xs text-muted-foreground">
              {view.location.length > 0 && <MapPin className="mt-0.5 h-3 w-3 shrink-0" />}
              <span className="line-clamp-2">{[kind, view.location.join(", ")].filter(Boolean).join(" · ")}</span>
            </p>
          </div>
        </div>

        {isLoggedIn || view.descriptionPublic ? (
          view.description && <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-line">{view.description}</p>
        ) : (
          <p className="text-sm text-muted-foreground italic">{t("uiGuildsList.logInToSeeDetails")}</p>
        )}

        {(view.topics.length > 0 || view.hiddenTopicCount > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {view.topics.map((topic) => (
              <Badge key={topic.id} variant="secondary" className="text-xs">{translateTopicName(topic.name, t)}</Badge>
            ))}
            {view.hiddenTopicCount > 0 && <Badge variant="secondary" className="text-xs text-muted-foreground">+{view.hiddenTopicCount}</Badge>}
          </div>
        )}

        <div className="mt-auto flex items-center gap-1 text-xs text-muted-foreground">
          {view.unclaimedImport ? (
            <span className="rounded-full border border-dashed border-border px-2 py-0.5">{t("guildCard.unclaimed")}</span>
          ) : view.memberCount > 0 ? (
            <>
              <Users className="h-3.5 w-3.5" />
              {t("guildCard.members", { count: view.memberCount, value: isLoggedIn ? String(view.memberCount) : approxCount(view.memberCount) })}
            </>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
