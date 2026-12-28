import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Link2, Loader2, Shield, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserSearchInput } from "@/components/UserSearchInput";
import { searchPattern } from "@/lib/searchText";
import {
  handlerHref, handlerView, needHandlerErrorKey, teamMemberIds,
  type HandlerChoice, type NeedHandler, type NeedHandlerRow,
} from "@/lib/needHandlers";

const rpc = (fn: string, args: Record<string, unknown>) =>
  (supabase as any).rpc(fn, args) as Promise<{ data: any; error: { message: string } | null }>;

/** Rattachements des besoins d'une quête, avec le nom et l'image de chaque personne ou guilde. */
export function useQuestNeedHandlers(questId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["quest-need-handlers", questId],
    enabled: enabled && !!questId,
    staleTime: 60_000,
    queryFn: async (): Promise<NeedHandler[]> => {
      const { data, error } = await (supabase as any).from("quest_need_handlers")
        .select("id, need_id, handler_type, handler_id, status, requested_by").eq("quest_id", questId);
      // Table absente tant que la migration n'est pas appliquée : aucun rattachement plutôt qu'une erreur.
      if (error) return [];
      const rows = (data ?? []) as NeedHandlerRow[];
      const userIds = rows.filter((r) => r.handler_type === "user").map((r) => r.handler_id);
      const guildIds = rows.filter((r) => r.handler_type === "guild").map((r) => r.handler_id);
      const [people, guilds] = await Promise.all([
        userIds.length ? supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", userIds) : Promise.resolve({ data: [] as any[] }),
        guildIds.length ? supabase.from("guilds").select("id, name, logo_url").in("id", guildIds) : Promise.resolve({ data: [] as any[] }),
      ]);
      const person = new Map(((people.data ?? []) as any[]).map((p) => [p.user_id, p]));
      const guild = new Map(((guilds.data ?? []) as any[]).map((g) => [g.id, g]));
      return rows.map((r) => r.handler_type === "guild"
        ? { ...r, name: guild.get(r.handler_id)?.name ?? null, image: guild.get(r.handler_id)?.logo_url ?? null }
        : { ...r, name: person.get(r.handler_id)?.name ?? null, image: person.get(r.handler_id)?.avatar_url ?? null });
    },
  });
}

function HandlerName({ h }: { h: Pick<NeedHandler, "handler_type" | "handler_id" | "name" | "image"> }) {
  const { t } = useTranslation();
  return (
    <Link to={handlerHref(h)} className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary">
      {h.image
        ? <img src={h.image} alt="" className={`h-5 w-5 object-cover ${h.handler_type === "guild" ? "rounded" : "rounded-full"}`} />
        : h.handler_type === "guild" ? <Shield className="h-4 w-4 text-muted-foreground" /> : <UserRound className="h-4 w-4 text-muted-foreground" />}
      {h.name ?? t("needHandler.someone")}
    </Link>
  );
}

/**
 * Sous un besoin : « Pris en charge par … », la demande en attente (responsables) ou de quoi y répondre
 * (la personne sollicitée, les admins de la guilde sollicitée).
 */
export function NeedHandlerLine({ questId, handler, canManage, userId, readOnly }: {
  questId: string;
  handler: NeedHandler | null;
  canManage: boolean;
  userId: string | null;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const view = handlerView(handler, { canManage, userId });
  if (!handler || view === "none") return null;

  const refresh = () => qc.invalidateQueries({ queryKey: ["quest-need-handlers", questId] });
  const fail = (message: string) => {
    const key = needHandlerErrorKey(message);
    toast.error(t("needHandler.failed"), { description: key ? t(`needHandler.errors.${key}`) : message });
  };
  const decide = async (accept: boolean) => {
    setBusy(true);
    const { error } = await rpc("decide_need_handler", { p_handler_row_id: handler.id, p_accept: accept });
    setBusy(false);
    if (error) return fail(error.message);
    toast.success(t(accept ? "needHandler.acceptedToast" : "needHandler.declinedToast"));
    void refresh();
  };
  const detach = async () => {
    setBusy(true);
    const { error } = await rpc("detach_need_handler", { p_need_id: handler.need_id });
    setBusy(false);
    if (error) return fail(error.message);
    void refresh();
  };
  const mine = handler.handler_type === "user" && handler.handler_id === userId;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
      {view === "accepted" && <><Check className="h-3.5 w-3.5 text-primary" /><span>{t("needHandler.takenBy")}</span><HandlerName h={handler} /></>}
      {view === "pending_manager" && <><Loader2 className="h-3.5 w-3.5" /><span>{t("needHandler.requestSent")}</span><HandlerName h={handler} /></>}
      {view === "pending_mine" && (
        <span>{t(handler.handler_type === "guild" ? "needHandler.askedGuild" : "needHandler.askedYou", { guild: handler.name ?? "" })}</span>
      )}
      {!readOnly && (
        <span className="ml-auto flex items-center gap-1">
          {view === "pending_mine" && (
            <>
              <Button size="sm" className="h-7 gap-1" disabled={busy} onClick={() => void decide(true)}><Check className="h-3.5 w-3.5" />{t("needHandler.accept")}</Button>
              <Button size="sm" variant="ghost" className="h-7" disabled={busy} onClick={() => void decide(false)}>{t("needHandler.decline")}</Button>
            </>
          )}
          {(canManage || (view === "accepted" && mine)) && (
            <Button size="sm" variant="ghost" className="h-7 gap-1" disabled={busy} onClick={() => void detach()}
              title={t(canManage ? "needHandler.remove" : "needHandler.withdraw")}>
              <X className="h-3.5 w-3.5" />{t(canManage ? "needHandler.remove" : "needHandler.withdraw")}
            </Button>
          )}
        </span>
      )}
    </div>
  );
}

