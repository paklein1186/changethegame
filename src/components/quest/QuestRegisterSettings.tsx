import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Plus, Search, Shield, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { searchPattern } from "@/lib/searchText";
import {
  QUEST_LINK_ROLES, REGISTER_LEVELS, effectiveRegisterLevel, endOfDayIso, registerExpired, registerLevelOf,
  type QuestLinkRole, type RegisterLevel,
} from "@/lib/questRegister";
import { useGuildQuestClasses } from "@/components/guild/GuildQuestClassesSettings";
import { useMyQuestAccess } from "./questAccess";

interface Row {
  user_id: string; role: string | null; status: string | null; access_level: string | null; ends_at: string | null;
  name: string | null; avatar_url: string | null;
}
interface Link { id: string; entity_type: "GUILD" | "COMPANY"; entity_id: string; link_type: QuestLinkRole; status: string; requested_by: "guild" | "entity"; name: string }
interface Entity { entity_type: "GUILD" | "COMPANY"; entity_id: string; name: string }

const NO_CLASS = "__none__";

/**
 * Paramètres d'une quête → Registre : sa classe, les personnes et leur niveau (suivi, contributeur, équipe, lead,
 * avec une date de fin), et les entités liées avec leur rôle. Tout s'écrit par les fonctions de la base
 * (set_quest_register_entry, request_quest_link, decide_guild_link), réservées aux responsables de la quête.
 */
