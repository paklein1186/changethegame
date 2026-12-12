import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, ExternalLink, Loader2, Pencil, Radar, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  applyProposal, appliedHref, autoKinds, dismissProposal, PROPOSAL_KINDS,
  type AssistantProposal, type ProposalKind,
} from "@/lib/assistantProposals";

const db = supabase as any;

/**
 * Mon espace › Mon assistant : ce que l'assistant de la personne (conversation ou agent de veille) propose pour
 * ses quêtes, à publier ou écarter, et les types qu'elle le laisse publier sans elle (décisions de PA, 2026-12-12).
 */
export function AssistantTab({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["assistant-proposals", userId],
    queryFn: async () => {
      const { data, error } = await db.from("assistant_proposals").select("*")
        .order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as AssistantProposal[];
    },
  });
  const questIds = [...new Set(rows.map((r) => r.quest_id))];
  const { data: quests = [] } = useQuery({
    queryKey: ["assistant-proposal-quests", questIds],
    enabled: questIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("quests").select("id, title").in("id", questIds);
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const { data: settings } = useQuery({
    queryKey: ["assistant-settings", userId],
    queryFn: async () => {
      const { data } = await db.from("assistant_settings").select("auto_kinds").eq("user_id", userId).maybeSingle();
      return data as { auto_kinds: string[] } | null;
    },
  });
  const auto = autoKinds(settings);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["assistant-proposals", userId] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
  };

  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Record<string, { title: string; description: string }>>({});
  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status === "applied" || r.status === "auto_applied").slice(0, 10);
  const titleOf = (id: string) => quests.find((q) => q.id === id)?.title ?? t("assistantTab.quest");

  const setAuto = async (kind: ProposalKind, on: boolean) => {
    const next = on ? [...new Set([...auto, kind])] : auto.filter((k) => k !== kind);
    const { error } = await db.from("assistant_settings").upsert({ user_id: userId, auto_kinds: next, updated_at: new Date().toISOString() });
    if (error) { toast.error(t("assistantTab.failed"), { description: error.message }); return; }
    qc.invalidateQueries({ queryKey: ["assistant-settings", userId] });
  };

  const publish = async (p: AssistantProposal) => {
    setBusy(p.id);
    try {
      const edit = editing[p.id];
      let proposal = p;
      if (edit) {
        const payload = { ...p.payload, title: edit.title.trim(), description: edit.description.trim() || undefined };
        const { error } = await db.from("assistant_proposals").update({ payload }).eq("id", p.id);
        if (error) throw error;
        proposal = { ...p, payload };
      }
      await applyProposal(db, userId, proposal);
      toast.success(t("assistantTab.published"));
      setEditing(({ [p.id]: _, ...rest }) => rest);
      refresh();
    } catch (e: any) {
      toast.error(t("assistantTab.failed"), { description: e?.message });
    } finally { setBusy(null); }
  };
  const dismiss = async (p: AssistantProposal) => {
    setBusy(p.id);
    try { await dismissProposal(db, p.id); refresh(); }
    catch (e: any) { toast.error(t("assistantTab.failed"), { description: e?.message }); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-2">
        <h3 className="font-display font-semibold flex items-center gap-2"><Bot className="h-4 w-4 text-primary" />{t("assistantTab.title")}</h3>
        <p className="text-sm text-muted-foreground">{t("assistantTab.intro")} <Link to="/integrer" className="text-primary hover:underline">{t("assistantTab.connect")}</Link></p>
      </section>

      <section className="space-y-3">
        <h3 className="font-display font-semibold">{t("assistantTab.pendingTitle", { count: pending.length })}</h3>
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          : pending.length === 0 ? <p className="text-sm text-muted-foreground">{t("assistantTab.none")}</p>
          : questIds.filter((q) => pending.some((p) => p.quest_id === q)).map((qid) => (
            <div key={qid} className="rounded-2xl border border-border p-4 space-y-3">
              <Link to={`/quests/${qid}`} className="font-medium hover:text-primary">{titleOf(qid)}</Link>
              <ul className="space-y-2">
                {pending.filter((p) => p.quest_id === qid).map((p) => {
                  const edit = editing[p.id];
                  return (
                    <li key={p.id} className="rounded-xl border border-dashed border-border p-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px]">{t(`assistantTab.kinds.${p.kind}`)}</Badge>
                        {p.origin === "veille" && <Badge variant="outline" className="text-[10px] gap-1"><Radar className="h-3 w-3" />{t("assistantTab.watch")}</Badge>}
                        {p.payload.category && p.kind === "besoin" && <Badge variant="outline" className="text-[10px]">{t(`matchOpportunities.category.${p.payload.category}`, p.payload.category)}</Badge>}
                        {p.payload.resource_kind && p.kind === "ressource" && <Badge variant="outline" className="text-[10px]">{t(`questResources.kinds.${p.payload.resource_kind}`)}</Badge>}
                      </div>
                      {edit ? (
                        <div className="space-y-2">
                          <Input value={edit.title} maxLength={200} onChange={(e) => setEditing({ ...editing, [p.id]: { ...edit, title: e.target.value } })} />
                          <Textarea rows={4} maxLength={5000} value={edit.description} onChange={(e) => setEditing({ ...editing, [p.id]: { ...edit, description: e.target.value } })} />
                        </div>
                      ) : (
                        <div>
                          <p className="text-sm font-medium">{p.payload.title}</p>
                          {p.payload.description && <p className="text-sm text-muted-foreground whitespace-pre-line mt-0.5">{p.payload.description}</p>}
                        </div>
                      )}
                      {p.source && <p className="text-[11px] text-muted-foreground">{t("assistantTab.source")} {/^https:\/\//.test(p.source)
                        ? <a href={p.source} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-0.5">{p.source.replace(/^https:\/\//, "").slice(0, 60)}<ExternalLink className="h-3 w-3" /></a>
                        : p.source}</p>}
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" className="h-8 gap-1" disabled={busy === p.id || (edit && !edit.title.trim())} onClick={() => publish(p)}>
                          {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{t("assistantTab.publish")}
                        </Button>
                        {!edit && <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setEditing({ ...editing, [p.id]: { title: p.payload.title, description: p.payload.description ?? "" } })}><Pencil className="h-3.5 w-3.5" />{t("assistantTab.edit")}</Button>}
                        <Button size="sm" variant="ghost" className="h-8 gap-1" disabled={busy === p.id} onClick={() => dismiss(p)}><X className="h-3.5 w-3.5" />{t("assistantTab.dismiss")}</Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
      </section>

      <section className="rounded-2xl border border-border p-4 sm:p-5 space-y-3">
        <h3 className="font-display font-semibold">{t("assistantTab.autoTitle")}</h3>
        <p className="text-sm text-muted-foreground">{t("assistantTab.autoHint")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROPOSAL_KINDS.map((k) => (
            <label key={k} className="flex items-start gap-2 text-sm cursor-pointer">
              <Checkbox checked={auto.includes(k)} onCheckedChange={(v) => setAuto(k, v === true)} className="mt-0.5" />
              <span><span className="font-medium">{t(`assistantTab.kinds.${k}`)}</span><span className="block text-xs text-muted-foreground">{t(`assistantTab.autoKinds.${k}`)}</span></span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("assistantTab.autoNever")}</p>
      </section>

      {done.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display font-semibold">{t("assistantTab.doneTitle")}</h3>
          <ul className="space-y-1">
            {done.map((p) => (
              <li key={p.id} className="text-sm flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[10px]">{t(`assistantTab.kinds.${p.kind}`)}</Badge>
                <Link to={appliedHref(p)} className="hover:text-primary">{p.payload.title}</Link>
                <span className="text-xs text-muted-foreground">· {titleOf(p.quest_id)}{p.status === "auto_applied" ? ` · ${t("assistantTab.auto")}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
