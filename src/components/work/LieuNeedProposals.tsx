import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Lock, MessagesSquare, Plus, Send, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dismissProposal, type AssistantProposal } from "@/lib/assistantProposals";
import { groupByGuild, initialQuest, isLieuNeedProposal, publishLieuNeed, type LieuNeedProposal } from "@/lib/lieuNeedProposals";

const db = supabase as any;

/**
 * Besoins remontés par les entretiens d'un lieu (troistiers.space, décision de PA du 2026-12-14) : un besoin vit dans
 * une quête, jamais seul. La personne choisit la quête du lieu (préréglée sur la suggestion), en crée une ou la
 * propose à la coordination, puis publie ; ou écarte. Contrat : docs/besoins-lieux-space2.md.
 */
export function LieuNeedProposals({ userId }: { userId: string }) {
  const { t } = useTranslation();
  // Même clé et même lecture que la liste de Mon assistant : une décision rafraîchit les deux.
  const { data: rows = [] } = useQuery({
    queryKey: ["assistant-proposals", userId],
    queryFn: async () => {
      const { data, error } = await db.from("assistant_proposals").select("*")
        .order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as AssistantProposal[];
    },
  });
  const needs = rows.filter(isLieuNeedProposal) as LieuNeedProposal[];
  const groups = groupByGuild(needs);
  const guildIds = groups.map(([id]) => id);
  const { data: guildNames = {} } = useQuery({
    queryKey: ["lieu-need-guilds", guildIds],
    enabled: guildIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("guilds").select("id, name").in("id", guildIds);
      return Object.fromEntries((data ?? []).map((g) => [g.id, g.name])) as Record<string, string>;
    },
  });
  if (needs.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border p-4 sm:p-5 space-y-3">
      <h3 className="font-display font-semibold flex items-center gap-2">
        <MessagesSquare className="h-4 w-4 text-primary" />{t("lieuNeeds.title", { count: needs.length })}
      </h3>
      <p className="text-sm text-muted-foreground">{t("lieuNeeds.hint")}</p>
      {groups.map(([guildId, list]) => (
        <LieuBlock key={guildId} userId={userId} guildId={guildId} name={guildNames[guildId] ?? t("assistantTab.guild")} needs={list} />
      ))}
    </section>
  );
}