export function QuestRegisterSettings({ questId }: { questId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const currentUser = useCurrentUser();
  const { data: access } = useMyQuestAccess(questId, currentUser.id);
  const guildId = access?.effective?.guild_id ?? null;
  const { data: classes = [] } = useGuildQuestClasses(guildId);
  const [busy, setBusy] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, { level?: RegisterLevel; until?: string }>>({});
  const [search, setSearch] = useState("");
  const [newLevel, setNewLevel] = useState<RegisterLevel>("contributeur");
  const [newUntil, setNewUntil] = useState("");
  const [entitySearch, setEntitySearch] = useState("");
  const [newRole, setNewRole] = useState<QuestLinkRole>("partner");

  const { data: quest } = useQuery({
    queryKey: ["quest-register-quest", questId],
    queryFn: async () => {
      const { data } = await (supabase as any).from("quests").select("id, class_id, created_by_user_id, closed_at").eq("id", questId).maybeSingle();
      return data as { id: string; class_id: string | null; created_by_user_id: string; closed_at: string | null } | null;
    },
  });

  const { data: rows = [], refetch: refetchRows } = useQuery({
    queryKey: ["quest-register", questId],
    enabled: !!access?.is_admin,
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await (supabase as any).from("quest_participants")
        .select("user_id, role, status, access_level, ends_at").eq("quest_id", questId).order("created_at");
      if (error) throw error;
      const ids = (data ?? []).map((r: any) => r.user_id);
      const { data: profiles } = ids.length
        ? await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", ids) : { data: [] as any[] };
      const byId = new Map((profiles ?? []).map((p: any) => [p.user_id, p]));
      return (data ?? []).map((r: any) => ({ ...r, name: byId.get(r.user_id)?.name ?? null, avatar_url: byId.get(r.user_id)?.avatar_url ?? null }));
    },
  });

  const { data: links = [], refetch: refetchLinks } = useQuery({
    queryKey: ["quest-links", questId],
    enabled: !!access?.is_admin,
    queryFn: async (): Promise<Link[]> => {
      const { data, error } = await (supabase as any).from("guild_entity_links")
        .select("id, entity_type, entity_id, link_type, status, requested_by").eq("quest_id", questId).order("created_at");
      if (error) throw error;
      const gIds = (data ?? []).filter((l: any) => l.entity_type === "GUILD").map((l: any) => l.entity_id);
      const cIds = (data ?? []).filter((l: any) => l.entity_type === "COMPANY").map((l: any) => l.entity_id);
      const [g, c] = await Promise.all([
        gIds.length ? supabase.from("guilds").select("id, name").in("id", gIds) : Promise.resolve({ data: [] as any[] }),
        cIds.length ? supabase.from("companies").select("id, name").in("id", cIds) : Promise.resolve({ data: [] as any[] }),
      ]);
      const names = new Map<string, string>([...(g.data ?? []), ...(c.data ?? [])].map((x: any) => [x.id, x.name]));
      return (data ?? []).map((l: any) => ({ ...l, name: names.get(l.entity_id) ?? "?" }));
    },
  });

  const { data: people = [] } = useQuery({
    queryKey: ["quest-register-people-search", search],
    enabled: search.trim().length >= 2,
    queryFn: async () => {
      const { data } = await (supabase as any).from("profiles").select("user_id, name, avatar_url")
        .filter("name", "imatch", searchPattern(search.trim())).eq("is_agent", false).limit(6);
      return (data ?? []) as { user_id: string; name: string | null; avatar_url: string | null }[];
    },
  });

  const { data: entities = [] } = useQuery({
    queryKey: ["quest-link-entity-search", entitySearch],
    enabled: entitySearch.trim().length >= 2,
    queryFn: async (): Promise<Entity[]> => {
      const q = searchPattern(entitySearch.trim());
      const [g, c] = await Promise.all([
        supabase.from("guilds").select("id, name").filter("name", "imatch", q).eq("is_deleted", false).limit(5),
        supabase.from("companies").select("id, name").filter("name", "imatch", q).eq("is_deleted", false).limit(5),
      ]);
      return [
        ...(g.data ?? []).map((x: any) => ({ entity_type: "GUILD" as const, entity_id: x.id, name: x.name })),
        ...(c.data ?? []).map((x: any) => ({ entity_type: "COMPANY" as const, entity_id: x.id, name: x.name })),
      ];
    },
  });

  const refreshAccess = () => {
    qc.invalidateQueries({ queryKey: ["my-quest-access", questId] });
    qc.invalidateQueries({ queryKey: ["quest-participants", questId] });
  };

  const run = async (key: string, fn: () => PromiseLike<{ error: any; data?: any }>, ok?: string) => {
    setBusy(key);
    const { error, data } = await fn();
    setBusy(null);
    if (error) { toast.error(t("questRegister.actionFailed"), { description: error.message }); return null; }
    if (ok) toast.success(ok);
    return data ?? true;
  };

  const setEntry = async (userId: string, level: RegisterLevel | null, until: string | null) => {
    const done = await run(userId, () => (supabase as any).rpc("set_quest_register_entry", {
      p_quest_id: questId, p_user_id: userId, p_level: level, p_ends_at: until,
    }), level ? t("questRegister.saved") : t("questRegister.removed"));
    if (!done) return;
    setEdits(({ [userId]: _, ...rest }) => rest);
    refetchRows();
    refreshAccess();
  };

  const setClass = async (value: string) => {
    const done = await run("class", () => (supabase as any).from("quests").update({ class_id: value === NO_CLASS ? null : value }).eq("id", questId),
      t("questRegister.classSaved"));
    if (!done) return;
    qc.invalidateQueries({ queryKey: ["quest-register-quest", questId] });
    refreshAccess();
  };

  const linkEntity = async (e: Entity) => {
    const status = await run(`${e.entity_type}:${e.entity_id}`, () => (supabase as any).rpc("request_quest_link", {
      p_quest_id: questId, p_entity_type: e.entity_type, p_entity_id: e.entity_id, p_link_type: newRole,
    }));
    if (!status) return;
    toast.success(status === "validated" ? t("questRegister.linkValidated") : t("questRegister.linkPending"));
    setEntitySearch("");
    refetchLinks();
  };

  if (!access) return <Loader2 className="h-5 w-5 animate-spin" />;
  if (!access.is_admin) return <p className="text-sm text-muted-foreground">{t("questRegister.adminsOnly")}</p>;

  const currentClass = classes.find((c) => c.id === quest?.class_id);
  const levelLabel = (l: RegisterLevel | "legacy") => t(`questRegister.level.${l}`);

  const Person = ({ p, children }: { p: { name: string | null; avatar_url: string | null }; children: React.ReactNode }) => (
    <li className="flex items-center gap-3 py-2">
      <Avatar className="h-8 w-8"><AvatarImage src={p.avatar_url ?? undefined} /><AvatarFallback>{(p.name ?? "?").slice(0, 1)}</AvatarFallback></Avatar>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );

  return (
    <div className="space-y-10 max-w-2xl">
      {guildId && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold">{t("questRegister.classTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("questRegister.classHint")}</p>
          {classes.length ? (
            <Select value={quest?.class_id ?? NO_CLASS} onValueChange={setClass} disabled={busy === "class"}>
              <SelectTrigger className="max-w-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CLASS}>{t("questRegister.noClass")}</SelectItem>
                {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
                {quest?.class_id && !currentClass && <SelectItem value={quest.class_id}>{t("questRegister.archivedClass")}</SelectItem>}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm text-muted-foreground">{t("questRegister.noClassesYet")}</p>
          )}
          {currentClass?.description && <p className="text-xs text-muted-foreground">{currentClass.description}</p>}
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">{t("questRegister.peopleTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("questRegister.peopleHint")}</p>
          {quest?.closed_at && <p className="text-xs text-muted-foreground mt-1">{t("questRegister.closedHint")}</p>}
        </div>
        <dl className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
          {REGISTER_LEVELS.map((l) => (
            <div key={l}><dt className="inline font-medium text-foreground">{levelLabel(l)}</dt> : <dd className="inline">{t(`questRegister.levelHint.${l}`)}</dd></div>
          ))}
        </dl>

        {!rows.length ? <p className="text-sm text-muted-foreground">{t("questRegister.empty")}</p> : (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const edit = edits[r.user_id] ?? {};
              const shown = registerLevelOf(r);
              const level = edit.level ?? (shown === "legacy" ? undefined : shown);
              const until = edit.until ?? (r.ends_at ? r.ends_at.slice(0, 10) : "");
              const dirty = edit.level !== undefined || edit.until !== undefined;
              const isCreator = r.user_id === quest?.created_by_user_id;
              const pending = !["ACTIVE", "ACCEPTED", "APPROVED", "COMPLETED", "INVITED"].includes(String(r.status ?? "ACTIVE").toUpperCase());
              return (
                <Person key={r.user_id} p={r}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="text-sm font-medium truncate">{r.name ?? t("questRegister.unnamed")}</p>
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {isCreator && <Badge variant="secondary" className="text-[10px]">{t("questRegister.creator")}</Badge>}
                        {shown === "legacy" && (
                          <Badge variant="outline" className="text-[10px]" title={t("questRegister.legacyHint")}>
                            {t("questRegister.legacy", { level: levelLabel(effectiveRegisterLevel(r)) })}
                          </Badge>
                        )}
                        {pending && <Badge variant="outline" className="text-[10px]">{t("questRegister.pending")}</Badge>}
                        {registerExpired(r.ends_at) && <Badge variant="outline" className="text-[10px] text-destructive">{t("questRegister.expired")}</Badge>}
                      </div>
                    </div>
                    <Select value={level} onValueChange={(v) => setEdits((e) => ({ ...e, [r.user_id]: { ...e[r.user_id], level: v as RegisterLevel } }))}>
                      <SelectTrigger className="w-36 h-8 text-xs"><SelectValue placeholder={t("questRegister.chooseLevel")} /></SelectTrigger>
                      <SelectContent>{REGISTER_LEVELS.map((l) => <SelectItem key={l} value={l} className="text-xs">{levelLabel(l)}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="date" value={until} aria-label={t("questRegister.until")} className="w-36 h-8 text-xs"
                      onChange={(e) => setEdits((x) => ({ ...x, [r.user_id]: { ...x[r.user_id], until: e.target.value } }))} />
                    {dirty && (
                      <Button size="sm" className="h-8" disabled={!!busy || !level}
                        onClick={() => setEntry(r.user_id, level!, endOfDayIso(until))}>
                        {busy === r.user_id && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}{t("questRegister.save")}
                      </Button>
                    )}
                    {!isCreator && (
                      <Button size="icon" variant="ghost" className="h-8 w-8" disabled={!!busy} aria-label={t("questRegister.remove")}
                        onClick={() => confirm(t("questRegister.removeConfirm", { name: r.name ?? "" })) && setEntry(r.user_id, null, null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </Person>
              );
            })}
          </ul>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("questRegister.addPerson")} className="pl-8" />
          </div>
          <Select value={newLevel} onValueChange={(v) => setNewLevel(v as RegisterLevel)}>
            <SelectTrigger className="sm:w-36"><SelectValue /></SelectTrigger>
            <SelectContent>{REGISTER_LEVELS.map((l) => <SelectItem key={l} value={l}>{levelLabel(l)}</SelectItem>)}</SelectContent>
          </Select>
          <Input type="date" value={newUntil} min={new Date().toISOString().slice(0, 10)} aria-label={t("questRegister.until")}
            onChange={(e) => setNewUntil(e.target.value)} className="sm:w-40" />
        </div>
        {search.trim().length >= 2 && (
          <ul className="divide-y divide-border">
            {people.filter((p) => !rows.some((r) => r.user_id === p.user_id)).map((p) => (
              <Person key={p.user_id} p={p}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm truncate">{p.name}</p>
                  <Button size="sm" variant="secondary" disabled={!!busy}
                    onClick={() => setEntry(p.user_id, newLevel, endOfDayIso(newUntil)).then(() => setSearch(""))}>
                    {busy === p.user_id ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <UserPlus className="h-3.5 w-3.5 mr-1" />}
                    {t("questRegister.add")}
                  </Button>
                </div>
              </Person>
            ))}
          </ul>
        )}
      </section>

      {guildId && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold">{t("questRegister.linksTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("questRegister.linksHint")}</p>
          </div>
          {!!links.length && (
            <ul className="divide-y divide-border">
              {links.map((l) => (
                <li key={l.id} className="flex items-center gap-2 py-2">
                  {l.entity_type === "GUILD" ? <Shield className="h-4 w-4 text-muted-foreground" /> : <Building2 className="h-4 w-4 text-muted-foreground" />}
                  <span className="text-sm flex-1 truncate">{l.name}</span>
                  <Badge variant="secondary" className="text-[11px]">{t(`questRegister.role.${l.link_type}`)}</Badge>
                  {l.status !== "validated" && <Badge variant="outline" className="text-[11px]">{t(`questRegister.linkStatus.${l.status}`, { defaultValue: l.status })}</Badge>}
                  {/* Une structure qui demande à rejoindre la quête : ses responsables acceptent ou retirent la demande. */}
                  {l.status === "pending" && l.requested_by === "entity" && (
                    <Button size="sm" variant="outline" className="h-8" disabled={!!busy}
                      onClick={async () => { if (await run(`accept:${l.id}`, () => (supabase as any).rpc("decide_guild_link", { p_link_id: l.id, p_action: "accept" }))) refetchLinks(); }}>
                      {t("questRegister.acceptLink")}
                    </Button>
                  )}
                  <Button size="icon" variant="ghost" className="h-8 w-8" disabled={!!busy} aria-label={t("questRegister.remove")}
                    onClick={async () => { if (await run(l.id, () => (supabase as any).rpc("decide_guild_link", { p_link_id: l.id, p_action: "remove" }))) refetchLinks(); }}>
                    {busy === l.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={entitySearch} onChange={(e) => setEntitySearch(e.target.value)} placeholder={t("questRegister.addEntity")} className="pl-8" />
            </div>
            <Select value={newRole} onValueChange={(v) => setNewRole(v as QuestLinkRole)}>
              <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>{QUEST_LINK_ROLES.map((r) => <SelectItem key={r} value={r}>{t(`questRegister.role.${r}`)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {entitySearch.trim().length >= 2 && (
            <ul className="divide-y divide-border">
              {entities.map((e) => (
                <li key={`${e.entity_type}:${e.entity_id}`} className="flex items-center gap-2 py-2">
                  {e.entity_type === "GUILD" ? <Shield className="h-4 w-4 text-muted-foreground" /> : <Building2 className="h-4 w-4 text-muted-foreground" />}
                  <span className="text-sm flex-1 truncate">{e.name}</span>
                  <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => linkEntity(e)}>
                    {busy === `${e.entity_type}:${e.entity_id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Plus className="h-3.5 w-3.5 mr-1" />}
                    {t("questRegister.link")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
