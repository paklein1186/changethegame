import { defaultNameLabel } from "@/lib/defaultNames";
import i18n from "@/i18n/config";
import { toneClass } from "@/lib/statusTone";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { needAnchor } from "@/lib/territoryNeeds";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useMyQuestAccess } from "@/components/quest/questAccess";
import { useDataClient, useViewAs } from "@/components/viewAs/ViewAsContext";
import { needSignupLink } from "@/lib/territoryNeeds";
import { NeedTitle, NeedDescription } from "@/components/quest/NeedText";
import { Check, HandHeart } from "lucide-react";
import { OfferHelpDialog, type OfferTarget } from "@/components/needs/OfferHelpDialog";
import { AttachNeedHandlerDialog, NeedHandlerLine, useQuestNeedHandlers } from "@/components/needs/NeedHandler";
import { activeHandler } from "@/lib/needHandlers";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AIWriterButton } from "@/components/AIWriterButton";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Plus, Pencil, Trash2, Loader2, Lightbulb, EyeOff, Link2 } from "lucide-react";

export const NEED_CATEGORIES = [
  { value: "GENERAL", get label() { return i18n.t("uiQuestNeedsManager.general"); } },
  { value: "SKILLS", get label() { return i18n.t("uiQuestNeedsManager.skillsExpertise"); } },
  { value: "FUNDING", get label() { return i18n.t("uiQuestNeedsManager.funding"); } },
  { value: "TOOLS", get label() { return i18n.t("uiQuestNeedsManager.toolsEquipment"); } },
  { value: "PLACE", get label() { return i18n.t("uiQuestNeedsManager.place"); } },
  { value: "MENTORSHIP", get label() { return i18n.t("uiQuestNeedsManager.mentorship"); } },
  { value: "VISIBILITY", get label() { return i18n.t("uiQuestNeedsManager.visibilityPromotion"); } },
  { value: "PARTNERSHIPS", get label() { return i18n.t("uiQuestNeedsManager.partnerships"); } },
  { value: "VOLUNTEER", get label() { return i18n.t("uiQuestNeedsManager.volunteers"); } },
];

export const NEED_STATUSES = [
  { value: "OPEN", get label() { return i18n.t("uiQuestNeedsManager.open"); } },
  { value: "ACTIVE", get label() { return i18n.t("uiQuestNeedsManager.active"); } },
  { value: "MET", get label() { return i18n.t("uiQuestNeedsManager.met"); } },
];

interface NeedForm {
  title: string;
  description: string;
  category: string;
  status: string;
  /** Besoin public : visible sur la face d'une quête réservée (membres de la guilde, suivi). */
  is_public: boolean;
  /** Le commanditaire exige un échange découverte (visio) avant d'accepter une réponse (PA, 2026-12-15). */
  requires_discovery_call: boolean;
  /** Où l'on parle des réponses : message de groupe privé (par défaut) ou un salon de la quête. */
  response_channel: "conversation" | "room";
  response_room_id: string;
}
const emptyForm: NeedForm = {
  title: "", description: "", category: "GENERAL", status: "OPEN", is_public: false,
  requires_discovery_call: false, response_channel: "conversation", response_room_id: "",
};

interface QuestNeedsManagerProps {
  questId: string;
  questOwnerId: string;
  /** Read-only view (no edit controls) */
  readOnly?: boolean;
}

