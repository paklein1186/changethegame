import { AssumedNeedsReview } from "@/components/work/AssumedNeedsReview";
import { MyAgentsStrip } from "@/components/work/MyAgentsStrip";
import { ProfileAgentsTab } from "@/components/profile/ProfileAgentsTab";
import { LieuNeedProposals } from "@/components/work/LieuNeedProposals";
import { MethodologyProposals, type MethodologyEdit } from "@/components/work/MethodologyProposals";
import { isLieuNeedProposal } from "@/lib/lieuNeedProposals";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, ChevronDown, Copy, ExternalLink, Loader2, Lock, Network, Pause, Pencil, Play, Radar, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AUTO_KINDS, applyProposal, appliedHref, autoKinds, dismissProposal, invitationText, markInvited,
  type AssistantProposal, type ProposalKind,
} from "@/lib/assistantProposals";
import { WatchSettings } from "@/components/work/WatchSettings";
import { BulkBar, ReviewModeSwitch, ReviewProgress, useReviewMode } from "@/components/work/ReviewControls";
import { cn } from "@/lib/utils";
import { cadenceCron, isWatchLimitError, watchPrompt, WATCH_ACTIVE_LIMIT, WATCH_CADENCES, type AssistantWatch } from "@/lib/assistantWatch";
import { actorAction, actorPagePath, actorSummary, actorsToAdd, addActorToNetwork, type ActorMatch } from "@/lib/assistantActors";
import { enrichActorCompaniesInTurn, enrichActorCompany } from "@/lib/actorEnrichment";

const db = supabase as any;

/** Où va une proposition : une quête ou une guilde. */
const targetOf = (p: AssistantProposal) => (p.quest_id ? `q:${p.quest_id}` : `g:${p.guild_id}`);

