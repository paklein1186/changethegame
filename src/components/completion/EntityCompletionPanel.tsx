import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronUp, Globe, ImageIcon, Loader2, PenLine, Sparkles, Target, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import { siteReadingErrorKey } from "@/lib/siteReading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ImageUpload";
import { NeedSuggestionsPanel } from "@/components/opportunities/NeedSuggestionsPanel";
import {
  entityTable, imageCandidates, imageColumn, missingSteps, normalizeWebsite,
  type CompletionEntity, type CompletionStep,
} from "@/lib/entityCompletion";

interface SiteScan { description: string | null; excerpt: string; images: string[] }

/**
 * « À compléter » (PA, 2026-12-14) : sur la vue d'ensemble, pour qui gère l'initiative, ce qui manque encore, avec une
 * proposition à valider : images trouvées sur son site, présentation rédigée d'après le site, besoins détectés. Rien
 * n'est publié sans que la personne choisisse ; jamais d'image générée (AGENTS.md, champs de contenu).
 */
export function EntityCompletionPanel({ type, id, name, description, imageUrl, websiteUrl, canEdit }: {
  type: CompletionEntity;
  id: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  websiteUrl?: string | null;
  canEdit: boolean;
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const asked = params.get("completer") as CompletionStep | null;
  const ref = useRef<HTMLElement>(null);
  const hideKey = `completion-hidden:${type}:${id}`;
  const [hidden, setHidden] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(hideKey) === "1" && !asked);
  const [open, setOpen] = useState<CompletionStep | null>(asked);

  // Besoins ouverts : ceux de la quête, ou de toutes les quêtes de la guilde.
  const { data: needInfo } = useQuery({
    queryKey: ["completion-needs", type, id],
    enabled: canEdit && type !== "COMPANY",
    queryFn: async () => {
      if (type === "QUEST") {
        const { count } = await (supabase as any).from("quest_needs").select("id", { count: "exact", head: true })
          .eq("quest_id", id).eq("status", "OPEN");
        return { open: count ?? 0, quests: [{ id, title: name }] };
      }
      const { data: quests } = await supabase.from("quests").select("id, title")
        .eq("guild_id", id).eq("is_deleted", false).is("closed_at", null).order("created_at", { ascending: false }).limit(20);
      const ids = (quests ?? []).map((q) => q.id);
      if (!ids.length) return { open: 0, quests: [] as { id: string; title: string }[] };
      const { count } = await (supabase as any).from("quest_needs").select("id", { count: "exact", head: true })
        .in("quest_id", ids).eq("status", "OPEN");
      return { open: count ?? 0, quests: (quests ?? []) as { id: string; title: string }[] };
    },
  });

  const missing = missingSteps({ type, description, image: imageUrl, openNeeds: type === "COMPANY" ? null : needInfo?.open ?? null });

  useEffect(() => {
    if (asked && ref.current) ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [asked, missing.length]);

  if (!canEdit || hidden || missing.length === 0) return null;

  const refreshEntity = () => {
    qc.invalidateQueries({ queryKey: [type === "QUEST" ? "quest" : type === "COMPANY" ? "company" : "guild", id] });
    qc.invalidateQueries({ queryKey: ["my-journeys"] });
  };

  /** Écrit une colonne de la fiche avec les droits de la personne ; la base refuse en silence, d'où le contrôle. */
  const save = async (patch: Record<string, string>) => {
    const { data, error } = await (supabase as any).from(entityTable(type)).update(patch).eq("id", id).select("id");
    if (error || !data?.length) { toast.error(t("entityCompletion.saveFailed")); return false; }
    refreshEntity();
    return true;
  };

  const label = (s: CompletionStep) => t(`entityCompletion.steps.${s}.${type === "QUEST" && s === "picture" ? "titleCover" : "title"}`);
  const icon = { presentation: PenLine, picture: ImageIcon, first_need: Target } as const;

  return (
    <section ref={ref} aria-labelledby={`completion-${id}`} className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id={`completion-${id}`} className="font-display font-semibold">{t("entityCompletion.title")}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("entityCompletion.subtitle", { count: missing.length })}</p>
        </div>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { localStorage.setItem(hideKey, "1"); setHidden(true); }}>
          <X className="mr-1 h-3.5 w-3.5" />{t("entityCompletion.hide")}
        </Button>
      </div>
      <ul className="mt-3 space-y-2">
        {missing.map((s) => {
          const Icon = icon[s];
          const isOpen = open === s;
          return (
            <li key={s} className="rounded-xl border border-border bg-card">
              <button type="button" className="flex w-full items-center gap-3 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
                aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s)}>
                <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{label(s)}</span>
                  <span className="block text-xs text-muted-foreground">{t(`entityCompletion.steps.${s}.hint`)}</span>
                </span>
                {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
              </button>
              {isOpen && (
                <div className="border-t border-border p-2 sm:p-3">
                  {s === "picture" && <PictureStep type={type} current={imageUrl ?? ""} website={websiteUrl ?? ""} autoStart={asked === "picture"} onSave={save} />}
                  {s === "presentation" && <PresentationStep type={type} name={name} current={description ?? ""} website={websiteUrl ?? ""}
                    language={i18n.language} autoStart={asked === "presentation"} onSave={save} />}
                  {s === "first_need" && <NeedStep type={type} id={id} quests={needInfo?.quests ?? []} autoStart={asked === "first_need"} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Lit le site (images, description, extrait) ; l'adresse saisie est gardée sur la fiche si elle n'en avait pas. */
function useSiteScan(website: string, onSave: (p: Record<string, string>) => Promise<boolean>) {
  const { t } = useTranslation();
  const [address, setAddress] = useState(website);
  const [scan, setScan] = useState<SiteScan | null>(null);
  const [loading, setLoading] = useState(false);
  const run = async (raw = address) => {
    const url = normalizeWebsite(raw);
    if (!url) return null;
    setLoading(true);
    try {
      const res = await callFunction<any>("scrape-entity", { url });
      // Compte requis ou quota atteint : la personne le lit, au lieu d'un site qui semble vide.
      const refused = siteReadingErrorKey(res.error);
      if (refused) toast.error(t(refused));
      const s: SiteScan = res.data
        ? { description: res.data.description ?? null, excerpt: String(res.data.excerpt ?? ""), images: res.data.images ?? (res.data.logo ? [res.data.logo] : []) }
        : { description: null, excerpt: "", images: [] };
      setScan(s);
      if (!website) await onSave({ website_url: url });
      return s;
    } finally {
      setLoading(false);
    }
  };
  return { address, setAddress, scan, loading, run };
}

function SiteField({ address, setAddress, loading, onRun, cta }: {
  address: string; setAddress: (v: string) => void; loading: boolean; onRun: () => void; cta: string;
}) {
  const { t } = useTranslation();
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onRun(); }}>
      <div className="relative min-w-[14rem] flex-1">
        <Globe className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("entityCompletion.sitePlaceholder")}
          aria-label={t("entityCompletion.siteLabel")} className="h-8 pl-8 text-sm" />
      </div>
      <Button type="submit" size="sm" className="h-8 gap-1" disabled={loading || !normalizeWebsite(address)}>
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}{cta}
      </Button>
    </form>
  );
}

function PictureStep({ type, current, website, autoStart, onSave }: {
  type: CompletionEntity; current: string; website: string; autoStart: boolean;
  onSave: (p: Record<string, string>) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const site = useSiteScan(website, onSave);
  const [failed, setFailed] = useState<string[]>([]);
  const started = useRef(false);
  useEffect(() => {
    if (autoStart && website && !started.current) { started.current = true; void site.run(website); }
  }, [autoStart, website]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = imageCandidates(site.scan?.images, current).filter((u) => !failed.includes(u));
  const choose = async (url: string) => { if (await onSave({ [imageColumn(type)]: url })) toast.success(t("entityCompletion.saved")); };

  return (
    <div className="space-y-3">
      <SiteField address={site.address} setAddress={site.setAddress} loading={site.loading} onRun={() => void site.run()}
        cta={t("entityCompletion.steps.picture.propose")} />
      {site.scan && (candidates.length ? (
        <div>
          <p className="mb-2 text-xs text-muted-foreground">{t("entityCompletion.steps.picture.pick")}</p>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {candidates.map((u) => (
              <li key={u}>
                <button type="button" onClick={() => void choose(u)}
                  className="group relative block aspect-square w-full overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-contain p-1"
                    onError={() => setFailed((f) => [...f, u])} />
                  <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-background/90 py-1 text-[11px] font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <Check className="h-3 w-3" />{t("entityCompletion.steps.picture.use")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : <p className="text-xs text-muted-foreground">{t("entityCompletion.steps.picture.none")}</p>)}
      <ImageUpload label={t("entityCompletion.steps.picture.upload")} currentImageUrl={undefined}
        aspectRatio={type === "QUEST" ? "16/9" : "1/1"}
        onChange={(url) => { if (url) void choose(url); }} />
    </div>
  );
}

function PresentationStep({ type, name, current, website, language, autoStart, onSave }: {
  type: CompletionEntity; name: string; current: string; website: string; language: string; autoStart: boolean;
  onSave: (p: Record<string, string>) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const site = useSiteScan(website, onSave);
  const [notes, setNotes] = useState("");
  const [draft, setDraft] = useState(current);
  const [writing, setWriting] = useState(false);
  const started = useRef(false);

  const propose = async () => {
    setWriting(true);
    try {
      const scan = normalizeWebsite(site.address) ? (site.scan ?? await site.run()) : null;
      const res = await callFunction<{ text?: string }>("ai-storyteller", {
        type: "entity_presentation",
        context: {
          kind: type, title: name, website: normalizeWebsite(site.address) ?? "", currentText: current, notes, language,
          siteDescription: scan?.description ?? "", siteExcerpt: scan?.excerpt ?? "",
        },
      });
      const text = res.data?.text?.trim() || scan?.description || "";
      if (text) setDraft(text); else toast.error(t("entityCompletion.steps.presentation.failed"));
    } finally {
      setWriting(false);
    }
  };
  useEffect(() => {
    if (autoStart && website && !started.current) { started.current = true; void propose(); }
  }, [autoStart, website]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <SiteField address={site.address} setAddress={site.setAddress} loading={site.loading || writing} onRun={() => void propose()}
        cta={t("entityCompletion.steps.presentation.propose")} />
      {!normalizeWebsite(site.address) && (
        <div className="space-y-2">
          <label className="block text-xs text-muted-foreground" htmlFor="completion-notes">{t("entityCompletion.steps.presentation.notes")}</label>
          <Textarea id="completion-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="text-sm" maxLength={600} />
          <Button size="sm" variant="outline" className="h-8 gap-1" disabled={writing || notes.trim().length < 10} onClick={() => void propose()}>
            {writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}{t("entityCompletion.steps.presentation.fromNotes")}
          </Button>
        </div>
      )}
      <div className="space-y-2">
        <label className="block text-xs font-medium" htmlFor="completion-draft">{t("entityCompletion.steps.presentation.draft")}</label>
        <Textarea id="completion-draft" rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} className="text-sm" />
        <p className="text-[11px] text-muted-foreground">{t("entityCompletion.steps.presentation.review")}</p>
        <Button size="sm" className="h-8" disabled={draft.trim().length < 20}
          onClick={async () => { if (await onSave({ description: draft.trim() })) toast.success(t("entityCompletion.saved")); }}>
          {t("entityCompletion.publish")}
        </Button>
      </div>
    </div>
  );
}

function NeedStep({ type, id, quests, autoStart }: {
  type: CompletionEntity; id: string; quests: { id: string; title: string }[]; autoStart: boolean;
}) {
  const { t } = useTranslation();
  const [questId, setQuestId] = useState(quests[0]?.id ?? "");
  useEffect(() => { if (!questId && quests[0]) setQuestId(quests[0].id); }, [quests, questId]);
  if (type === "GUILD" && !quests.length) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{t("entityCompletion.steps.first_need.noQuest")}</p>
        <Button size="sm" asChild><Link to={`/guilds/${id}/quests/new`}>{t("entityCompletion.steps.first_need.createQuest")}</Link></Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {type === "GUILD" && quests.length > 1 && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          {t("entityCompletion.steps.first_need.forQuest")}
          <select className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={questId} onChange={(e) => setQuestId(e.target.value)}>
            {quests.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
          </select>
        </label>
      )}
      {questId && <NeedSuggestionsPanel key={questId} questId={questId} autoDetect={autoStart} />}
      <Link className="text-xs text-primary underline-offset-2 hover:underline" to={`/quests/${questId || id}?tab=work`}>
        {t("entityCompletion.steps.first_need.writeOwn")}
      </Link>
    </div>
  );
}
