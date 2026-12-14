import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Building2, Compass, Handshake, Loader2, Shield } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDecideQuestLink, useQuestEntityLinks } from "@/hooks/useQuestEntityLinks";
import { entitySideActionLabel, entitySideActions, publicQuestLinks, questEntityPath, type QuestEntityLink, type QuestLinkDecision } from "@/lib/questLinks";

function RoleBadge({ link }: { link: QuestEntityLink }) {
  const { t } = useTranslation();
  return <span className="text-xs text-muted-foreground">{t(`guildNetwork.relations.${link.link_type}`, { defaultValue: link.link_type })}</span>;
}

function UnconfirmedBadge() {
  const { t } = useTranslation();
  return (
    <Badge variant="outline" className="text-[10px] font-normal" title={t("questLinks.unconfirmedHint")}>
      {t("questLinks.unconfirmed")}
    </Badge>
  );
}

/**
 * Page d'une quête : les structures qui lui sont liées. Un lien vers une fiche sans gestionnaire est marqué « non
 * confirmé ». Rien si la quête n'en a pas.
 */
export function QuestLinkedEntities({ questId }: { questId: string }) {
  const { t } = useTranslation();
  const { data = [] } = useQuestEntityLinks({ questId });
  const links = publicQuestLinks(data);
  if (!links.length) return null;
  return (
    <section className="mt-6">
      <h3 className="font-display font-semibold mb-2 flex items-center gap-1.5">
        <Handshake className="h-4 w-4 text-primary" /> {t("questLinks.questTitle")}
      </h3>
      <ul className="flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.link_id}>
            <Link to={questEntityPath(l.entity_type, l.entity_id)} className="flex items-center gap-2 rounded-lg border border-border bg-card p-2 pr-3 hover:border-primary/30 transition-colors">
              <Avatar className="h-7 w-7 rounded-md">
                <AvatarImage src={l.logo_url ?? undefined} alt="" />
                <AvatarFallback className="rounded-md text-xs">{l.name[0]}</AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium">{l.name}</span>
              <RoleBadge link={l} />
              {l.state === "unconfirmed" && <UnconfirmedBadge />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Fiche d'une organisation ou d'une guilde : les quêtes qui la nomment. Sur la page publique (manage absent), les
 * liens validés et « non confirmés » ; dans ses réglages, tous les liens que ses gestionnaires lisent, avec
 * Accepter / Refuser (decide_guild_link) : c'est là que mène « À traiter ».
 */
export function EntityQuestLinks({ entityType, entityId, manage = false }: { entityType: "GUILD" | "COMPANY"; entityId: string; manage?: boolean }) {
  const { t } = useTranslation();
  const { data = [], isLoading } = useQuestEntityLinks({ entityType, entityId });
  const decide = useDecideQuestLink();
  const links = manage ? data : publicQuestLinks(data);
  if (!manage && !links.length) return null;

  const act = async (link: QuestEntityLink, action: QuestLinkDecision) => {
    const quest = link.quest_title ?? t("questLinks.hiddenQuest");
    if (action === "remove" && link.state === "validated" && !window.confirm(t("questLinks.confirmRemove", { quest }))) return;
    try {
      await decide.mutateAsync({ linkId: link.link_id, action });
      toast.success(t(action === "accept" ? "questLinks.accepted" : "questLinks.removed"));
    } catch (e) {
      toast.error(t("questLinks.failed"), { description: (e as Error).message });
    }
  };

  return (
    <section className={manage ? "space-y-3 max-w-2xl" : undefined}>
      <h3 className={manage ? "font-display text-lg font-semibold flex items-center gap-2" : "font-display font-semibold mb-2 flex items-center gap-1.5"}>
        <Compass className={manage ? "h-5 w-5 text-primary" : "h-4 w-4 text-primary"} /> {t(manage ? "questLinks.manageTitle" : "questLinks.entityTitle")}
      </h3>
      {manage && <p className="text-sm text-muted-foreground">{t("questLinks.manageHint")}</p>}
      {manage && isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
      {manage && !isLoading && !links.length && <p className="text-sm text-muted-foreground">{t("questLinks.empty")}</p>}
      <ul className={manage ? "divide-y divide-border" : "flex flex-wrap gap-2"}>
        {links.map((l) => {
          const title = l.quest_title ?? t("questLinks.hiddenQuest");
          if (!manage) {
            return (
              <li key={l.link_id}>
                <Link to={`/quests/${l.quest_id}`} className="flex items-center gap-2 rounded-lg border border-border bg-card p-2 pr-3 hover:border-primary/30 transition-colors">
                  <Compass className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{title}</span>
                  <RoleBadge link={l} />
                  {l.state === "unconfirmed" && <UnconfirmedBadge />}
                </Link>
              </li>
            );
          }
          const actions = entitySideActions(l);
          return (
            <li key={l.link_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-48">
                {l.quest_title
                  ? <Link to={`/quests/${l.quest_id}`} className="block text-sm font-medium break-words hover:text-primary">{title}</Link>
                  : <span className="block text-sm font-medium text-muted-foreground">{title}</span>}
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  {l.entity_type === "GUILD" ? <Shield className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                  {t(`guildNetwork.relations.${l.link_type}`, { defaultValue: l.link_type })}
                </p>
              </div>
              {l.state === "unconfirmed"
                ? <UnconfirmedBadge />
                : <Badge variant={l.state === "validated" ? "secondary" : "outline"}>{t(`questLinks.states.${l.state}`, { defaultValue: l.state })}</Badge>}
              <div className="flex flex-wrap gap-1">
                {actions.map((action) => (
                  <Button key={action} size="sm" variant={action === "accept" ? "default" : "ghost"} disabled={decide.isPending} onClick={() => act(l, action)}>
                    {t(`questLinks.actions.${entitySideActionLabel(l, action)}`)}
                  </Button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