function LieuBlock({ userId, guildId, name, needs }: { userId: string; guildId: string; name: string; needs: LieuNeedProposal[] }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: quests = [], isLoading } = useQuery({
    queryKey: ["lieu-need-quests", guildId, userId],
    queryFn: async () => {
      const { data, error } = await db.rpc("lieu_need_quests", { p_guild_id: guildId });
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; title: string }>;
    },
  });
  const { data: isAdmin = false } = useQuery({
    queryKey: ["lieu-need-guild-admin", guildId, userId],
    queryFn: async () => {
      const { data } = await db.rpc("is_guild_admin", { _guild_id: guildId, _user_id: userId });
      return data === true;
    },
  });
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [proposing, setProposing] = useState<{ id: string; title: string } | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["assistant-proposals", userId] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
  };
  const run = async (id: string, fn: () => Promise<unknown>, success: string) => {
    setBusy(id);
    try { await fn(); toast.success(success); refresh(); }
    catch (e: any) { toast.error(t("assistantTab.failed"), { description: e?.message }); }
    finally { setBusy(null); }
  };
  const questOf = (p: LieuNeedProposal) => chosen[p.id] ?? initialQuest(p, quests);

  // Pas admin du lieu : la quête est proposée à sa coordination, qui l'active (propose_guild_quest) ; le besoin
  // attend ici, puis se publie dans la quête une fois activée (la personne en devient responsable).
  const proposeQuest = (p: LieuNeedProposal) => {
    if (!proposing?.title.trim()) return;
    return run(p.id, async () => {
      const { error } = await db.rpc("propose_guild_quest", {
        p_guild_id: guildId, p_title: proposing.title.trim(), p_description: p.payload.description ?? null,
        p_why: [p.payload.title, p.source].filter(Boolean).join(" · "), p_assistant: p.assistant ?? null,
      });
      if (error) throw error;
      setProposing(null);
    }, t("lieuNeeds.questProposed"));
  };

  return (
    <div className="rounded-2xl border border-border p-4 space-y-3">
      <Link to={`/guilds/${guildId}`} className="font-medium hover:text-primary">{name}</Link>
      <ul className="space-y-2">
        {needs.map((p) => {
          const questId = questOf(p);
          return (
            <li key={p.id} className="rounded-xl border border-dashed border-border p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-[10px]">{t("assistantTab.kinds.besoin")}</Badge>
                {p.payload.category && <Badge variant="outline" className="text-[10px]">{t(`matchOpportunities.category.${p.payload.category}`, p.payload.category)}</Badge>}
                {p.source_visibility === "interne" && <Badge variant="outline" className="text-[10px] gap-1"><Lock className="h-3 w-3" />{t("assistantTab.internal")}</Badge>}
              </div>
              <div>
                <p className="text-sm font-medium">{p.payload.title}</p>
                {p.payload.description && <p className="text-sm text-muted-foreground whitespace-pre-line mt-0.5">{p.payload.description}</p>}
              </div>
              {p.source && <p className="text-[11px] text-muted-foreground">{t("assistantTab.source")} {p.source}</p>}
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : quests.length > 0 ? (
                <label className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">{t("lieuNeeds.quest")}</span>
                  <select
                    className="h-8 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-xs"
                    value={questId} onChange={(e) => setChosen({ ...chosen, [p.id]: e.target.value })}
                  >
                    <option value="">{t("lieuNeeds.chooseQuest")}</option>
                    {quests.map((q) => (
                      <option key={q.id} value={q.id}>{q.title}{q.id === p.payload.suggested_quest_id ? ` · ${t("lieuNeeds.suggested")}` : ""}</option>
                    ))}
                  </select>
                </label>
              ) : <p className="text-xs text-muted-foreground">{t("lieuNeeds.noQuest")}</p>}
              {proposing?.id === p.id && (
                <div className="flex flex-wrap items-center gap-2">
                  <Input className="h-8 max-w-sm text-sm" maxLength={200} value={proposing.title} aria-label={t("lieuNeeds.questTitle")}
                    onChange={(e) => setProposing({ id: p.id, title: e.target.value })} />
                  <Button size="sm" className="h-8 gap-1" disabled={busy === p.id || !proposing.title.trim()} onClick={() => proposeQuest(p)}>
                    <Send className="h-3.5 w-3.5" />{t("lieuNeeds.sendProposal")}
                  </Button>
                  <span className="basis-full text-[11px] text-muted-foreground">{t("lieuNeeds.proposeHint")}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="h-8 gap-1" disabled={busy === p.id || !questId}
                  onClick={() => run(p.id, () => publishLieuNeed(db, userId, p, questId), t("assistantTab.published"))}>
                  {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{t("assistantTab.publish")}
                </Button>
                {isAdmin ? (
                  <Button asChild size="sm" variant="outline" className="h-8 gap-1">
                    <Link to={`/guilds/${guildId}/quests/new`}><Plus className="h-3.5 w-3.5" />{t("lieuNeeds.createQuest")}</Link>
                  </Button>
                ) : proposing?.id !== p.id && (
                  <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setProposing({ id: p.id, title: p.payload.title })}>
                    <Plus className="h-3.5 w-3.5" />{t("lieuNeeds.proposeQuest")}
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="h-8 gap-1" disabled={busy === p.id}
                  onClick={() => run(p.id, () => dismissProposal(db, p.id), t("lieuNeeds.dismissed"))}>
                  <X className="h-3.5 w-3.5" />{t("assistantTab.dismiss")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
