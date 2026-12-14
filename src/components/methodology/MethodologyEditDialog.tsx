import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Languages, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTopics } from "@/hooks/useSupabaseData";
import { translateTopicName } from "@/lib/entityLabels";
import { useMethodologyFacets, useMethodologyRpc, usePublishableEntities, type MethodologyDetail } from "@/hooks/useMethodologies";
import {
  DEFAULT_LICENSE, FACET_KINDS, facetLabel, methodologyErrorKey, parseAudiences, toggleFacet, type FacetValue,
} from "@/lib/methodologies";
import { withInitialPublisher } from "@/lib/methodologyProposals";
import {
  languageFlaggedByEdit, methodologyDescription, methodologyEditTexts, methodologyLanguage, methodologySummary, methodologyTitle,
} from "@/lib/methodologyText";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Absent : création. */
  methodology?: MethodologyDetail;
  /** Création depuis la page d'une guilde ou d'une organisation que la personne administre : éditrice préremplie. */
  initialPublisher?: { type: "GUILD" | "COMPANY"; id: string; name: string };
}

export function MethodologyEditDialog({ open, onOpenChange, methodology, initialPublisher }: Props) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const currentUser = useCurrentUser();
  const isCreate = !methodology;
  // On écrit toujours dans la langue de l'interface (décision de PA, 2026-12-14).
  const lang = methodologyLanguage(i18n.language);
  const existing = methodology ? methodologyEditTexts(methodology, lang) : null;
  const missingHere = !!existing && !existing.exists;
  const flagged = methodology ? languageFlaggedByEdit(methodology, lang) : null;
  const { data: topics = [] } = useTopics();
  const { data: facets = [] } = useMethodologyFacets();
  const { data: publishableRows = [] } = usePublishableEntities(currentUser.id, open && isCreate);
  // L'éditrice préremplie reste choisie même si la liste ne la connaît pas (admin de la plateforme) : la base décide.
  const publishable = withInitialPublisher(publishableRows, initialPublisher);
  const initialValue = initialPublisher ? `${initialPublisher.type}:${initialPublisher.id}` : "none";
  const create = useMethodologyRpc<Record<string, unknown>, { id: string; slug: string }>("create_methodology");
  const update = useMethodologyRpc<Record<string, unknown>, number>("update_methodology");

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState("");
  const [license, setLicense] = useState(DEFAULT_LICENSE);
  const [audiences, setAudiences] = useState("");
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [selectedFacets, setSelectedFacets] = useState<FacetValue[]>([]);
  const [publisher, setPublisher] = useState("none");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    // Seulement le texte de cette langue : jamais l'autre, qu'on enregistrerait sous la mauvaise étiquette.
    const texts = methodology ? methodologyEditTexts(methodology, lang) : null;
    setTitle(texts?.title ?? "");
    setSummary(texts?.summary ?? "");
    setDescription(texts?.description ?? "");
    setCover(methodology?.cover_image_url ?? "");
    setLicense(methodology?.license ?? DEFAULT_LICENSE);
    setAudiences((methodology?.audiences ?? []).join(", "));
    setTopicIds(methodology?.topic_ids ?? []);
    setSelectedFacets(methodology?.facets ?? []);
    setPublisher(initialValue);
    setNote("");
  }, [open, methodology, lang, initialValue]);

  // Une variante garde sa licence (partage dans les mêmes conditions) : la base refuse de la changer.
  const licenseLocked = !!methodology && (methodology.parent_id !== null || methodology.detached_from_id !== null);
  const busy = create.isPending || update.isPending;
  // Une langue que la fiche n'a pas encore peut rester vide : on ne change alors que le reste (facettes, image…).
  const leavesTextAlone = missingHere && !title.trim() && !summary.trim() && !description.trim();
  const canSave = title.trim().length >= 2 || leavesTextAlone;

  const submit = async () => {
    const card = {
      p_title: title.trim(),
      p_summary: summary.trim() || null,
      p_description: description.trim() || null,
      p_cover_image_url: cover.trim() || null,
      p_license: license.trim() || DEFAULT_LICENSE,
      p_topic_ids: topicIds,
      p_facets: selectedFacets,
      p_audiences: parseAudiences(audiences),
      p_note: note.trim() || null,
      p_language: lang,
    };
    try {
      if (isCreate) {
        const [type, id] = publisher === "none" ? [null, null] : publisher.split(":");
        const res = await create.mutateAsync({
          ...card,
          p_publisher_guild_id: type === "GUILD" ? id : null,
          p_publisher_company_id: type === "COMPANY" ? id : null,
        });
        toast.success(t("methodologies.edit.created"));
        onOpenChange(false);
        navigate(`/methodologies/${res.slug}`);
      } else {
        await update.mutateAsync({ ...card, p_methodology_id: methodology.id, p_expected_version: methodology.current_version });
        toast.success(t("methodologies.edit.saved"));
        onOpenChange(false);
      }
    } catch (e) {
      toast.error(t(methodologyErrorKey((e as Error).message)));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isCreate ? t("methodologies.edit.createTitle") : t("methodologies.edit.editTitle")}</DialogTitle>
          <DialogDescription>{isCreate ? t("methodologies.edit.createHint") : t("methodologies.edit.editHint")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <Languages className="h-3.5 w-3.5" /> {t(`methodologies.translation.writingIn.${lang}`)}
            </p>
            {missingHere && <p>{t(`methodologies.translation.missingHere.${lang}`)}</p>}
            {flagged && <p>{t(`methodologies.translation.otherFlagged.${flagged}`)}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="methodology-title">{t("methodologies.edit.title")}</Label>
            <Input id="methodology-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)}
              placeholder={missingHere && methodology ? methodologyTitle(methodology, lang) : undefined} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="methodology-summary">{t("methodologies.edit.summary")}</Label>
            <Textarea id="methodology-summary" value={summary} maxLength={600} rows={2} onChange={(e) => setSummary(e.target.value)}
              placeholder={missingHere && methodology ? methodologySummary(methodology, lang) ?? undefined : undefined} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="methodology-description">{t("methodologies.edit.description")}</Label>
            <Textarea id="methodology-description" value={description} maxLength={20000} rows={8} onChange={(e) => setDescription(e.target.value)}
              placeholder={missingHere && methodology ? methodologyDescription(methodology, lang) ?? undefined : undefined} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="methodology-cover">{t("methodologies.edit.cover")}</Label>
              <Input id="methodology-cover" type="url" placeholder="https://…" value={cover} onChange={(e) => setCover(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="methodology-license">{t("methodologies.edit.license")}</Label>
              <Input id="methodology-license" value={license} maxLength={80} disabled={licenseLocked} onChange={(e) => setLicense(e.target.value)} />
              {licenseLocked && <p className="text-xs text-muted-foreground">{t("methodologies.edit.licenseLocked")}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{t("methodologies.edit.houses")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {topics.map((topic: any) => {
                const on = topicIds.includes(topic.id);
                return (
                  <button key={topic.id} type="button" aria-pressed={on}
                    onClick={() => setTopicIds(on ? topicIds.filter((id) => id !== topic.id) : [...topicIds, topic.id].slice(0, 8))}>
                    <Badge variant={on ? "default" : "outline"} className="cursor-pointer">{translateTopicName(topic.name, t)}</Badge>
                  </button>
                );
              })}
            </div>
          </div>

          {FACET_KINDS.map((kind) => (
            <div key={kind} className="space-y-1.5">
              <Label>{t(`methodologies.facets.${kind}`)}</Label>
              <div className="flex flex-wrap gap-1.5">
                {facets.filter((f) => f.kind === kind).map((f) => {
                  const on = selectedFacets.some((v) => v.kind === kind && v.code === f.code);
                  return (
                    <button key={f.code} type="button" aria-pressed={on} onClick={() => setSelectedFacets(toggleFacet(selectedFacets, { kind, code: f.code }))}>
                      <Badge variant={on ? "default" : "outline"} className="cursor-pointer">{facetLabel(f, i18n.language)}</Badge>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="space-y-1.5">
            <Label htmlFor="methodology-audiences">{t("methodologies.facets.audience")}</Label>
            <Input id="methodology-audiences" value={audiences} placeholder={t("methodologies.edit.audiencesPlaceholder")}
              onChange={(e) => setAudiences(e.target.value)} />
          </div>

          {isCreate && publishable.length > 0 && (
            <div className="space-y-1.5">
              <Label>{t("methodologies.edit.publisher")}</Label>
              <Select value={publisher} onValueChange={setPublisher}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("methodologies.edit.publisherNone")}</SelectItem>
                  {publishable.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {!isCreate && (
            <div className="space-y-1.5">
              <Label htmlFor="methodology-note">{t("methodologies.edit.note")}</Label>
              <Input id="methodology-note" value={note} maxLength={300} placeholder={t("methodologies.edit.notePlaceholder")}
                onChange={(e) => setNote(e.target.value)} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button onClick={submit} disabled={busy || !canSave}>
            {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            {isCreate ? t("methodologies.edit.create") : t("methodologies.edit.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
