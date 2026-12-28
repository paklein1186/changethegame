import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

interface Proposal {
  id: string;
  title: string;
  description: string | null;
  why: string | null;
  assistant: string | null;
  status: "pending" | "accepted" | "declined" | "withdrawn";
  proposed_by: string;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  decision_note: string | null;
  quest_id: string | null;
}

/**
 * Quêtes proposées à la guilde par ses membres, souvent par leur assistant IA (décision de PA, 11/12) : la
 * coordination les active ou les refuse. Activer crée la quête dans la guilde, au nom de la personne qui l'a proposée,
 * qui en devient responsable (decide_guild_quest_proposal). Celle d'un admin de la guilde est activée dès sa proposition
 * (PA, 2026-12-15) : elle n'apparaît que dans l'historique, marquée « Activée directement ».
 */
export function GuildQuestProposals({ guildId }: { guildId: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["guild-quest-proposals", guildId],
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("guild_quest_proposals")
        .select("id, title, description, why, assistant, status, proposed_by, created_at, decided_at, decided_by, decision_note, quest_id")
        .eq("guild_id", guildId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      const proposals = (rows ?? []) as Proposal[];
      const ids = [...new Set(proposals.map((p) => p.proposed_by))];
      const { data: people } = ids.length
        ? await supabase.from("profiles").select("user_id, name").in("user_id", ids)
        : { data: [] as { user_id: string; name: string | null }[] };
      const names = new Map((people ?? []).map((p) => [p.user_id, p.name ?? ""]));
      // Reprises d'une autre quête : lues à part, pour que la page marche avant la migration 20270119490000.
      const { data: taken } = await (supabase as any).from("guild_quest_proposals")
        .select("id, source_title:reprise->>source_title").eq("guild_id", guildId).eq("status", "pending").not("reprise", "is", null);
      const reprises = new Map(((taken ?? []) as { id: string; source_title: string }[]).map((r) => [r.id, r.source_title]));
      return { proposals, names, reprises };
    },
  });

  const decide = async (p: Proposal, action: "accept" | "decline") => {
    setBusy(`${action}:${p.id}`);
    const { data: questId, error } = await supabase.rpc("decide_guild_quest_proposal", {
      p_proposal_id: p.id, p_action: action, p_note: notes[p.id]?.trim() || undefined,
    });
    setBusy(null);
    if (error) { toast({ title: t("guildQuestProposals.failed"), description: error.message, variant: "destructive" }); return; }
    toast({ title: t(action === "accept" ? "guildQuestProposals.accepted" : "guildQuestProposals.declined") });
    qc.invalidateQueries({ queryKey: ["guild-quest-proposals", guildId] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
    if (action === "accept" && questId) qc.invalidateQueries({ queryKey: ["guild-quests", guildId] });
  };

  const fmt = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  const proposals = data?.proposals ?? [];
  const pending = proposals.filter((p) => p.status === "pending");
  const decided = proposals.filter((p) => p.status !== "pending");
  const who = (p: Proposal) => data?.names.get(p.proposed_by) || t("guildQuestProposals.aMember");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold">{t("guildQuestProposals.title")}</h2>
        <p className="text-sm text-muted-foreground mt-1">{t("guildQuestProposals.intro")}</p>
      </div>

      {pending.length === 0 && <p className="text-sm text-muted-foreground">{t("guildQuestProposals.none")}</p>}
      {pending.map((p) => (
        <article key={p.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div>
            <h3 className="font-semibold">{p.title}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("guildQuestProposals.by", { name: who(p), date: fmt(p.created_at) })}
              {p.assistant && ` · ${t("guildQuestProposals.via", { assistant: p.assistant })}`}
            </p>
          </div>
          {data?.reprises.has(p.id) && <p className="text-sm">{t("questReprise.inspiredBy")} « {data.reprises.get(p.id)} »</p>}
          {p.description && <p className="text-sm whitespace-pre-line">{p.description}</p>}
          {p.why && (
            <p className="text-sm whitespace-pre-line">
              <span className="font-medium">{t(data?.reprises.has(p.id) ? "questReprise.whatChangesHere" : "guildQuestProposals.why")}</span> {p.why}
            </p>
          )}
          <Textarea value={notes[p.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
            rows={2} maxLength={1000} placeholder={t("guildQuestProposals.notePlaceholder")} aria-label={t("guildQuestProposals.notePlaceholder")} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!!busy} onClick={() => decide(p, "accept")}>
              {busy === `accept:${p.id}` ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Check className="h-4 w-4 mr-1" />}
              {t("guildQuestProposals.accept")}
            </Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => decide(p, "decline")}>
              {busy === `decline:${p.id}` ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <X className="h-4 w-4 mr-1" />}
              {t("guildQuestProposals.decline")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("guildQuestProposals.acceptHint", { name: who(p) })}</p>
        </article>
      ))}

      {decided.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">{t("guildQuestProposals.history")}</h3>
          <ul className="divide-y divide-border">
            {decided.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="flex-1 min-w-0 truncate">{p.title} <span className="text-muted-foreground">· {who(p)}</span></span>
                <Badge variant="outline" className="text-[11px]">
                  {t(p.status === "accepted" && p.decided_by === p.proposed_by ? "guildQuestProposals.status.selfActivated" : `guildQuestProposals.status.${p.status}`)}
                </Badge>
                {p.quest_id && <Link className="text-xs text-primary underline" to={`/quests/${p.quest_id}`}>{t("guildQuestProposals.open")}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