export function QuestNeedsManager({ questId, questOwnerId, readOnly: readOnlyProp = false }: QuestNeedsManagerProps) {
  // En aperçu (« Voir en tant que »), aucune commande de modification ; en aperçu public, la lecture se fait sans session.
  const { readOnly: previewReadOnly, mode: previewMode } = useViewAs();
  const readOnly = readOnlyProp || previewReadOnly;
  const { client, key } = useDataClient();
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const qc = useQueryClient();

  const isOwner = currentUser.id === questOwnerId;
  // Allow quest participants with ADMIN role to also manage needs
  const { data: participantRole } = useQuery({
    queryKey: ["quest-participant-role", questId, currentUser.id],
    enabled: !!questId && !!currentUser.id && !isOwner,
    queryFn: async () => {
      const { data } = await supabase
        .from("quest_participants")
        .select("role")
        .eq("quest_id", questId)
        .eq("user_id", currentUser.id)
        .maybeSingle();
      return data?.role ?? null;
    },
  });
  // Responsables de la quête (lead du registre compris), comme la base les reconnaît.
  const { data: myAccess } = useMyQuestAccess(questId, currentUser.id);
  // Un visiteur sans compte ne modifie jamais rien (PA, 2026-12-15 : il lit les besoins que la base lui montre).
  const canEdit = !!currentUser.id && (isOwner || participantRole === "ADMIN" || !!myAccess?.is_admin);

  // Le titre et la présentation de la quête nourrissent la description proposée d'un besoin (rien n'est inventé).
  const { data: questInfo } = useQuery({
    queryKey: ["quest-needs-context", questId],
    enabled: !!questId && !!currentUser.id,
    queryFn: async () => {
      const { data } = await supabase.from("quests").select("title, description").eq("id", questId).maybeSingle();
      return data as { title: string | null; description: string | null } | null;
    },
    staleTime: 5 * 60_000,
  });

  // « Proposer mon aide » par besoin (PA, 28/12) : tout membre connecté hors équipe ; l'équipe rattache (à venir).
  // En « Voir en tant que », le bouton est montré grisé : l'aperçu ne s'écrit jamais.
  const canOffer = !!currentUser.id && !canEdit && !previewMode;
  const [offerFor, setOfferFor] = useState<OfferTarget | null>(null);
  // « Rattacher » (PA, 28/12) : l'équipe désigne qui prend en charge un besoin ; la base lit les règles de la table.
  const [attachFor, setAttachFor] = useState<{ id: string; title: string } | null>(null);
  const { data: handlers = [] } = useQuestNeedHandlers(questId, previewMode !== "public");
  const { data: myPendingNeedIds = [] } = useQuery({
    queryKey: ["quest-needs-my-offers", questId, currentUser.id],
    enabled: !!questId && canOffer,
    queryFn: async () => {
      const { data } = await (supabase as any).from("quest_proposals").select("need_id")
        .eq("quest_id", questId).eq("proposer_type", "USER").eq("proposer_id", currentUser.id).eq("status", "PENDING");
      return ((data ?? []) as { need_id: string | null }[]).map((r) => r.need_id).filter((v): v is string => !!v);
    },
  });

  const { data: needs = [], isLoading } = useQuery({
    queryKey: key(["quest-needs", questId]),
    queryFn: async () => {
      const { data, error } = await client
        .from("quest_needs" as any)
        .select("*")
        .eq("quest_id", questId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as any[];
    },
    enabled: !!questId,
  });

  // Salons de la quête, que le commanditaire peut choisir pour parler des réponses à un besoin.
  const { data: rooms = [] } = useQuery({
    queryKey: ["quest-rooms", questId],
    enabled: !!questId && canEdit && !readOnly,
    queryFn: async () => {
      const { data } = await (supabase as any).from("discussion_rooms").select("id, name")
        .eq("scope_type", "QUEST").eq("scope_id", questId).order("sort_order");
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  // Un besoin ouvert depuis ailleurs (onglet « Besoins » d'un territoire) : on l'amène à l'écran et on le marque.
  const { hash } = useLocation();
  const targetNeed = hash.startsWith("#need-") ? hash.slice(1) : null;
  useEffect(() => {
    if (!targetNeed || needs.length === 0) return;
    const frame = requestAnimationFrame(() => document.getElementById(targetNeed)?.scrollIntoView({ behavior: "smooth", block: "center" }));
    return () => cancelAnimationFrame(frame);
  }, [targetNeed, needs.length]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<NeedForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (need: any) => {
    setEditingId(need.id);
    setForm({
      title: need.title,
      description: need.description || "",
      category: need.category || "GENERAL",
      status: need.status || "OPEN",
      is_public: !!need.is_public,
      requires_discovery_call: !!need.requires_discovery_call,
      response_channel: need.response_channel === "room" ? "room" : "conversation",
      response_room_id: need.response_room_id ?? "",
    });
    setDialogOpen(true);
  };

  const saveNeed = async () => {
    if (!form.title.trim() || !currentUser.id) return;
    setSaving(true);
    const payload: any = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      category: form.category,
      status: form.status,
      is_public: form.is_public,
      requires_discovery_call: form.requires_discovery_call,
      response_channel: form.response_channel === "room" && form.response_room_id ? "room" : "conversation",
      response_room_id: form.response_channel === "room" && form.response_room_id ? form.response_room_id : null,
    };
    if (editingId) {
      const { error } = await supabase.from("quest_needs" as any).update(payload).eq("id", editingId);
      if (error) { toast({ title: t("uiQuestNeedsManager.errorSaving"), variant: "destructive" }); setSaving(false); return; }
      toast({ title: t("uiQuestNeedsManager.needUpdated") });
    } else {
      payload.quest_id = questId;
      payload.created_by_user_id = currentUser.id;
      const { error } = await supabase.from("quest_needs" as any).insert(payload);
      if (error) { toast({ title: t("uiQuestNeedsManager.errorSaving"), variant: "destructive" }); setSaving(false); return; }
      // Auto-post an update for the new opportunity
      const catLabel = NEED_CATEGORIES.find(c => c.value === form.category)?.label ?? form.category;
      await supabase.from("quest_updates").insert({
        quest_id: questId,
        author_id: currentUser.id,
        title: `🆕 New opportunity: ${form.title.trim()}`,
        content: `A new **${catLabel}** opportunity has been posted: **${form.title.trim()}**${form.description.trim() ? `\n\n${form.description.trim()}` : ""}\n\n[View in Explore tab →](${window.location.pathname}?tab=explore)`,
        type: "OPPORTUNITY",
        visibility: "PUBLIC",
      });
      qc.invalidateQueries({ queryKey: ["quest-updates", questId] });
      toast({ title: t("uiQuestNeedsManager.needAdded") });
    }
    qc.invalidateQueries({ queryKey: ["quest-needs", questId] });
    setSaving(false);
    setDialogOpen(false);
  };

  const deleteNeed = async (id: string) => {
    if (!confirm(t("uiQuestNeedsManager.removeThisNeed"))) return;
    await supabase.from("quest_needs" as any).delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["quest-needs", questId] });
    toast({ title: t("uiQuestNeedsManager.needRemoved") });
  };

  // Quête cachée : ses besoins ne sont vus que de son équipe, ni rapprochés de personne (décision de PA, 2026-12-15).
  const { data: effectiveMode } = useQuery({
    queryKey: ["quest-effective-access", questId],
    enabled: !!questId && canEdit && !readOnly,
    queryFn: async () => {
      const { data } = await supabase.rpc("quest_effective_access", { _quest_id: questId });
      return ((data as { mode?: string } | null)?.mode ?? null) as string | null;
    },
  });
  const hiddenQuest = effectiveMode === "hidden";

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-3">
      {!readOnly && canEdit && hiddenQuest && (
        <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
          <EyeOff className="h-4 w-4 mt-0.5 shrink-0 text-warning-foreground" />
          <div className="space-y-1">
            <p className="font-medium">{t("uiQuestNeedsManager.hiddenQuestTitle")}</p>
            <p className="text-muted-foreground">{t("uiQuestNeedsManager.hiddenQuestBody")}</p>
            <Link to={`/quests/${questId}/settings?tab=access`} className="text-primary underline-offset-2 hover:underline">
              {t("uiQuestNeedsManager.hiddenQuestLink")}
            </Link>
          </div>
        </div>
      )}
      {!readOnly && canEdit && (
        <div className="flex justify-end">
          <Button size="sm" variant="default" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5 mr-1" /> {t("questActivity.addNeed")}
          </Button>
        </div>
      )}

      {needs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          <Lightbulb className="h-8 w-8 mx-auto mb-2 opacity-40" />
          <p>{t("uiQuestNeedsManager.noNeedsListedYet")}</p>
          {!readOnly && canEdit && (
            <p className="mt-1 text-xs">{t("uiQuestNeedsManager.addWhatThisQuestRequiresSkills")}</p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {needs.map((need: any) => {
            const cat = NEED_CATEGORIES.find(c => c.value === need.category);
            return (
              <div
                key={need.id}
                id={needAnchor(need.id)}
                className={`rounded-lg border bg-card p-3 flex flex-wrap sm:flex-nowrap items-start gap-3 scroll-mt-24 ${targetNeed === needAnchor(need.id) ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
              >
                <div className="flex-1 min-w-[12rem] space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <NeedTitle needId={need.id} text={need.title} i18n={need.title_i18n} />
                    <Badge variant="outline" className={`text-xs ${toneClass(need.status === "ACTIVE" ? "warning" : need.status)}`}>
                      {NEED_STATUSES.find(s => s.value === need.status)?.label ?? need.status}
                    </Badge>
                    {cat && (
                      <Badge variant="secondary" className="text-xs">{cat.label}</Badge>
                    )}
                    {need.is_public && <Badge variant="outline" className="text-xs">{t("questRegister.publicNeed")}</Badge>}
                  </div>
                  {need.description && (
                    <NeedDescription needId={need.id} text={need.description} i18n={need.description_i18n} />
                  )}
                  <NeedHandlerLine questId={questId} handler={activeHandler(handlers, need.id)}
                    canManage={canEdit && !previewMode} userId={currentUser.id || null} readOnly={!!previewMode} />
                </div>
                {!readOnly && canEdit && (
                  <div className="flex items-center gap-1 shrink-0">
                    {need.status !== "MET" && (
                      <Button size="sm" variant="outline" className="h-7 gap-1" title={t("needHandler.attach")}
                        onClick={() => setAttachFor({ id: need.id, title: need.title })}>
                        <Link2 className="h-3.5 w-3.5" /> {t("needHandler.attach")}
                      </Button>
                    )}
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(need)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteNeed(need.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
                {need.status !== "MET" && canOffer && (
                  myPendingNeedIds.includes(need.id) ? (
                    <Button size="sm" variant="secondary" className="h-8 shrink-0 gap-1"
                      onClick={() => setOfferFor({ need_id: need.id, title: need.title, quest_title: questInfo?.title ?? "", my_proposal_pending: true })}>
                      <Check className="h-3.5 w-3.5" /> {t("needsExplore.offerSent")}
                    </Button>
                  ) : (
                    <Button size="sm" className="h-8 shrink-0 gap-1"
                      onClick={() => setOfferFor({ need_id: need.id, title: need.title, quest_title: questInfo?.title ?? "", my_proposal_pending: false })}>
                      <HandHeart className="h-3.5 w-3.5" /> {t("needsExplore.offerHelp")}
                    </Button>
                  )
                )}
                {need.status !== "MET" && previewMode && (
                  <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1" disabled title={t("uiQuestNeedsManager.offerPreview")}>
                    <HandHeart className="h-3.5 w-3.5" /> {t(previewMode === "public" ? "questActivity.offerHelpGuest" : "needsExplore.offerHelp")}
                  </Button>
                )}
                {/* Sans compte : aller plus loin lance l'inscription, qui ramène ici (PA, 2026-12-15). */}
                {!currentUser.id && need.status !== "MET" && (
                  <Button asChild size="sm" variant="outline" className="h-8 shrink-0 gap-1">
                    <Link to={needSignupLink({ id: need.id, quest_id: questId })}>
                      <HandHeart className="h-3.5 w-3.5" /> {t("questActivity.offerHelpGuest")}
                    </Link>
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <AttachNeedHandlerDialog questId={questId} need={attachFor} onClose={() => setAttachFor(null)} />

      <OfferHelpDialog
        need={offerFor}
        onClose={() => setOfferFor(null)}
        onSent={() => { void qc.invalidateQueries({ queryKey: ["quest-needs-my-offers", questId] }); }}
      />

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? t("uiQuestNeedsManager.editOpportunity") : t("uiQuestNeedsManager.addAnOpportunity")}</DialogTitle>
            <DialogDescription>
              {t("uiQuestNeedsManager.describeWhatThisQuestNeedsFrom")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1 block">{t("uiQuestNeedsManager.title")} <span className="text-destructive">*</span></label>
              <Input
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder={t("uiQuestNeedsManager.eGUxDesignerFor2")}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-sm font-medium">{t("uiQuestNeedsManager.description")}</label>
                {form.title.trim().length > 2 && (
                  <AIWriterButton type="need_description" label={t("aiProposals.proposeNeed")}
                    context={{ title: form.title.trim(), category: form.category, questTitle: questInfo?.title ?? "", questDescription: questInfo?.description ?? "" }}
                    currentText={form.description} onAccept={(text) => setForm((f) => ({ ...f, description: text }))} />
                )}
              </div>
              <Textarea
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder={t("uiQuestNeedsManager.moreDetailsAboutThisNeed")}
                rows={3}
                className="resize-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1 block">{t("uiQuestNeedsManager.category")}</label>
                <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {NEED_CATEGORIES.map(c => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{t("uiQuestNeedsManager.status")}</label>
                <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {NEED_STATUSES.map(s => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <span>
                <span className="block text-sm font-medium">{t("questRegister.publicNeed")}</span>
                <span className="block text-xs text-muted-foreground">{t("questRegister.publicNeedHint")}</span>
              </span>
              <Switch checked={form.is_public} onCheckedChange={(v) => setForm(f => ({ ...f, is_public: v }))} />
            </label>
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-sm font-medium">{t("needResponse.settings.title")}</p>
              <label className="flex items-center justify-between gap-3">
                <span>
                  <span className="block text-sm">{t("needResponse.settings.discoveryCall")}</span>
                  <span className="block text-xs text-muted-foreground">{t("needResponse.settings.discoveryCallHint")}</span>
                </span>
                <Switch checked={form.requires_discovery_call}
                  onCheckedChange={(v) => setForm(f => ({ ...f, requires_discovery_call: v }))} />
              </label>
              <div>
                <label className="text-sm mb-1 block">{t("needResponse.settings.channel")}</label>
                <Select value={form.response_channel}
                  onValueChange={(v) => setForm(f => ({ ...f, response_channel: v === "room" ? "room" : "conversation" }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="conversation">{t("needResponse.settings.channelConversation")}</SelectItem>
                    <SelectItem value="room" disabled={rooms.length === 0}>{t("needResponse.settings.channelRoom")}</SelectItem>
                  </SelectContent>
                </Select>
                {rooms.length === 0 && <p className="mt-1 text-xs text-muted-foreground">{t("needResponse.settings.noRoom")}</p>}
              </div>
              {form.response_channel === "room" && rooms.length > 0 && (
                <Select value={form.response_room_id} onValueChange={(v) => setForm(f => ({ ...f, response_room_id: v }))}>
                  <SelectTrigger aria-label={t("needResponse.settings.room")}><SelectValue placeholder={t("needResponse.settings.roomPlaceholder")} /></SelectTrigger>
                  <SelectContent>
                    {rooms.map((r) => <SelectItem key={r.id} value={r.id}>{defaultNameLabel(r.name)}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{t("uiQuestNeedsManager.cancel")}</Button>
            <Button onClick={saveNeed} disabled={saving || !form.title.trim()}>
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              {editingId ? t("uiQuestNeedsManager.update") : t("questActivity.addNeed")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