/**
 * Mon espace › Mon assistant : ce que l'assistant de la personne (conversation ou agent de veille) propose pour
 * ses quêtes et ses guildes, à publier ou écarter, les types qu'elle le laisse publier sans elle, et ses veilles
 * (décisions de PA, 2026-12-12).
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
  const { data: watches = [] } = useQuery({
    queryKey: ["assistant-watches", userId],
    queryFn: async () => {
      const { data } = await db.from("assistant_watches").select("*").order("created_at");
      return (data ?? []) as AssistantWatch[];
    },
  });
  const questIds = [...new Set([...rows.map((r) => r.quest_id), ...watches.flatMap((w) => w.quest_ids)].filter(Boolean))] as string[];
  const guildIds = [...new Set([...rows.map((r) => r.guild_id), ...watches.map((w) => w.guild_id)].filter(Boolean))] as string[];
  // Nom et image de chaque quête ou guilde visée : l'image aide à reconnaître d'un coup d'œil (PA, 28/12).
  const { data: targetsInfo = {} } = useQuery({
    queryKey: ["assistant-proposal-targets", questIds, guildIds],
    enabled: questIds.length + guildIds.length > 0,
    queryFn: async () => {
      const out: Record<string, { name: string; image: string | null; guildName?: string | null }> = {};
      if (questIds.length) {
        // La guilde de la quête aide à savoir à quoi s'ajoute un besoin (PA, 28/12).
        const { data } = await supabase.from("quests").select("id, title, cover_image_url, guilds(name, logo_url)").in("id", questIds);
        for (const q of (data ?? []) as any[]) out[`q:${q.id}`] = { name: q.title, image: q.cover_image_url ?? q.guilds?.logo_url ?? null, guildName: q.guilds?.name ?? null };
      }
      if (guildIds.length) {
        const { data } = await supabase.from("guilds").select("id, name, logo_url").in("id", guildIds);
        for (const g of data ?? []) out[`g:${g.id}`] = { name: g.name, image: g.logo_url ?? null };
      }
      return out;
    },
  });
  const connected = watches.some((w) => !!w.last_run_at) || rows.length > 0;
  const names: Record<string, string> = Object.fromEntries(Object.entries(targetsInfo).map(([k, v]) => [k, v.name]));
  const { data: settings } = useQuery({
    queryKey: ["assistant-settings", userId],
    queryFn: async () => {
      const { data } = await db.from("assistant_settings").select("auto_kinds, auto_internal").eq("user_id", userId).maybeSingle();
      return data as { auto_kinds: string[]; auto_internal: boolean } | null;
    },
  });
  const auto = autoKinds(settings);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["assistant-proposals", userId] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
  };

  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Record<string, { title: string; description: string }>>({});
  // Les acteurs sans fiche reliée ont leur propre carte (à ajouter au réseau, d'un clic) ; déjà invités compris.
  const { toAdd, invited } = actorsToAdd(rows);
  const unresolved = new Set([...toAdd, ...invited].map((p) => p.id));
  // Les méthodologies proposées n'ont ni quête ni guilde : elles ont leur propre carte.
  const methodologies = rows.filter((r) => r.status === "pending" && r.kind === "methodologie");
  const pending = rows.filter((r) => r.status === "pending" && r.kind !== "methodologie" && !unresolved.has(r.id) && !isLieuNeedProposal(r));
  const done = rows.filter((r) => (r.status === "applied" || r.status === "auto_applied") && !unresolved.has(r.id)).slice(0, 10);
  const { data: matchRows = [] } = useQuery({
    queryKey: ["assistant-actor-matches", userId, [...unresolved].sort()],
    enabled: unresolved.size > 0,
    queryFn: async () => {
      const { data, error } = await db.rpc("my_assistant_actor_matches");
      if (error) throw error;
      return (data ?? []) as ActorMatch[];
    },
  });
  const matches = new Map(matchRows.map((m) => [m.proposal_id, m]));
  const targets = [...new Set(pending.map(targetOf))];
  const nameOf = (key: string) => names[key] ?? t(key.startsWith("q:") ? "assistantTab.quest" : "assistantTab.guild");
  const hrefOf = (key: string) => (key.startsWith("q:") ? `/quests/${key.slice(2)}` : `/guilds/${key.slice(2)}`);

  const saveSettings = async (patch: { auto_kinds?: string[]; auto_internal?: boolean }) => {
    const { error } = await db.from("assistant_settings").upsert({
      user_id: userId, auto_kinds: auto, auto_internal: settings?.auto_internal === true, ...patch, updated_at: new Date().toISOString(),
    });
    if (error) { toast.error(t("assistantTab.failed"), { description: error.message }); return; }
    qc.invalidateQueries({ queryKey: ["assistant-settings", userId] });
  };
  const setAuto = (kind: ProposalKind, on: boolean) =>
    saveSettings({ auto_kinds: on ? [...new Set([...auto, kind])] : auto.filter((k) => k !== kind) });

  const run = async (id: string, fn: () => Promise<unknown>, success?: string) => {
    setBusy(id);
    try { await fn(); if (success) toast.success(success); refresh(); }
    catch (e: any) { toast.error(t("assistantTab.failed"), { description: e?.message }); }
    finally { setBusy(null); }
  };

  const publish = (p: AssistantProposal) => run(p.id, async () => {
    const edit = editing[p.id];
    let proposal = p;
    if (edit) {
      const payload = { ...p.payload, title: edit.title.trim(), description: edit.description.trim() || undefined };
      const { error } = await db.from("assistant_proposals").update({ payload }).eq("id", p.id);
      if (error) throw error;
      proposal = { ...p, payload };
    }
    await applyProposal(db, userId, proposal);
    setEditing(({ [p.id]: _, ...rest }) => rest);
  }, t("assistantTab.published"));

  const createMethodology = (p: AssistantProposal, edit?: MethodologyEdit) => run(p.id, async () => {
    let proposal = p;
    if (edit) {
      const payload = { ...p.payload, title: edit.title.trim(), summary: edit.summary.trim() || undefined, description: edit.description.trim() || undefined };
      const { error } = await db.from("assistant_proposals").update({ payload }).eq("id", p.id);
      if (error) throw error;
      proposal = { ...p, payload };
    }
    await applyProposal(db, userId, proposal);
    qc.invalidateQueries({ queryKey: ["methodologies"] });
  }, t("methodologyProposals.created"));

  const publishLabel = (p: AssistantProposal) => {
    if (p.kind === "projet") return t(p.payload.route === "create" ? "assistantTab.projectCreate" : "assistantTab.projectPropose");
    // Ici, un acteur a déjà sa fiche : ceux qui n'en ont pas sont dans « Acteurs à ajouter au réseau ».
    if (p.kind === "acteur") return t("assistantTab.actorLink");
    return t("assistantTab.publish");
  };

  // La fiche ajoutée est complétée depuis son site (description, logo, thèmes) en arrière-plan, sans retenir le clic ;
  // la base n'accepte que la personne qui vient de l'ajouter, et seulement une fiche sans gestionnaire.
  const refreshNetwork = () => {
    qc.invalidateQueries({ queryKey: ["guild-network"] });
    qc.invalidateQueries({ queryKey: ["entity-links"] });
  };
  const addActor = (p: AssistantProposal) => run(p.id, async () => {
    const added = await addActorToNetwork(db, p.id, actorAction(matches.get(p.id)));
    toast.success(t(added.created ? "assistantTab.actorCreated" : added.link_status === "validated" ? "assistantTab.actorAdded" : "assistantTab.actorRequested", { name: added.name }));
    refreshNetwork();
    if (added.entity_type === "COMPANY") {
      void enrichActorCompany(added.entity_id).then((o) => { if (o?.filled?.length) refreshNetwork(); });
    }
  });
  const addAll = async (list: AssistantProposal[]) => {
    setBusy("all");
    let added = 0;
    const failures: string[] = [];
    const companies: string[] = [];
    for (const p of list) {
      try {
        const a = await addActorToNetwork(db, p.id, actorAction(matches.get(p.id)));
        added += 1;
        if (a.entity_type === "COMPANY") companies.push(a.entity_id);
      }
      catch (e: any) { failures.push(`${p.payload.title} : ${e?.message ?? ""}`); }
    }
    if (companies.length) void enrichActorCompaniesInTurn(companies, (o) => { if (o?.filled?.length) refreshNetwork(); });
    setBusy(null);
    if (added) toast.success(t("assistantTab.actorsAdded", { count: added }));
    if (failures.length) toast.error(t("assistantTab.failed"), { description: failures.join("\n") });
    refresh();
    qc.invalidateQueries({ queryKey: ["guild-network"] });
    qc.invalidateQueries({ queryKey: ["entity-links"] });
  };

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(t("assistantTab.copied")); }
    catch { toast.error(t("assistantTab.failed")); }
  };

  const updateWatch = async (w: AssistantWatch, patch: Partial<AssistantWatch>) => {
    const { error } = await db.from("assistant_watches").update(patch).eq("id", w.id).select("id");
    if (error && isWatchLimitError(error)) { toast.error(t("assistantTab.watches.activeLimit", { count: WATCH_ACTIVE_LIMIT })); return; }
    if (error) { toast.error(t("assistantTab.failed"), { description: error.message }); return; }
    qc.invalidateQueries({ queryKey: ["assistant-watches", userId] });
  };
  const deleteWatch = async (w: AssistantWatch) => {
    const { error } = await db.from("assistant_watches").delete().eq("id", w.id);
    if (error) { toast.error(t("assistantTab.failed"), { description: error.message }); return; }
    toast.success(t("assistantTab.watches.deleted"));
    qc.invalidateQueries({ queryKey: ["assistant-watches", userId] });
  };

  const targetHeader = (key: string) => (
    <Link to={hrefOf(key)} className="flex items-center gap-3 rounded-lg hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {targetsInfo[key]?.image
        ? <img src={targetsInfo[key]!.image!} alt="" className="h-11 w-11 shrink-0 rounded-lg bg-muted object-cover" loading="lazy" />
        : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">{nameOf(key).slice(0, 1).toUpperCase()}</span>}
      <span className="min-w-0">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {[t(key.startsWith("q:") ? "assistantTab.addTo.quest" : "assistantTab.addTo.guild"), targetsInfo[key]?.guildName].filter(Boolean).join(" · ")}
        </span>
        <span className="block truncate font-medium">{nameOf(key)}</span>
      </span>
      <Badge variant="secondary" className="ml-auto shrink-0 tabular-nums">{pending.filter((p) => targetOf(p) === key).length}</Badge>
    </Link>
  );

  const proposalItem = (p: AssistantProposal, selectable: boolean) => {
    const edit = editing[p.id];
    return (
      <li key={p.id} className={cn("rounded-xl border border-dashed border-border p-3 space-y-2", selectable && selected.has(p.id) && "border-primary bg-primary/[0.03]")}>
        <div className="flex flex-wrap items-center gap-1.5">
          {selectable && (
            <Checkbox checked={selected.has(p.id)} onCheckedChange={(v) => toggleSelected(p.id, v === true)}
              aria-label={t("assistantTab.review.select", { title: p.payload.title })} className="mr-1" />
          )}
          <Badge variant="secondary" className="text-[11px]">{t(`assistantTab.kinds.${p.kind}`)}</Badge>
          {p.origin === "veille" && <Badge variant="outline" className="text-[11px] gap-1"><Radar className="h-3 w-3" />{t("assistantTab.watch")}</Badge>}
          {p.source_visibility === "interne" && <Badge variant="outline" className="text-[11px] gap-1"><Lock className="h-3 w-3" />{t("assistantTab.internal")}</Badge>}
          {p.payload.category && p.kind === "besoin" && <Badge variant="outline" className="text-[11px]">{t(`matchOpportunities.category.${p.payload.category}`, p.payload.category)}</Badge>}
          {p.payload.resource_kind && p.kind === "ressource" && <Badge variant="outline" className="text-[11px]">{t(`questResources.kinds.${p.payload.resource_kind}`)}</Badge>}
          {p.kind === "projet" && p.payload.nature && <Badge variant="outline" className="text-[11px]">{t(`assistantTab.natures.${p.payload.nature}`)}</Badge>}
          {p.kind === "acteur" && p.payload.role && <Badge variant="outline" className="text-[11px]">{t(`assistantTab.roles.${p.payload.role}`)}</Badge>}
          {p.kind === "acteur" && <span className="text-[11px] text-muted-foreground">{t("assistantTab.onPlatform")}</span>}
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
            {p.payload.url && <a href={p.payload.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline inline-flex items-center gap-0.5">{p.payload.url.replace(/^https:\/\//, "").slice(0, 60)}<ExternalLink className="h-3 w-3" /></a>}
          </div>
        )}
        {p.source && <p className="text-[11px] text-muted-foreground">{t("assistantTab.source")} {/^https:\/\//.test(p.source)
          ? <a href={p.source} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-0.5">{p.source.replace(/^https:\/\//, "").slice(0, 60)}<ExternalLink className="h-3 w-3" /></a>
          : p.source}</p>}
        {p.kind === "projet" && <p className="text-[11px] text-muted-foreground">{t(p.payload.route === "create" ? "assistantTab.projectCreateHint" : "assistantTab.projectProposeHint")}</p>}
        <div className="flex flex-wrap gap-2 [&>button]:h-10 sm:[&>button]:h-8">
          <Button size="sm" className="h-8 gap-1 flex-1 sm:flex-none" disabled={busy === p.id || (edit && !edit.title.trim())} onClick={() => publish(p)}>
            {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{publishLabel(p)}
          </Button>
          {!edit && <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setEditing({ ...editing, [p.id]: { title: p.payload.title, description: p.payload.description ?? "" } })}><Pencil className="h-3.5 w-3.5" />{t("assistantTab.edit")}</Button>}
          <Button size="sm" variant="ghost" className="h-8 gap-1" disabled={busy === p.id} onClick={() => run(p.id, () => dismissProposal(db, p.id))}><X className="h-3.5 w-3.5" />{t("assistantTab.dismiss")}</Button>
        </div>
      </li>
    );
  };

  // Revue une par une ou en liste avec sélection (PA, 28/12) ; le choix est gardé sur l'appareil.
  const [mode, setMode] = useReviewMode(`assistant-review-mode-${userId}`);
  const [step, setStep] = useState(0);
  const stepIndex = Math.min(Math.max(step, 0), Math.max(pending.length - 1, 0));
  const current = pending[stepIndex];
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const toggleSelected = (id: string, on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  // Une à une, dans l'ordre affiché : chaque publication passe par les mêmes écritures qu'un clic seul.
  const bulk = async (action: "publish" | "dismiss") => {
    const chosen = pending.filter((p) => selected.has(p.id));
    setBulkBusy(true);
    let ok = 0;
    for (const p of chosen) {
      try {
        if (action === "publish") await applyProposal(db, userId, p); else await dismissProposal(db, p.id);
        ok += 1;
      } catch { /* compté dans les échecs */ }
    }
    setBulkBusy(false);
    setSelected(new Set());
    refresh();
    if (ok === chosen.length) toast.success(t(action === "publish" ? "assistantTab.review.publishedMany" : "assistantTab.review.dismissedMany", { count: ok }));
    else toast.error(t("assistantTab.review.partial", { ok, total: chosen.length }));
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-2">
        <h2 className="font-display font-semibold flex items-center gap-2"><Bot className="h-4 w-4 text-primary" />{t("assistantTab.title")}</h2>
        {/* Une veille qui tourne ou des propositions reçues : l'assistant est branché, on propose le réglage (PA, 28/12). */}
        <p className="text-sm text-muted-foreground">{t("assistantTab.intro")} {connected
          ? <a href="#mes-veilles" onClick={() => { const d = document.getElementById("mes-veilles") as HTMLDetailsElement | null; if (d) d.open = true; }} className="text-primary hover:underline">{t("assistantTab.tuneWatches")}</a>
          : <Link to="/integrer" className="text-primary hover:underline">{t("assistantTab.connect")}</Link>}</p>
      </section>

      {/* Ordre (PA, 28/12) : ce qui s'ajoute aux quêtes et aux guildes d'abord, puis les besoins supposés, les acteurs,
          les agents, et les veilles en bas. */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-semibold">{t("assistantTab.pendingTitle", { count: pending.length })}</h2>
          {pending.length > 1 && <ReviewModeSwitch mode={mode} onChange={setMode} />}
        </div>
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          : pending.length === 0 ? <p className="text-sm text-muted-foreground">{t("assistantTab.none")}</p>
          : mode === "steps" && current ? (
            // Une proposition à la fois (PA, 28/12) : publier, modifier, écarter ou passer, puis la suivante vient seule.
            <div className="rounded-2xl border border-border p-3 sm:p-4 space-y-3">
              <ReviewProgress index={stepIndex} total={pending.length} onPrev={() => setStep(stepIndex - 1)} onNext={() => setStep(stepIndex + 1)} />
              {targetHeader(targetOf(current))}
              <ul>{proposalItem(current, false)}</ul>
            </div>
          ) : (
            <>
              {targets.map((key) => {
                const items = pending.filter((p) => targetOf(p) === key);
                const allOn = items.every((p) => selected.has(p.id));
                return (
                  <div key={key} className="rounded-2xl border border-border p-3 sm:p-4 space-y-3">
                    {targetHeader(key)}
                    <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <Checkbox checked={allOn} onCheckedChange={(v) => items.forEach((p) => toggleSelected(p.id, v === true))} />
                      {t("assistantTab.review.selectGroup", { count: items.length })}
                    </label>
                    <ul className="space-y-2">{items.map((p) => proposalItem(p, true))}</ul>
                  </div>
                );
              })}
              {selected.size > 0 && (
                <BulkBar count={selected.size} busy={bulkBusy} onClear={() => setSelected(new Set())}
                  actions={[
                    { label: t("assistantTab.review.publishSelected", { count: selected.size }), icon: "check", onClick: () => void bulk("publish") },
                    { label: t("assistantTab.review.dismissSelected", { count: selected.size }), icon: "x", variant: "ghost", onClick: () => void bulk("dismiss") },
                  ]} />
              )}
            </>
          )}
      </section>


      <AssumedNeedsReview userId={userId} />
      <LieuNeedProposals userId={userId} />

      <MethodologyProposals proposals={methodologies} busy={busy} onCreate={createMethodology}
        onDismiss={(p) => run(p.id, () => dismissProposal(db, p.id))} />

      {toAdd.length + invited.length > 0 && (() => {
        const addable = [...toAdd, ...invited].filter((p) => matches.get(p.id)?.can_add);
        const actorRow = (p: AssistantProposal, wasInvited: boolean) => {
          const match = matches.get(p.id);
          const action = actorAction(match);
          const target = nameOf(targetOf(p));
          const summary = actorSummary(p.payload.description);
          const page = action.kind === "link" ? `${window.location.origin}${actorPagePath(action.entityType, action.entityId)}` : "";
          return (
            <li key={p.id} className="rounded-xl border border-dashed border-border p-3 space-y-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.payload.title}</span>
                {p.payload.role && <Badge variant="outline" className="text-[11px]">{t(`assistantTab.roles.${p.payload.role}`)}</Badge>}
                <span className="text-xs text-muted-foreground">· {target}</span>
                {p.payload.url && <a href={p.payload.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">{t("assistantTab.website")}</a>}
              </div>
              {summary && <p className="text-sm">{summary}</p>}
              <p className="text-xs text-muted-foreground">
                {action.kind === "link"
                  ? <>{t("assistantTab.actorFound")} <Link to={actorPagePath(action.entityType, action.entityId)} className="text-primary hover:underline">{action.name}</Link></>
                  : t("assistantTab.actorNoPage")}
              </p>
              {match && !match.can_add && <p className="text-xs text-muted-foreground">{t(p.quest_id ? "assistantTab.actorQuestLeadsOnly" : "assistantTab.actorAdminsOnly")}</p>}
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" className="h-9 sm:h-7 gap-1" disabled={busy !== null || !match?.can_add} onClick={() => addActor(p)}>
                  {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Network className="h-3.5 w-3.5" />}
                  {t(action.kind === "link" ? "assistantTab.actorAddExisting" : "assistantTab.actorCreateAndAdd")}
                </Button>
                <Button size="sm" variant="outline" className="h-9 sm:h-7 gap-1" onClick={() => copy(invitationText(p.payload.title, target, window.location.origin, page))}><Copy className="h-3.5 w-3.5" />{t("assistantTab.copyInvitation")}</Button>
                {!wasInvited && <Button size="sm" variant="ghost" className="h-9 sm:h-7 gap-1" disabled={busy !== null} onClick={() => run(p.id, () => markInvited(db, p.id))}><Check className="h-3.5 w-3.5" />{t("assistantTab.invited")}</Button>}
                <Button size="sm" variant="ghost" className="h-9 sm:h-7" aria-label={t("assistantTab.dismiss")} disabled={busy !== null} onClick={() => run(p.id, () => dismissProposal(db, p.id))}><X className="h-3.5 w-3.5" /></Button>
              </div>
            </li>
          );
        };
        return (
          <section className="rounded-2xl border border-border p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-semibold flex items-center gap-2"><Network className="h-4 w-4 text-primary" />{t("assistantTab.actorsTitle", { count: toAdd.length + invited.length })}</h2>
              {addable.length > 1 && (
                <Button size="sm" variant="outline" className="h-8 gap-1 ml-auto" disabled={busy !== null} onClick={() => addAll(addable)}>
                  {busy === "all" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Network className="h-3.5 w-3.5" />}{t("assistantTab.actorsAddAll", { count: addable.length })}
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{t("assistantTab.actorsHint")}</p>
            {toAdd.length > 0 && <ul className="space-y-2">{toAdd.map((p) => actorRow(p, false))}</ul>}
            {invited.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-semibold">{t("assistantTab.actorsInvited", { count: invited.length })}</h4>
                <ul className="space-y-2">{invited.map((p) => actorRow(p, true))}</ul>
              </div>
            )}
          </section>
        );
      })()}

      <MyAgentsStrip userId={userId} />
      {/* L'ancien onglet « Agentique » du profil : replié, on l'ouvre si on veut (PA, 28/12). */}
      <details className="group rounded-2xl border border-border p-4 sm:p-5 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t("assistantTab.agents.usable")}
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-4"><ProfileAgentsTab userId={userId} /></div>
      </details>

      {/* Les veilles se règlent rarement : en bas, repliées quand il y en a (PA, 28/12). */}
      <details id="mes-veilles" open={watches.length === 0} className="group scroll-mt-20 rounded-2xl border border-border p-4 sm:p-5 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <h2 className="font-display font-semibold flex items-center gap-2"><Radar className="h-4 w-4 text-primary" />{t("assistantTab.watches.title")}</h2>
          {watches.length > 0 && <Badge variant="secondary" className="tabular-nums">{watches.length}</Badge>}
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-3 space-y-3">
        <p className="text-sm text-muted-foreground">{t(watches.some((w) => w.last_run_at) ? "assistantTab.watches.hintRunning" : "assistantTab.watches.hint")}</p>
        <p className="text-xs text-muted-foreground">{t("assistantTab.watches.limitHint", { count: WATCH_ACTIVE_LIMIT })}</p>
        {watches.length === 0 ? <p className="text-sm text-muted-foreground">{t("assistantTab.watches.none")}</p> : (
          <ul className="space-y-3">
            {watches.map((w) => (
              <li key={w.id} className="rounded-xl border border-border p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{w.label}</span>
                  {!w.active && <Badge variant="outline" className="text-[11px]">{t("assistantTab.watches.paused")}</Badge>}
                  <select
                    className="ml-auto h-8 rounded-md border border-input bg-background px-2 text-xs"
                    value={w.cadence} aria-label={t("assistantTab.watches.cadence")}
                    onChange={(e) => updateWatch(w, { cadence: e.target.value as AssistantWatch["cadence"] })}
                  >
                    {WATCH_CADENCES.map((c) => <option key={c} value={c}>{t(`assistantTab.watches.cadences.${c}`)}</option>)}
                  </select>
                </div>
                {w.last_run_at ? (
                  <WatchSettings watch={w} nameOf={nameOf} onUpdate={(patch) => updateWatch(w, patch)} />
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {[w.guild_id ? nameOf(`g:${w.guild_id}`) : null, ...w.quest_ids.map((q) => nameOf(`q:${q}`))].filter(Boolean).join(" · ")}
                      {w.sources.length > 0 && ` · ${t("assistantTab.watches.sources", { count: w.sources.length })}`}
                    </p>
                    {w.other_sources && <p className="text-xs text-muted-foreground"><Lock className="inline h-3 w-3 mr-1" />{w.other_sources}</p>}
                  </>
                )}
                <p className="text-xs text-muted-foreground">
                  {w.last_run_at
                    ? t("assistantTab.watches.lastRun", { date: new Date(w.last_run_at).toLocaleDateString() })
                    : t("assistantTab.watches.neverRun")}
                  {w.last_run_note && ` · ${w.last_run_note}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {/* Déjà installée : la consigne ne sert plus qu'à changer le rythme de la tâche planifiée. */}
                  <Button size="sm" variant={w.last_run_at ? "ghost" : "outline"} className="h-8 gap-1"
                    title={w.last_run_at ? t("assistantTab.watches.recopyHint") : undefined}
                    onClick={() => copy(`${t("assistantTab.watches.installPrefix", { name: w.label, cron: cadenceCron(w.cadence) })}\n\n${watchPrompt(w)}`)}>
                    <Copy className="h-3.5 w-3.5" />{t(w.last_run_at ? "assistantTab.watches.recopy" : "assistantTab.watches.copy")}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 gap-1" onClick={() => updateWatch(w, { active: !w.active })}>
                    {w.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{t(w.active ? "assistantTab.watches.pause" : "assistantTab.watches.resume")}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 gap-1" onClick={() => deleteWatch(w)}><Trash2 className="h-3.5 w-3.5" />{t("assistantTab.watches.delete")}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        </div>
      </details>






      {/* Réglage rare : replié, on l'ouvre si on veut (PA, 28/12). */}
      <details className="group rounded-2xl border border-border p-4 sm:p-5 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <h2 className="font-display font-semibold">{t("assistantTab.autoTitle")}</h2>
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-3 space-y-3">
        <p className="text-sm text-muted-foreground">{t("assistantTab.autoHint")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {AUTO_KINDS.map((k) => (
            <label key={k} className="flex items-start gap-2 text-sm cursor-pointer">
              <Checkbox checked={auto.includes(k)} onCheckedChange={(v) => setAuto(k, v === true)} className="mt-0.5" />
              <span><span className="font-medium">{t(`assistantTab.kinds.${k}`)}</span><span className="block text-xs text-muted-foreground">{t(`assistantTab.autoKinds.${k}`)}</span></span>
            </label>
          ))}
        </div>
        <label className="flex items-start gap-2 text-sm cursor-pointer border-t border-border pt-3">
          <Checkbox checked={settings?.auto_internal === true} disabled={auto.length === 0} onCheckedChange={(v) => saveSettings({ auto_internal: v === true })} className="mt-0.5" />
          <span><span className="font-medium">{t("assistantTab.autoInternal")}</span><span className="block text-xs text-muted-foreground">{t("assistantTab.autoInternalHint")}</span></span>
        </label>
        <p className="text-xs text-muted-foreground">{t("assistantTab.autoNever")}</p>
        </div>
      </details>

      {done.length > 0 && (
        <details className="group space-y-2 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <h2 className="font-display font-semibold">{t("assistantTab.doneTitle")}</h2>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="mt-2 space-y-1">
            {done.map((p) => (
              <li key={p.id} className="text-sm flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[11px]">{t(`assistantTab.kinds.${p.kind}`)}</Badge>
                <Link to={appliedHref(p)} className="hover:text-primary">{p.payload.title}</Link>
                {p.kind !== "methodologie" && <span className="text-xs text-muted-foreground">· {nameOf(targetOf(p))}{p.status === "auto_applied" ? ` · ${t("assistantTab.auto")}` : ""}</span>}
                {p.kind === "acteur" && p.payload.entity_type === "COMPANY" && p.payload.entity_id && (
                  <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs"
                    onClick={() => copy(invitationText(p.payload.title, nameOf(targetOf(p)), window.location.origin, `${window.location.origin}${appliedHref(p)}`))}>
                    <Copy className="h-3 w-3" />{t("assistantTab.copyInvitation")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
