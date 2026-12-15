import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, X, Plus, Loader2, Wand2, FileText, ChevronDown, CalendarPlus, CalendarCheck, Combine, Tag, MoreHorizontal, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { capabilityDescription, capabilityLabel, groupCapabilities } from "@/lib/capabilityText";
import { capabilitySimilarity, MERGE_THRESHOLD, suggestMergeGroups } from "@/lib/capabilityMerge";
import { CapabilityMergeDialog } from "@/components/opportunities/CapabilityMergeDialog";
import { arrangeBySector, sectorGroupIds } from "@/lib/capabilitySectors";
import { sectorNoteText, type SectorNote } from "@/lib/sectorNotes";
import { translateTopicName } from "@/lib/entityLabels";
import { useTopics } from "@/hooks/useSupabaseData";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const CATEGORIES = ["SKILLS", "TOOLS", "PLACE", "FUNDING", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"];
const BASE_COLUMNS = "id, owner_type, owner_id, label, category, description, evidence, confidence, status, source";
const COLUMNS = `${BASE_COLUMNS}, label_i18n, description_i18n`;
// « Offre à part » (services par format, 20270115170000) : lue seulement si la base la connaît déjà.
const COLUMNS_WITH_FORMATS = `${COLUMNS}, own_service`;
// Domaines (20270116150000, retirés par 20270117110000) : lus pour écarter d'anciennes lignes.
const COLUMNS_WITH_DOMAINS = `${COLUMNS_WITH_FORMATS}, is_domain, domain_id, proposed_members`;
// Secteurs (20270116210000) : lus seulement si la base les connaît déjà.
const COLUMNS_WITH_SECTORS = `${COLUMNS_WITH_DOMAINS}, sector_topic_id, sector_confirmed`;

interface Finding {
  id: string; capability_id: string; kind: "proof" | "nuance"; line: string; line_i18n?: Record<string, string> | null;
  origin: string; url: string | null; created_at: string;
}

interface Capability {
  id: string; label: string; category: string; description: string | null; confidence: number;
  status: "inferred" | "confirmed" | "dismissed"; source: "inferred" | "manual" | "assistant";
  evidence: { kind: string; title: string; url: string | null; origin?: string }[];
  label_i18n?: Record<string, string>; description_i18n?: Record<string, string>;
  own_service?: boolean;
  is_domain?: boolean; domain_id?: string | null; proposed_members?: string[] | null;
  sector_topic_id?: string | null; sector_confirmed?: boolean;
}

/**
 * "What I can offer": capabilities inferred from activity (tasks, projects, services, courses, attestations, CV),
 * to confirm or dismiss, plus manual additions. Visitors only see confirmed capabilities.
 */
export function CapabilitiesPanel({ ownerType, ownerId, canManage, hiddenOpportunities, bookTopicHref }: {
  ownerType: "profile" | "guild" | "company";
  ownerId: string;
  canManage: boolean;
  /** Par capacité à confirmer : opportunités que sa confirmation montrerait aux visiteurs (guildes). */
  hiddenOpportunities?: Record<string, number>;
  /**
   * Profil (PA, 2026-12-13) : où un visiteur réserve sur ce sujet (l'échange découverte, `?sujet=`).
   */
  bookTopicHref?: (capabilityId: string) => string | null;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  // Une guilde ou une organisation parle d'elle-même, pas en « je » ni de CV : ses textes sont sous capabilities.entity.*.
  const tc = (k: string, opts?: Record<string, unknown>): string =>
    ownerType !== "profile" && i18n.exists(`capabilities.entity.${k}`)
      ? String(t(`capabilities.entity.${k}`, opts))
      : String(t(`capabilities.${k}`, opts));
  const key = ["capabilities", ownerType, ownerId];
  const [analysing, setAnalysing] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newCategory, setNewCategory] = useState("SKILLS");
  const [cvOpen, setCvOpen] = useState(false);
  const [cv, setCv] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);
  const { data: topics } = useTopics();
  // Une compétence proche d'une déjà listée : on le dit avant de l'ajouter (PA, 2026-12-12 : n'ajouter que ce qui est différent).
  const [closeTo, setCloseTo] = useState<string | null>(null);

  const { data: caps = [], isLoading } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const read = (columns: string) => (supabase as any).from("capabilities").select(columns)
        .eq("owner_type", ownerType).eq("owner_id", ownerId).order("confidence", { ascending: false });
      let { data, error } = await read(COLUMNS_WITH_SECTORS);
      if (error?.code === "42703") ({ data, error } = await read(COLUMNS_WITH_DOMAINS));
      if (error?.code === "42703") ({ data, error } = await read(COLUMNS_WITH_FORMATS));
      if (error?.code === "42703") ({ data, error } = await read(COLUMNS));
      // Base pas encore migrée (colonnes de traduction absentes) : les libellés d'origine.
      if (error?.code === "42703") ({ data, error } = await read(BASE_COLUMNS));
      if (error) throw error;
      return (data ?? []) as Capability[];
    },
    enabled: !!ownerId,
  });

  const { data: savedCv } = useQuery({
    queryKey: ["capability-inputs", ownerId],
    queryFn: async () => {
      const { data } = await (supabase as any).from("capability_inputs").select("cv_text").eq("user_id", ownerId).maybeSingle();
      return (data?.cv_text as string | null) ?? "";
    },
    enabled: canManage && ownerType === "profile",
  });
  useEffect(() => { if (savedCv !== undefined) setCv(savedCv ?? ""); }, [savedCv]);

  // Une phrase par secteur (PA, 2026-12-13) : ce que la personne propose dans ce secteur ; proposée par son assistant
  // (à valider) ou écrite par elle. Base pas encore migrée : aucune phrase.
  const notesKey = ["capability-sector-notes", ownerType, ownerId];
  const { data: notes = [] } = useQuery({
    queryKey: notesKey,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("capability_sector_notes")
        .select("topic_id, description, description_i18n, status, source").eq("owner_type", ownerType).eq("owner_id", ownerId);
      if (error) return [] as SectorNote[];
      return (data ?? []) as SectorNote[];
    },
    enabled: !!ownerId,
  });
  // Preuves gardées et nuances proposées par l'assistant (PA, 2026-12-14) : la personne seule les lit.
  const findingsKey = ["capability-findings", ownerId];
  const { data: findings = [] } = useQuery({
    queryKey: findingsKey,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("capability_findings")
        .select("id, capability_id, kind, line, line_i18n, origin, url, created_at").eq("owner_id", ownerId).order("created_at", { ascending: false });
      if (error) return [] as Finding[];
      return (data ?? []) as Finding[];
    },
    enabled: canManage && ownerType === "profile" && !!ownerId,
  });
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: notesKey });
    qc.invalidateQueries({ queryKey: findingsKey });
    qc.invalidateQueries({ queryKey: ["guild-capabilities-to-confirm"] });
    qc.invalidateQueries({ queryKey: ["opportunities"] });
  };
  const [saving, setSaving] = useState<string | null>(null);
  // Une mise à jour refusée par les règles de la base ne renvoie pas d'erreur, seulement aucune ligne :
  // on lit la ligne modifiée pour ne jamais laisser un clic sans réponse.
  // ids : toutes les capacités d'un même groupe (la même compétence dans les deux langues).
  // « Offre à part » : la compétence a son propre service ; sinon elle se réserve par l'échange découverte.
  const setOwnService = async (id: string, on: boolean) => {
    if (saving) return;
    setSaving(id);
    try {
      const { data, error } = await (supabase as any).from("capabilities").update({ own_service: on }).eq("id", id).select("id");
      if (error || !data?.length) { toast.error(error ? t("capabilities.saveFailed") : t("capabilities.notAllowed")); return; }
      toast.success(t(on ? "serviceFormats.ownServiceDone" : "serviceFormats.joinFormatDone"));
      refresh();
    } finally { setSaving(null); }
  };

  const setStatus = async (ids: string[], status: Capability["status"]) => {
    if (saving) return;
    setSaving(ids[0]);
    try {
      const { data, error } = await (supabase as any).from("capabilities").update({ status }).in("id", ids).select("id, status");
      if (error || !data?.length) {
        console.error("capabilities.update", error ?? "aucune ligne modifiée", { ids, status });
        toast.error(error ? t("capabilities.saveFailed") : t("capabilities.notAllowed"));
        return;
      }
      if (status === "confirmed") toast.success(tc("confirmed"));
      refresh();
    } finally {
      setSaving(null);
    }
  };

  // Valider ou changer le secteur d'une compétence ou d'un groupe entier : le moteur n'y touche plus.
  const setSector = async (ids: string[], sectorId: string | null) => {
    if (saving || !ids.length) return;
    setSaving("sector");
    try {
      const { data, error } = await (supabase as any).from("capabilities")
        .update({ sector_topic_id: sectorId, sector_confirmed: true }).in("id", ids).select("id");
      if (error || !data?.length) {
        console.error("capabilities.sector", error ?? "aucune ligne modifiée", { count: ids.length });
        toast.error(error ? t("capabilities.saveFailed") : t("capabilities.notAllowed"));
        return;
      }
      toast.success(t("capabilities.sectors.saved"));
      refresh();
    } finally {
      setSaving(null);
    }
  };
  // Tous les secteurs proposés d'un coup : chacun garde le secteur que le moteur a proposé.
  const confirmSectors = async (ids: string[]) => {
    if (saving || !ids.length) return;
    setSaving("sector");
    try {
      const { data, error } = await (supabase as any).from("capabilities").update({ sector_confirmed: true }).in("id", ids).select("id");
      if (error || !data?.length) {
        console.error("capabilities.sectors", error ?? "aucune ligne modifiée", { count: ids.length });
        toast.error(error ? t("capabilities.saveFailed") : t("capabilities.notAllowed"));
        return;
      }
      toast.success(t("capabilities.sectors.saved"));
      refresh();
    } finally {
      setSaving(null);
    }
  };


  // En lot (PA, 2026-12-13) : les compétences à vérifier sont toutes cochées ; on décoche celles qu'on ne veut pas traiter.
  const [unpicked, setUnpicked] = useState<Set<string>>(new Set());
  const setStatusBulk = async (groups: { ids: string[] }[], status: "confirmed" | "dismissed") => {
    const ids = groups.flatMap((g) => g.ids);
    if (saving || !ids.length) return;
    setSaving("bulk");
    try {
      const { data, error } = await (supabase as any).from("capabilities").update({ status }).in("id", ids).select("id");
      if (error || !data?.length) {
        console.error("capabilities.bulk", error ?? "aucune ligne modifiée", { count: ids.length, status });
        toast.error(error ? t("capabilities.saveFailed") : t("capabilities.notAllowed"));
        return;
      }
      if (data.length < ids.length) toast.warning(t("capabilities.bulk.partial", { done: data.length, total: ids.length }));
      else toast.success(t(status === "confirmed" ? "capabilities.bulk.confirmed" : "capabilities.bulk.dismissed", { count: groups.length }));
      setUnpicked(new Set());
      refresh();
    } finally {
      setSaving(null);
    }
  };
  // Écrire ou valider la phrase d'un secteur : elle devient celle de la personne (confirmée).
  const saveNote = async (topicId: string, text: string) => {
    const description = text.trim();
    if (saving || description.length < 2) return;
    setSaving("note");
    try {
      const { data, error } = await (supabase as any).from("capability_sector_notes").upsert({
        owner_type: ownerType, owner_id: ownerId, topic_id: topicId, description,
        description_i18n: { [lang.slice(0, 2)]: description }, status: "confirmed", source: "manual", updated_at: new Date().toISOString(),
      }).select("topic_id");
      if (error || !data?.length) { toast.error(error ? t("capabilities.saveFailed") : t("capabilities.notAllowed")); return; }
      setEditingNote(null);
      toast.success(t("capabilities.sectorNotes.saved"));
      refresh();
    } finally { setSaving(null); }
  };
  const confirmNote = async (topicId: string) => {
    if (saving) return;
    setSaving("note");
    try {
      const { error } = await (supabase as any).rpc("confirm_sector_note", { p_owner_type: ownerType, p_owner_id: ownerId, p_topic_id: topicId });
      if (error) { toast.error(t("capabilities.saveFailed")); return; }
      toast.success(t("capabilities.sectorNotes.saved"));
      refresh();
    } finally { setSaving(null); }
  };
  const removeNote = async (topicId: string) => {
    if (saving) return;
    setSaving("note");
    try {
      const { error } = await (supabase as any).from("capability_sector_notes").delete()
        .eq("owner_type", ownerType).eq("owner_id", ownerId).eq("topic_id", topicId);
      if (error) { toast.error(t("capabilities.saveFailed")); return; }
      setEditingNote(null);
      refresh();
    } finally { setSaving(null); }
  };
  const acceptNuance = async (id: string) => {
    if (saving) return;
    setSaving(id);
    try {
      const { error } = await (supabase as any).rpc("accept_skill_nuance", { p_id: id });
      if (error) { toast.error(t("capabilities.saveFailed")); return; }
      toast.success(t("capabilities.findings.nuanceAccepted"));
      refresh();
    } finally { setSaving(null); }
  };
  const dropFinding = async (id: string) => {
    if (saving) return;
    setSaving(id);
    try {
      const { error } = await (supabase as any).from("capability_findings").delete().eq("id", id);
      if (error) { toast.error(t("capabilities.saveFailed")); return; }
      refresh();
    } finally { setSaving(null); }
  };
  const add = async (force = false) => {
    const label = newLabel.trim();
    if (!label) return;
    if (!force) {
      const near = caps.filter((c) => c.status !== "dismissed")
        .map((c) => ({ label: capabilityLabel(c, lang), score: capabilitySimilarity(label, capabilityLabel(c, lang)) }))
        .sort((a, b) => b.score - a.score)[0];
      if (near && near.score >= MERGE_THRESHOLD) { setCloseTo(near.label); return; }
    }
    setCloseTo(null);
    const { error } = await (supabase as any).from("capabilities").insert({
      owner_type: ownerType, owner_id: ownerId, label, category: newCategory, source: "manual", status: "confirmed", confidence: 0.7,
      // Écrite dans la langue de l'interface ; le moteur ajoute l'autre langue.
      label_i18n: { [lang.slice(0, 2)]: label },
    });
    if (error) toast.error(t("capabilities.saveFailed")); else { setNewLabel(""); refresh(); }
  };
  const analyse = async () => {
    setAnalysing(true);
    try {
      if (ownerType === "profile" && cv !== (savedCv ?? "")) {
        await (supabase as any).from("capability_inputs").upsert({ user_id: ownerId, cv_text: cv.trim() || null, updated_at: new Date().toISOString() });
      }
      const body = ownerType === "profile" ? { mode: "profile" } : { mode: "guild", guild_id: ownerId };
      const { data, error } = await supabase.functions.invoke("opportunity-engine", { body });
      if (error) throw error;
      toast.success(t("capabilities.analysed", { count: data?.capabilities_written ?? 0 }));
      refresh();
      qc.invalidateQueries({ queryKey: ["opportunities"] });
    } catch {
      toast.error(t("capabilities.analyseFailed"));
    } finally {
      setAnalysing(false);
    }
  };

  // Dans la langue de l'interface ; la même compétence trouvée en français et en anglais n'apparaît qu'une fois.
  // Les anciens domaines (retirés le 2026-12-13) ne s'affichent plus.
  const translate = <C extends Capability & { ids: string[] }>(c: C) => ({ ...c, label: capabilityLabel(c, lang), description: capabilityDescription(c, lang) });
  const shown = groupCapabilities(caps.filter((c) => !c.is_domain && c.status !== "dismissed"), lang).map(translate);
  // Ce que l'assistant a lu (CV, conversation…) : le titre est enregistré en français, on le traduit par son origine.
  const evidenceTitle = (e: Capability["evidence"][number]) =>
    e.kind === "cv" && e.origin ? t(`capabilities.evidenceOrigin.${e.origin}`, e.title) : e.title;
  const hiddenCount = (ids: string[]) => ids.reduce((n, id) => n + (hiddenOpportunities?.[id] ?? 0), 0);
  const confirmed = shown.filter((c) => c.status === "confirmed");
  const skills = confirmed;
  const toReview = shown.filter((c) => c.status === "inferred");
  const picked = toReview.filter((c) => !unpicked.has(c.id));
  // Visiteurs : les compétences confirmées, puis celles que la plateforme suggère à partir de l'activité publique.
  const suggested = canManage ? [] : toReview.filter((c) => c.evidence?.some((e) => e.kind !== "cv"));
  const duplicateGroups = canManage ? suggestMergeGroups(skills).length : 0;
  if (!canManage && !confirmed.length && !suggested.length) return null;

  // Secteurs (PA, 2026-12-13) : secteur → compétences précises. La titulaire voit aussi les secteurs proposés.
  const sectorGroups = arrangeBySector(confirmed, canManage);
  const sectorName = (id: string) => {
    const topic = (topics ?? []).find((x: any) => x.id === id);
    return topic ? translateTopicName(topic.name, t) : t("capabilities.sectors.none");
  };
  type Shown = (typeof confirmed)[number];
  const proofsOf = (c: Shown) => findings.filter((f) => f.kind === "proof" && c.ids.includes(f.capability_id));
  const nuances = findings.filter((f) => f.kind === "nuance")
    .map((f) => ({ f, skill: shown.find((c) => c.ids.includes(f.capability_id)) }))
    .filter((x) => x.skill);
  const serviceUrlOf = (c: Shown) => c.evidence?.find((e) => e.kind === "service" && e.url?.startsWith("/services/"))?.url;
  // Un seul menu « ⋯ » par ligne (PA, 2026-12-13) : quatre icônes par pastille rendaient la liste illisible.
  const sectorSub = (c: Shown) => !(topics ?? []).length || c.sector_topic_id === undefined ? null : (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="text-xs"><Tag className="h-3.5 w-3.5 mr-2" />{t("capabilities.sectors.change")}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
        {(topics ?? []).map((x: any) => (
          <DropdownMenuItem key={x.id} className="text-xs" onSelect={() => setSector(c.ids, x.id)}>
            {c.sector_topic_id === x.id ? <Check className="h-3 w-3 mr-1.5" /> : <span className="w-3 mr-1.5" />}{translateTopicName(x.name, t)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-xs" onSelect={() => setSector(c.ids, null)}>{t("capabilities.sectors.none")}</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
  const actionsMenu = (c: Shown) => {
    if (!canManage) return null;
    const serviceUrl = serviceUrlOf(c);
    // Une compétence se réserve par l'échange découverte (sujet) ou, cochée « offre à part », par son propre service.
    const canSplit = ownerType === "profile" && c.own_service !== undefined && (c.category === "SKILLS" || c.category === "MENTORSHIP");
    const makeService = `/services/new?${new URLSearchParams({ title: c.label, description: c.description ?? "" })}`;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" disabled={!!saving} aria-label={t("capabilities.actions", { name: c.label })} title={t("capabilities.actions", { name: c.label })}
            className="shrink-0 rounded p-0.5 text-muted-foreground opacity-50 hover:bg-muted hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100">
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs font-medium line-clamp-2">{c.label}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {serviceUrl ? (
            <DropdownMenuItem asChild className="text-xs"><Link to={serviceUrl}><CalendarCheck className="h-3.5 w-3.5 mr-2" />{t("capabilities.seeService")}</Link></DropdownMenuItem>
          ) : ownerType === "profile" && (
            <DropdownMenuItem asChild className="text-xs"><Link to={makeService}><CalendarPlus className="h-3.5 w-3.5 mr-2" />{t("capabilities.makeService")}</Link></DropdownMenuItem>
          )}
          {canSplit && (
            <DropdownMenuCheckboxItem className="text-xs" checked={!!c.own_service} onCheckedChange={(on) => setOwnService(c.id, !!on)}>
              {t("capabilities.ownServiceToggle")}
            </DropdownMenuCheckboxItem>
          )}
          {sectorSub(c)}
          {proofsOf(c).length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">{t("capabilities.findings.proofs", { count: proofsOf(c).length })}</DropdownMenuLabel>
              {proofsOf(c).slice(0, 6).map((f) => (
                <DropdownMenuItem key={f.id} asChild={!!f.url} className="text-xs">
                  {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2">{f.line}</a> : <span className="line-clamp-2">{f.line}</span>}
                </DropdownMenuItem>
              ))}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-xs text-destructive focus:text-destructive" onSelect={() => setStatus(c.ids, "dismissed")}>
            <X className="h-3.5 w-3.5 mr-2" />{t("capabilities.remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };
  // Un visiteur réserve en cliquant le libellé ; la titulaire voit seulement ce qui change quelque chose (offre à part).
  const label = (c: Shown, className: string) => {
    const bookable = c.category === "SKILLS" || c.category === "MENTORSHIP";
    const serviceUrl = serviceUrlOf(c) ?? (bookable && bookTopicHref ? bookTopicHref(c.ids[0]) : null);
    return !canManage && serviceUrl ? (
      <Link to={serviceUrl} title={t("capabilities.seeService")} className={`${className} hover:text-primary hover:underline underline-offset-2`}>
        {c.label}<CalendarCheck className="inline h-3 w-3 ml-1 align-[-1px] text-primary opacity-70" />
      </Link>
    ) : <span className={className}>{c.label}</span>;
  };
  const skillRow = (c: Shown) => (
    <li key={c.id} className="group flex break-inside-avoid items-start gap-2 rounded-md px-1.5 py-1 hover:bg-muted/50">
      <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary/50" />
      {label(c, "min-w-0 flex-1 text-sm leading-snug")}
      {canManage && proofsOf(c).length > 0 && (
        <span className="mt-0.5 shrink-0 text-[10px] tabular-nums text-muted-foreground" title={proofsOf(c).slice(0, 3).map((f) => f.line).join(" · ")}>
          {t("capabilities.findings.proofs", { count: proofsOf(c).length })}
        </span>
      )}
      {canManage && c.own_service && (
        <span className="mt-0.5 shrink-0 rounded-full border border-primary/30 px-1.5 text-[10px] leading-4 text-primary">{t("capabilities.ownServiceBadge")}</span>
      )}
      {actionsMenu(c)}
    </li>
  );
  const renderSkills = (items: Shown[], columns = false) => (
    <ul className={columns ? "gap-x-6 sm:columns-2" : ""}>{items.map(skillRow)}</ul>
  );
  // La phrase du secteur : lue par tous une fois confirmée ; la personne l'écrit, la modifie, ou valide celle de son assistant.
  const sectorNote = (topicId: string) => {
    const note = notes.find((n) => n.topic_id === topicId);
    const text = note ? sectorNoteText(note, lang) : "";
    if (!canManage) return note?.status === "confirmed" && text ? <p className="mb-1.5 px-1.5 text-xs leading-relaxed text-muted-foreground">{text}</p> : null;
    if (editingNote === topicId) {
      return (
        <div className="mb-2 space-y-1.5 px-1.5">
          <Textarea value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} rows={2} maxLength={400} autoFocus className="text-xs"
            aria-label={tc("sectorNotes.label")} placeholder={tc("sectorNotes.placeholder")} />
          <div className="flex flex-wrap justify-end gap-1.5">
            {note && <Button size="sm" variant="ghost" className="mr-auto h-7 text-xs text-destructive" disabled={!!saving} onClick={() => removeNote(topicId)}>{t("capabilities.sectorNotes.remove")}</Button>}
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingNote(null)}>{t("questJoin.cancel")}</Button>
            <Button size="sm" className="h-7 text-xs" disabled={!!saving || noteDraft.trim().length < 2} onClick={() => saveNote(topicId, noteDraft)}>{t("capabilities.sectorNotes.save")}</Button>
          </div>
        </div>
      );
    }
    const edit = () => { setNoteDraft(text); setEditingNote(topicId); };
    if (note?.status === "proposed") {
      return (
        <div className="mb-2 rounded-lg border border-dashed border-primary/40 px-2 py-1.5">
          <p className="text-xs leading-relaxed">{text}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="mr-auto text-[11px] text-primary">{tc("sectorNotes.proposed")}</span>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" disabled={!!saving} onClick={edit}>{t("capabilities.sectorNotes.edit")}</Button>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" disabled={!!saving} onClick={() => removeNote(topicId)} aria-label={t("capabilities.dismiss")}><X className="h-3 w-3" /></Button>
            <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={!!saving} onClick={() => confirmNote(topicId)}><Check className="h-3 w-3 mr-1" />{t("capabilities.confirm")}</Button>
          </div>
        </div>
      );
    }
    return text ? (
      <button type="button" onClick={edit} title={t("capabilities.sectorNotes.edit")}
        className="group/note mb-1.5 flex w-full items-start gap-1.5 rounded-md px-1.5 text-left text-xs leading-relaxed text-muted-foreground hover:bg-muted/50">
        <span className="flex-1">{text}</span><Pencil className="mt-0.5 h-3 w-3 shrink-0 opacity-0 group-hover/note:opacity-60" />
      </button>
    ) : (
      <button type="button" onClick={edit} className="mb-1.5 inline-flex items-center gap-1 px-1.5 text-[11px] text-primary hover:underline">
        <Pencil className="h-3 w-3" />{tc("sectorNotes.write")}
      </button>
    );
  };
  const proposedGroups = canManage ? sectorGroups.filter((g) => g.proposed) : [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="font-display font-semibold">{canManage ? tc("titleOwn") : t("capabilities.title")}</h3>
          {canManage && <p className="text-xs text-muted-foreground mt-0.5">{tc("subtitle")}</p>}
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
          {skills.length > 1 && (
            <Button size="sm" variant={duplicateGroups ? "default" : "outline"} className="gap-1.5" onClick={() => setMergeOpen(true)}>
              <Combine className="h-3.5 w-3.5" />
              {duplicateGroups ? t("capabilities.merge.open", { count: duplicateGroups }) : t("capabilities.merge.openNone")}
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1.5" onClick={analyse} disabled={analysing}>
            {analysing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            {analysing ? t("capabilities.analysing") : tc("analyse")}
          </Button>
          </div>
        )}
        {canManage && (
          <CapabilityMergeDialog caps={skills} entity={ownerType !== "profile"}
            open={mergeOpen} onOpenChange={setMergeOpen} onDone={refresh} />
        )}
      </div>

      {isLoading ? null : (
        <div className="space-y-4">
          {proposedGroups.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
              <Tag className="h-3.5 w-3.5 text-primary" />
              <p className="flex-1 text-xs text-muted-foreground">{tc("sectors.proposedHint", { count: proposedGroups.length })}</p>
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!!saving}
                onClick={() => confirmSectors(proposedGroups.flatMap((g) => sectorGroupIds(g)))}>
                <Check className="h-3 w-3 mr-1" />{t("capabilities.sectors.validateAll", { count: proposedGroups.length })}
              </Button>
            </div>
          )}
          {sectorGroups.length === 1 && sectorGroups[0].sectorId === null ? renderSkills(confirmed, true) : (
            // Une carte par secteur, en colonnes : on lit un secteur d'un coup d'œil, sans pastilles qui se chevauchent.
            <div className="gap-3 md:columns-2">
              {sectorGroups.map((g) => {
                const name = g.sectorId ? sectorName(g.sectorId) : t("capabilities.sectors.none");
                return (
                  <section key={g.sectorId ?? "none"} aria-label={name}
                    className={`mb-3 break-inside-avoid rounded-xl border p-3 ${g.proposed && canManage ? "border-dashed border-primary/40" : "border-border"} ${g.sectorId ? "bg-muted/20" : "bg-background"}`}>
                    <div className="mb-1 flex flex-wrap items-center gap-2 px-1.5">
                      <h4 className="text-sm font-semibold">{name}</h4>
                      <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{t("capabilities.sectors.count", { count: g.items.length })}</span>
                      {canManage && g.proposed && (
                        <>
                          <span className="text-[11px] text-primary">{t("capabilities.sectors.proposed")}</span>
                          <Button size="sm" variant="ghost" className="ml-auto h-6 px-2 text-[11px]" disabled={!!saving}
                            onClick={() => setSector(sectorGroupIds(g), g.sectorId)}>
                            <Check className="h-3 w-3 mr-1" />{t("capabilities.sectors.validate")}
                          </Button>
                        </>
                      )}
                    </div>
                    {g.sectorId && (!g.proposed || canManage) && sectorNote(g.sectorId)}
                    {renderSkills(g.items)}
                  </section>
                );
              })}
            </div>
          )}


          {suggested.length > 0 && (
            <div>
              <p className="text-[11px] text-muted-foreground mb-1.5" title={t("matchOpportunities.suggestedHint")}>{t("capabilities.suggestedByPlatform")}</p>
              <div className="flex flex-wrap gap-1.5">
                {suggested.map((c) => (
                  <Badge key={c.id} variant="outline" className="text-xs py-1 border-dashed text-muted-foreground" title={c.evidence?.filter((e) => e.kind !== "cv").slice(0, 2).map((e) => e.title).join(" · ")}>
                    {c.label}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {canManage && ownerType === "profile" && confirmed.some((c) => c.evidence?.some((e) => e.kind === "service")) && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <CalendarCheck className="h-3 w-3" /> {t("capabilities.skillsBookableHint")}
            </p>
          )}

          {canManage && ownerType === "profile" && confirmed.some((c) => !c.evidence?.some((e) => e.kind === "service")) && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <CalendarPlus className="h-3 w-3" /> {t("capabilities.makeServiceHint")}
            </p>
          )}

          {canManage && nuances.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">{t("capabilities.findings.nuancesTitle", { count: nuances.length })}</p>
              <ul className="space-y-2">
                {nuances.map(({ f, skill }) => (
                  <li key={f.id} className="rounded-xl border border-dashed border-primary/40 p-3">
                    <p className="text-sm font-medium">{skill!.label}</p>
                    {skill!.description && <p className="mt-0.5 text-xs text-muted-foreground line-through decoration-muted-foreground/40">{skill!.description}</p>}
                    <p className="mt-1 text-xs">{f.line_i18n?.[lang.slice(0, 2)] || f.line}</p>
                    <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                      <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!!saving} onClick={() => dropFinding(f.id)}>{t("capabilities.findings.keepMine")}</Button>
                      <Button size="sm" className="h-7 text-xs gap-1" disabled={!!saving} onClick={() => acceptNuance(f.id)}>
                        {saving === f.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {t("capabilities.findings.useNuance")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {canManage && toReview.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">{t("capabilities.toReview", { count: toReview.length })}</p>
              {toReview.length > 1 && (
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 px-3 py-2">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground mr-auto cursor-pointer">
                    <Checkbox checked={picked.length === toReview.length ? true : picked.length ? "indeterminate" : false}
                      onCheckedChange={(v) => setUnpicked(v === true ? new Set() : new Set(toReview.map((c) => c.id)))}
                      aria-label={t("capabilities.bulk.all")} />
                    {t("capabilities.bulk.selected", { count: picked.length, total: toReview.length })}
                  </label>
                  <Button size="sm" className="h-7 text-xs gap-1" disabled={!!saving || !picked.length} onClick={() => setStatusBulk(picked, "confirmed")}>
                    {saving === "bulk" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {t("capabilities.bulk.confirm", { count: picked.length })}
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={!!saving || !picked.length} onClick={() => setStatusBulk(picked, "dismissed")}>
                    <X className="h-3.5 w-3.5" /> {t("capabilities.bulk.dismiss", { count: picked.length })}
                  </Button>
                </div>
              )}
              <ul className="space-y-2">
                {toReview.map((c) => (
                  <li key={c.id} className="rounded-xl border border-dashed border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      {toReview.length > 1 && (
                        <Checkbox className="mt-0.5" checked={!unpicked.has(c.id)} aria-label={c.label}
                          onCheckedChange={(v) => setUnpicked((prev) => { const next = new Set(prev); if (v === true) next.delete(c.id); else next.add(c.id); return next; })} />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{c.label} <span className="text-[10px] text-muted-foreground">· {t(`matchOpportunities.category.${c.category}`, c.category)}</span></p>
                        {c.description && <p className="text-xs text-muted-foreground mt-0.5">{c.description}</p>}
                        {!!hiddenCount(c.ids) && (
                          <p className="mt-1 text-[11px] font-medium text-primary">{t("guildCapabilitiesToConfirm.perCapability", { count: hiddenCount(c.ids) })}</p>
                        )}
                        {c.evidence?.length > 0 && (
                          <ul className="mt-1.5 space-y-0.5">
                            {c.evidence.slice(0, 3).map((e, i) => (
                              <li key={i} className="text-[11px] text-muted-foreground flex gap-1">
                                <FileText className="h-3 w-3 shrink-0 mt-0.5" />
                                {e.url ? <Link to={e.url} className="hover:text-primary line-clamp-1">{evidenceTitle(e)}</Link> : <span className="line-clamp-1">{evidenceTitle(e)}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" className="h-7 text-xs gap-1" disabled={!!saving} onClick={() => setStatus(c.ids, "confirmed")}>
                          {saving === c.ids[0] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {t("capabilities.confirm")}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!!saving} onClick={() => setStatus(c.ids, "dismissed")} aria-label={t("capabilities.dismiss")}><X className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {canManage && !caps.length && <p className="text-sm text-muted-foreground">{t("capabilities.empty")}</p>}

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Input value={newLabel} onChange={(e) => { setNewLabel(e.target.value); setCloseTo(null); }} onKeyDown={(e) => { if (e.key === "Enter") add(); }}
                placeholder={t("capabilities.addPlaceholder")} className="h-8 text-sm flex-1 min-w-[180px]" maxLength={80} />
              <Select value={newCategory} onValueChange={setNewCategory}>
                <SelectTrigger className="h-8 w-auto text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(`matchOpportunities.category.${c}`, c)}</SelectItem>)}</SelectContent>
              </Select>
              <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => add()} disabled={!newLabel.trim()}><Plus className="h-3.5 w-3.5" /> {t("capabilities.add")}</Button>
              {closeTo && (
                <div className="w-full rounded-lg bg-muted/60 p-2.5 text-xs flex flex-wrap items-center gap-2">
                  <span className="flex-1 min-w-[200px]">{t("capabilities.merge.closeTo", { label: closeTo })}</span>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setCloseTo(null); setNewLabel(""); }}>{t("questJoin.cancel")}</Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => add(true)}>{t("capabilities.merge.addAnyway")}</Button>
                </div>
              )}
            </div>
          )}

          {canManage && ownerType === "profile" && (
            <div>
              <button onClick={() => setCvOpen((v) => !v)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${cvOpen ? "rotate-180" : ""}`} /> {t("capabilities.cvToggle")}
              </button>
              {cvOpen && (
                <div className="mt-2 space-y-1.5">
                  <Textarea value={cv} onChange={(e) => setCv(e.target.value)} rows={6} maxLength={12000} placeholder={t("capabilities.cvPlaceholder")} className="text-sm" />
                  <p className="text-[11px] text-muted-foreground">{t("capabilities.cvPrivacy")}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
