import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2, Network, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDecideLink, useEntityLinks, useRequestLink, type ResolvedLink } from "@/hooks/useEntityLinks";
import { entityPath, linkActions, linkState, linkTypesFor, type LinkAction, type LinkEntityType, type LinkType } from "@/lib/entityLinks";
import { searchPattern } from "@/lib/searchText";

interface Candidate { type: LinkEntityType; id: string; name: string }

/**
 * Réglages → Entités liées. Une guilde y relie des organisations, des lieux, d'autres guildes et des territoires ;
 * une organisation y demande à rejoindre une guilde. L'autre côté accepte, la base applique les règles.
 */
export function EntityLinksPanel({ entityType, entityId }: { entityType: "GUILD" | "COMPANY"; entityId: string }) {
  const { t, i18n } = useTranslation();
  const isGuild = entityType === "GUILD";
  const { data: links = [], isLoading, isError } = useEntityLinks(entityType, entityId);
  const request = useRequestLink();
  const decide = useDecideLink();
  const [search, setSearch] = useState("");
  const [linkType, setLinkType] = useState<LinkType>("member");
  const term = search.trim();

  const { data: candidates = [], isFetching } = useQuery({
    queryKey: ["entity-link-search", entityType, entityId, term],
    enabled: term.length >= 2,
    queryFn: async (): Promise<Candidate[]> => {
      const find = async (table: string, type: LinkEntityType): Promise<Candidate[]> => {
        const { data } = await (supabase as any).from(table).select("id, name")
          .filter("name", "imatch", searchPattern(term)).eq("is_deleted", false).neq("id", entityId).limit(6);
        return ((data ?? []) as { id: string; name: string }[]).map((row) => ({ type, ...row }));
      };
      const found = await Promise.all(isGuild
        ? [find("companies", "COMPANY"), find("guilds", "GUILD"), find("territories", "TERRITORY")]
        : [find("guilds", "GUILD")]);
      return found.flat();
    },
  });

  // Une organisation se relie elle-même à une guilde ; une guilde relie l'entité trouvée. Un territoire n'a qu'un type possible.
  const typeFor = (c: Candidate): LinkType => {
    const allowed = linkTypesFor(isGuild ? c.type : "COMPANY");
    return allowed.includes(linkType) ? linkType : allowed[0];
  };
  const alreadyLinked = (c: Candidate) => links.some((l) =>
    l.side === (isGuild ? "guild" : "entity") && l.other.type === c.type && l.other.id === c.id
    && l.link_type === typeFor(c) && linkState(l) !== "ended");

  const add = async (c: Candidate) => {
    try {
      const status = await request.mutateAsync(isGuild
        ? { guildId: entityId, entityType: c.type, entityId: c.id, linkType: typeFor(c) }
        : { guildId: c.id, entityType: "COMPANY", entityId, linkType: typeFor(c) });
      toast.success(t(status === "validated" ? "entityLinks.added" : "entityLinks.requested", { name: c.name }));
      setSearch("");
    } catch (e) {
      toast.error(t("entityLinks.failed"), { description: (e as Error).message });
    }
  };

  const act = async (link: ResolvedLink, action: LinkAction) => {
    if (action === "remove" && link.status === "validated" && !window.confirm(t("entityLinks.confirmRemove", { name: link.other.name }))) return;
    try {
      await decide.mutateAsync({ id: link.id, action });
      toast.success(t(`entityLinks.done.${action}`));
    } catch (e) {
      toast.error(t("entityLinks.failed"), { description: (e as Error).message });
    }
  };

  const actionLabel = (link: ResolvedLink, action: LinkAction) =>
    action === "remove" && link.status === "pending"
      ? t(link.requested_by === link.side ? "entityLinks.actions.withdraw" : "entityLinks.actions.decline")
      : t(`entityLinks.actions.${action}`);

  const groups = [
    { key: "inside", items: links.filter((l) => l.side === "guild") },
    { key: "belongsTo", items: links.filter((l) => l.side === "entity") },
  ].filter((g) => g.items.length > 0);

  return (
    <section className="space-y-5 max-w-2xl">
      <header>
        <h2 className="font-display text-lg font-semibold flex items-center gap-2"><Network className="h-5 w-5 text-primary" /> {t("entityLinks.title")}</h2>
        <p className="text-sm text-muted-foreground">{t(isGuild ? "entityLinks.hintGuild" : "entityLinks.hintCompany")}</p>
      </header>

      {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
      {isError && <p className="text-sm text-destructive">{t("entityLinks.loadFailed")}</p>}
      {!isLoading && !isError && groups.length === 0 && <p className="text-sm text-muted-foreground">{t("entityLinks.empty")}</p>}

      {groups.map((group) => (
        <div key={group.key}>
          <h3 className="text-sm font-medium">{t(`entityLinks.${group.key}`)}</h3>
          <ul className="divide-y divide-border">
            {group.items.map((link) => {
              const state = linkState(link);
              return (
                <li key={link.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <Link to={entityPath(link.other.type, link.other.id)} className="block text-sm font-medium break-words hover:text-primary">{link.other.name}</Link>
                    <p className="text-xs text-muted-foreground">
                      {t(`entityLinks.entities.${link.other.type}`)} · {t(`entityLinks.types.${link.link_type}`)}
                      {link.from_pack && ` · ${t("entityLinks.fromPack")}`}
                      {link.ends_at && ` · ${t(state === "ended" ? "entityLinks.endedOn" : "entityLinks.until", { date: new Date(link.ends_at).toLocaleDateString(i18n.language) })}`}
                    </p>
                  </div>
                  <Badge variant={state === "validated" ? "secondary" : "outline"}>{t(`entityLinks.states.${state}`)}</Badge>
                  <div className="flex flex-wrap gap-1">
                    {linkActions(link, link.side).map((action) => (
                      <Button key={action} size="sm" variant={action === "accept" ? "default" : "ghost"} disabled={decide.isPending} onClick={() => act(link, action)}>
                        {actionLabel(link, action)}
                      </Button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="space-y-2">
        <h3 className="text-sm font-medium">{t(isGuild ? "entityLinks.addToGuild" : "entityLinks.joinGuild")}</h3>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8"
              aria-label={t("entityLinks.search")} placeholder={t("entityLinks.search")} />
          </div>
          <Select value={linkType} onValueChange={(v) => setLinkType(v as LinkType)}>
            <SelectTrigger className="sm:w-52" aria-label={t("entityLinks.linkType")}><SelectValue /></SelectTrigger>
            <SelectContent>
              {linkTypesFor("COMPANY").map((type) => <SelectItem key={type} value={type}>{t(`entityLinks.types.${type}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {term.length >= 2 && !isFetching && candidates.length === 0 && <p className="text-sm text-muted-foreground">{t("entityLinks.noResult")}</p>}
        {term.length >= 2 && candidates.length > 0 && (
          <ul className="divide-y divide-border">
            {candidates.map((c) => (
              <li key={`${c.type}:${c.id}`} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">{t(`entityLinks.entities.${c.type}`)} · {t(`entityLinks.types.${typeFor(c)}`)}</span>
                </span>
                {alreadyLinked(c)
                  ? <span className="text-xs text-muted-foreground">{t("entityLinks.alreadyLinked")}</span>
                  : <Button size="sm" variant="secondary" disabled={request.isPending} onClick={() => add(c)}><Plus className="h-3.5 w-3.5 mr-1" />{t("entityLinks.add")}</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