/** « Rattacher » : l'équipe et la guilde de la quête d'office, toute autre personne ou guilde sur demande. */
export function AttachNeedHandlerDialog({ questId, need, onClose }: {
  questId: string;
  need: { id: string; title: string } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [guildQuery, setGuildQuery] = useState("");
  const [guildResults, setGuildResults] = useState<HandlerChoice[]>([]);

  // L'équipe et la guilde de la quête : rattachées d'office.
  const { data: quick = [] } = useQuery({
    queryKey: ["need-handler-quick", questId],
    enabled: !!need,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<HandlerChoice[]> => {
      const [{ data: quest }, { data: participants }] = await Promise.all([
        supabase.from("quests").select("created_by_user_id, guild_id, guilds(id, name, logo_url)").eq("id", questId).maybeSingle(),
        (supabase as any).from("quest_participants").select("user_id, access_level, ends_at").eq("quest_id", questId),
      ]);
      const ids = teamMemberIds((quest as any)?.created_by_user_id ?? null, (participants ?? []) as any[]).slice(0, 30);
      const { data: people } = ids.length
        ? await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", ids)
        : { data: [] as any[] };
      const out: HandlerChoice[] = ((people ?? []) as any[]).map((p) => ({ type: "user", id: p.user_id, name: p.name ?? "", image: p.avatar_url ?? null, direct: true }));
      const g = (quest as any)?.guilds;
      if (g?.id) out.unshift({ type: "guild", id: g.id, name: g.name ?? "", image: g.logo_url ?? null, direct: true });
      return out;
    },
  });
  const quickIds = useMemo(() => new Set(quick.map((c) => `${c.type}:${c.id}`)), [quick]);

  useEffect(() => {
    const q = guildQuery.trim();
    if (q.length < 2) { setGuildResults([]); return; }
    const timer = setTimeout(async () => {
      const { data } = await supabase.from("guilds").select("id, name, logo_url")
        .filter("name", "imatch", searchPattern(q)).eq("is_deleted", false).limit(8);
      setGuildResults(((data ?? []) as any[]).map((g) => ({ type: "guild", id: g.id, name: g.name ?? "", image: g.logo_url ?? null, direct: quickIds.has(`guild:${g.id}`) })));
    }, 300);
    return () => clearTimeout(timer);
  }, [guildQuery, quickIds]);

  useEffect(() => { if (!need) { setGuildQuery(""); setGuildResults([]); } }, [need]);

  const choose = async (c: Pick<HandlerChoice, "type" | "id">) => {
    if (!need) return;
    setBusy(true);
    const { data, error } = await rpc("attach_need_handler", { p_need_id: need.id, p_handler_type: c.type, p_handler_id: c.id });
    setBusy(false);
    if (error) {
      const key = needHandlerErrorKey(error.message);
      toast.error(t("needHandler.failed"), { description: key ? t(`needHandler.errors.${key}`) : error.message });
      return;
    }
    toast.success(t(data?.status === "accepted" ? "needHandler.attachedToast" : "needHandler.requestedToast"));
    void qc.invalidateQueries({ queryKey: ["quest-need-handlers", questId] });
    onClose();
  };

  const choiceButton = (c: HandlerChoice) => (
    <li key={`${c.type}:${c.id}`}>
      <button type="button" disabled={busy} onClick={() => void choose(c)}
        className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {c.image
          ? <img src={c.image} alt="" className={`h-6 w-6 object-cover ${c.type === "guild" ? "rounded" : "rounded-full"}`} />
          : c.type === "guild" ? <Shield className="h-4 w-4 text-muted-foreground" /> : <UserRound className="h-4 w-4 text-muted-foreground" />}
        <span className="min-w-0 flex-1 truncate">{c.name || t("needHandler.someone")}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{t(c.direct ? "needHandler.direct" : "needHandler.onRequest")}</span>
      </button>
    </li>
  );

  return (
    <Dialog open={!!need} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Link2 className="h-4 w-4" />{t("needHandler.dialogTitle")}</DialogTitle>
          <DialogDescription>{need && t("needHandler.dialogDesc", { need: need.title })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {quick.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t("needHandler.team")}</p>
              <ul className="space-y-1.5">{quick.map(choiceButton)}</ul>
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t("needHandler.someoneElse")}</p>
            <p className="text-xs text-muted-foreground">{t("needHandler.someoneElseHint")}</p>
            <UserSearchInput placeholder={t("needHandler.searchPerson")}
              excludeUserIds={quick.filter((c) => c.type === "user").map((c) => c.id)}
              onSelect={(u) => void choose({ type: "user", id: u.user_id })} />
            <Input value={guildQuery} onChange={(e) => setGuildQuery(e.target.value)} placeholder={t("needHandler.searchGuild")} />
            {guildResults.length > 0 && <ul className="space-y-1.5">{guildResults.map(choiceButton)}</ul>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
