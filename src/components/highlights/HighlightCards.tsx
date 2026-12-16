/**
 * Cartes des guildes, organisations, quêtes et systèmes naturels mis en avant, communes au « Résumé » d'un territoire
 * (`territory_highlights`) et à la vue d'ensemble d'une thématique (`topic_overview`).
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Leaf, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  highlightChip, highlightExcerpt, highlightImage,
  type HighlightChip, type HighlightGuild, type HighlightQuest, type HighlightSystem,
} from "@/lib/territoryHighlights";

/* ── Section title ── */
export function SectionTitle({ icon: Icon, title, hint, action }: { icon: React.ElementType; title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-4">
      <div>
        <h3 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
          <Icon className="h-5 w-5 text-primary" /> {title}
        </h3>
        {hint && <p className="text-sm text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/* ── « À revendiquer » / « Pas encore d'activité » ── */
export function HighlightChipLabel({ chip }: { chip: HighlightChip }) {
  const { t } = useTranslation();
  if (!chip) return null;
  return (
    <span
      title={chip === "toClaim" ? t("territoryHighlights.chip.toClaimHint") : undefined}
      className={chip === "toClaim"
        ? "inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400"
        : "inline-flex items-center rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"}
    >
      {t(`territoryHighlights.chip.${chip}`)}
    </span>
  );
}

/* ── Guild or organisation card: logo, name, one line of presentation ── */
export function EntityHighlightCard({ item, to }: { item: HighlightGuild; to: string }) {
  const { t } = useTranslation();
  const excerpt = highlightExcerpt(item.description);
  const chip = highlightChip(item);
  return (
    <Link to={to} className="group">
      <Card className="h-full hover:border-primary/40 transition-all">
        <CardContent className="p-4 flex gap-3">
          <Avatar className="h-12 w-12 rounded-xl shrink-0">
            <AvatarImage src={highlightImage(item) ?? undefined} className="object-cover" />
            <AvatarFallback className="rounded-xl bg-amber-500/10 text-amber-600 font-semibold">{item.name?.charAt(0)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground group-hover:text-primary transition-colors line-clamp-1">{item.name}</p>
            {excerpt && <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{excerpt}</p>}
            {(item.quests > 0 || item.updates > 0 || chip) && (
              <p className="text-[11px] text-muted-foreground/80 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                {chip && <HighlightChipLabel chip={chip} />}
                {item.quests > 0 && <span>{t("territoryHighlights.questsRunning", { count: item.quests })}</span>}
                {item.updates > 0 && <span>{t("territoryHighlights.recentNews", { count: item.updates })}</span>}
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

/* ── Quest card ── */
export function QuestHighlightCard({ quest }: { quest: HighlightQuest }) {
  const { t } = useTranslation();
  const excerpt = highlightExcerpt(quest.description);
  return (
    <Link to={`/quests/${quest.id}`} className="group">
      <Card className="h-full overflow-hidden hover:border-primary/40 transition-all">
        {quest.cover_image_url && (
          <div className="h-28 w-full overflow-hidden">
            <img src={quest.cover_image_url} alt="" className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform" />
          </div>
        )}
        <CardContent className="p-4">
          {quest.guild_name && <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1 line-clamp-1">{quest.guild_name}</p>}
          <p className="font-medium text-foreground group-hover:text-primary transition-colors line-clamp-2">{quest.title}</p>
          {excerpt && <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{excerpt}</p>}
          <p className="text-[11px] text-muted-foreground/80 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <HighlightChipLabel chip={highlightChip(quest)} />
            {quest.participants > 0 && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{t("territoryHighlights.people", { count: quest.participants })}</span>}
            {quest.updates > 0 && <span>{t("territoryHighlights.recentNews", { count: quest.updates })}</span>}
            {quest.open_needs > 0 && <span className="text-primary">{t("territoryHighlights.openNeeds", { count: quest.open_needs })}</span>}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}

/* ── Natural system card ── */
export function SystemHighlightCard({ system }: { system: HighlightSystem }) {
  const { t } = useTranslation();
  const excerpt = highlightExcerpt(system.description, 90);
  const chip = highlightChip(system);
  return (
    <Link to={`/natural-systems/${system.id}`} className="group">
      <Card className="h-full overflow-hidden hover:border-green-500/40 transition-all">
        <div className="h-24 w-full overflow-hidden bg-gradient-to-br from-green-500/15 to-emerald-500/5 flex items-center justify-center">
          {system.picture_url
            ? <img src={system.picture_url} alt="" className="h-full w-full object-cover" />
            : <Leaf className="h-8 w-8 text-green-600/40" aria-hidden />}
        </div>
        <CardContent className="p-3">
          <p className="text-sm font-medium text-foreground group-hover:text-green-600 transition-colors line-clamp-1">{system.name}</p>
          {system.system_type && (
            <p className="text-[11px] text-muted-foreground">{t(`territoryHighlights.systemType.${system.system_type}`, system.system_type)}</p>
          )}
          {excerpt && <p className="text-[11px] text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{excerpt}</p>}
          {chip && <div className="mt-1.5"><HighlightChipLabel chip={chip} /></div>}
          {(system.quests > 0 || system.allies > 0) && (
            <p className="text-[11px] text-green-700 dark:text-green-400 mt-1.5 flex flex-wrap gap-x-3">
              {system.quests > 0 && <span>{t("territoryHighlights.questsCaring", { count: system.quests })}</span>}
              {system.allies > 0 && <span>{t("territoryHighlights.allies", { count: system.allies })}</span>}
            </p>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
