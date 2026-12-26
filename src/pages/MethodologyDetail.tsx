import { useMemo, useRef, useState } from "react";
import { METHODOLOGIES_TAB_PATH } from "@/lib/exploreTabs";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatDistanceToNow } from "date-fns";
import { fr as frLocale, enUS } from "date-fns/locale";
import {
  BadgeCheck, BookOpen, Building2, Compass, Library, FileText, GitBranch, History, Languages, Link2, Loader2, Pencil, Scissors,
  ShieldCheck, Upload, UserPlus, Users, X,
} from "lucide-react";
import { toast } from "sonner";
import ReactMarkdown, { type Components } from "react-markdown";
import { PageShell } from "@/components/PageShell";
import { UnitCoverImage } from "@/components/UnitCoverImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import { siteReadingErrorKey } from "@/lib/siteReading";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useTopics } from "@/hooks/useSupabaseData";
import { useUserRoles } from "@/lib/admin";
import { translateTopicName } from "@/lib/entityLabels";
import {
  useMethodology, useMethodologyFacets, useMethodologyRpc, usePublishableEntities, type MethodologyDetail as Detail,
  type PersonLite,
} from "@/hooks/useMethodologies";
import { MethodologyEditDialog } from "@/components/methodology/MethodologyEditDialog";
import {
  DOCUMENTS_BUCKET, FACET_KINDS, audienceLabel, canEditMethodology, documentPath, documentTitleIsUrl, facetLabel,
  licenseToConfirm, methodologyCatalogMention, methodologyErrorKey, sortPractitioners,
} from "@/lib/methodologies";
import {
  methodologyLanguage, methodologyReading, methodologySummary, methodologyText, methodologyTitle,
} from "@/lib/methodologyText";

function PersonChip({ person, suffix }: { person: PersonLite; suffix?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs">
      <Link to={`/users/${person.user_id}`} className="inline-flex items-center gap-1.5 font-medium hover:text-primary">
        <Avatar className="h-5 w-5"><AvatarImage src={person.avatar_url ?? undefined} /><AvatarFallback className="text-[11px]">{person.name?.[0] ?? "?"}</AvatarFallback></Avatar>
        {person.name ?? "—"}
      </Link>
      {suffix}
    </span>
  );
}

function Section({ id, title, icon: Icon, children, action }: { id?: string; title: string; icon: typeof BookOpen; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section id={id} className="space-y-3 scroll-mt-24">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold flex items-center gap-2"><Icon className="h-5 w-5 text-primary" /> {title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Documents : fichiers déposés chez nous, ou liens avec une copie minimale lue par scrape-entity. */
function DocumentsSection({ m, canEdit }: { m: Detail; canEdit: boolean }) {
  const { t } = useTranslation();
  const add = useMethodologyRpc("add_methodology_document");
  const remove = useMethodologyRpc("remove_methodology_document");
  const fileInput = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown) => toast.error(t(methodologyErrorKey((e as Error)?.message)));

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const path = documentPath(m.id, file.name);
      const { error } = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (error) throw error;
      await add.mutateAsync({ p_methodology_id: m.id, p_kind: "file", p_title: file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 200) || file.name, p_storage_path: path });
      toast.success(t("methodologies.documents.added"));
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const addLink = async () => {
    const target = url.trim();
    if (!/^https?:\/\//i.test(target)) { toast.error(t("methodologies.errors.methodology_document_invalid")); return; }
    setBusy(true);
    try {
      // Copie minimale : titre et court extrait du document, avec son adresse (jamais le document entier).
      const scraped = await callFunction<{ name?: string | null; description?: string | null; excerpt?: string | null }>("scrape-entity", { url: target });
      const refused = siteReadingErrorKey(scraped.error);
      if (refused) { toast.error(t(refused)); return; }
      const title = (scraped.data?.name ?? "").trim() || new URL(target).hostname;
      const excerpt = ((scraped.data?.description ?? "") || (scraped.data?.excerpt ?? "")).trim().slice(0, 300) || null;
      await add.mutateAsync({ p_methodology_id: m.id, p_kind: "link", p_title: title.slice(0, 200), p_url: target, p_excerpt: excerpt });
      setUrl("");
      toast.success(t("methodologies.documents.added"));
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  // L'espace de stockage est privé (les espaces publics sont refusés) : un fichier s'ouvre par un lien temporaire,
  // que la règle de lecture accorde à tout le monde, visiteurs compris. L'onglet est ouvert avant l'attente,
  // sinon le navigateur le bloque.
  const openFile = async (path: string) => {
    const tab = window.open("", "_blank");
    const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) {
      tab?.close();
      toast.error(t("methodologies.documents.openFailed"));
      return;
    }
    if (tab) tab.location.href = data.signedUrl;
    else window.location.assign(data.signedUrl);
  };

  return (
    <Section id="documents" title={t("methodologies.documents.title")} icon={FileText}>
      <p className="text-xs text-muted-foreground">
        {licenseToConfirm(m.license) ? t("methodologies.documents.licenseToConfirmNote") : t("methodologies.documents.licenseNote", { license: m.license })}
      </p>
      {m.documents.length === 0 && <p className="text-sm text-muted-foreground">{t("methodologies.documents.empty")}</p>}
      <ul className="space-y-2">
        {m.documents.map((d) => {
          const filePath = d.kind === "file" ? d.storage_path : null;
          const href = filePath ? "#" : d.url ?? "#";
          return (
            <li key={d.id} className="rounded-lg border border-border bg-card/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary inline-flex items-center gap-1.5"
                    onClick={filePath ? (e) => { e.preventDefault(); void openFile(filePath); } : undefined}>
                    {d.kind === "file" ? <FileText className="h-4 w-4 shrink-0" /> : <Link2 className="h-4 w-4 shrink-0" />}
                    <span className="break-all">{d.title}</span>
                  </a>
                  {d.excerpt && <p className="text-xs text-muted-foreground mt-1 line-clamp-3">{d.excerpt}</p>}
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {d.kind !== "link" ? t("methodologies.documents.hosted")
                      : documentTitleIsUrl(d.title, d.url) ? t("methodologies.documents.externalLink")
                      : t("methodologies.documents.externalSource", { url: d.url })}
                    {" · "}{licenseToConfirm(d.license) ? t("methodologies.licenseToConfirm") : d.license}
                  </p>
                </div>
                {canEdit && (
                  <Button variant="ghost" size="icon" aria-label={t("methodologies.documents.remove")}
                    onClick={() => remove.mutateAsync({ p_document_id: d.id }).catch(fail)}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <input ref={fileInput} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
            <Upload className="h-4 w-4 mr-1" /> {t("methodologies.documents.upload")}
          </Button>
          <Input className="flex-1 min-w-[200px] h-9" type="url" placeholder={t("methodologies.documents.linkPlaceholder")} value={url}
            onChange={(e) => setUrl(e.target.value)} />
          <Button variant="outline" size="sm" disabled={busy || !url.trim()} onClick={addLink}>
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Link2 className="h-4 w-4 mr-1" />} {t("methodologies.documents.addLink")}
          </Button>
        </div>
      )}
    </Section>
  );
}

/** Mise en forme des descriptions (fiches importées en Markdown) : le plugin typography n'est pas actif. */
const DESCRIPTION_MARKDOWN: Components = {
  h1: ({ children }) => <h3 className="text-base font-semibold text-foreground pt-1">{children}</h3>,
  h2: ({ children }) => <h3 className="text-base font-semibold text-foreground pt-1">{children}</h3>,
  h3: ({ children }) => <h4 className="text-sm font-semibold text-foreground">{children}</h4>,
  p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 break-words">{children}</a>
  ),
};

export default function MethodologyDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const currentUser = useCurrentUser();
  const userId = currentUser.id ?? null;
  const { data: m, isLoading } = useMethodology(slug);
  const { data: facets = [] } = useMethodologyFacets();
  const { data: topics = [] } = useTopics();
  const { isAdmin: isPlatformAdmin } = useUserRoles(userId ?? undefined);
  const { data: myEntities = [] } = usePublishableEntities(userId ?? undefined, !!userId);
  const lng = i18n.language;
  useDocumentTitle(m ? methodologyTitle(m, lng) : t("methodologies.title"));

  const declare = useMethodologyRpc("declare_practice");
  const withdraw = useMethodologyRpc("withdraw_practice");
  const visibility = useMethodologyRpc("set_practice_visibility");
  const recognise = useMethodologyRpc("recognise_practitioner");
  const steward = useMethodologyRpc("set_methodology_steward");
  const entityUse = useMethodologyRpc("declare_entity_use");
  const variant = useMethodologyRpc<Record<string, unknown>, { slug: string }>("create_variant");
  const detach = useMethodologyRpc("detach_variant");

  const [editOpen, setEditOpen] = useState(false);
  const [variantTitle, setVariantTitle] = useState("");
  const [variantPublisher, setVariantPublisher] = useState("none");
  const [variantOpen, setVariantOpen] = useState(false);
  const [detachOpen, setDetachOpen] = useState(false);
  const [entityChoice, setEntityChoice] = useState("");

  const stewardIds = useMemo(() => (m?.stewards ?? []).map((s) => s.user_id), [m]);
  const practitioners = useMemo(() => sortPractitioners(m?.practitioners ?? []), [m]);
  const dateLocale = i18n.language?.startsWith("fr") ? frLocale : enUS;

  if (isLoading) return <PageShell><div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (!m) {
    return (
      <PageShell>
        <p className="text-muted-foreground">{t("methodologies.notFound")}</p>
        <Button asChild variant="link" className="px-0"><Link to={METHODOLOGIES_TAB_PATH}>{t("methodologies.backToList")}</Link></Button>
      </PageShell>
    );
  }

  const fail = (e: unknown) => toast.error(t(methodologyErrorKey((e as Error)?.message)));
  const isSteward = !!userId && stewardIds.includes(userId);
  const canEdit = canEditMethodology(m, stewardIds, userId, isPlatformAdmin);
  const isPublisherAdmin = !!m.publisher && myEntities.some((e) => e.value === `${m.publisher!.type}:${m.publisher!.id}`);
  const canManageStewards = canEdit || isPublisherAdmin;
  const mine = practitioners.find((p) => p.user_id === userId);
  const isVariantCreator = !!userId && m.parent_id !== null && m.created_by === userId;
  const usedBy = new Set(m.entityUses.map((u) => `${u.entity_type}:${u.entity_id}`));
  const declarable = myEntities.filter((e) => !usedBy.has(e.value));
  const myUses = myEntities.filter((e) => usedBy.has(e.value));
  const topicNames = (topics as any[]).filter((tp) => m.topic_ids.includes(tp.id));
  const title = methodologyTitle(m, lng);
  const summary = methodologySummary(m, lng);
  const description = methodologyText(m, "description", lng);
  const reading = methodologyReading(m, lng);
  const catalog = methodologyCatalogMention(m);

  const createVariant = async () => {
    try {
      // Une variante peut être publiée au nom d'une structure que la personne administre (create_variant vérifie) ;
      // son titre est écrit dans la langue de l'interface.
      const [pubType, pubId] = variantPublisher === "none" ? [null, null] : variantPublisher.split(":");
      const res = await variant.mutateAsync({
        p_parent_id: m.id, p_title: variantTitle.trim(), p_language: methodologyLanguage(lng),
        p_publisher_guild_id: pubType === "GUILD" ? pubId : null, p_publisher_company_id: pubType === "COMPANY" ? pubId : null,
      });
      setVariantOpen(false);
      setVariantTitle("");
      toast.success(t("methodologies.variants.created"));
      navigate(`/methodologies/${res.slug}`);
    } catch (e) { fail(e); }
  };

  return (
    <PageShell>
      <div className="space-y-8 max-w-4xl">
        {/* ─── Fiche ─── */}
        <header className="space-y-4">
          <div className="rounded-xl overflow-hidden border border-border">
            <UnitCoverImage type="COURSE" imageUrl={m.cover_image_url} name={title} height="h-48" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-cyan-500/10 text-cyan-700 border-0">{t("methodologies.badge")}</Badge>
            <Badge variant="outline">{licenseToConfirm(m.license) ? t("methodologies.licenseToConfirm") : m.license}</Badge>
            {m.parent && (
              <Badge variant="outline" className="gap-1"><GitBranch className="h-3 w-3" />
                <Link to={`/methodologies/${m.parent.slug}`} className="hover:underline">{t("methodologies.variantOf", { title: methodologyTitle(m.parent, lng) })}</Link>
              </Badge>
            )}
            {m.detachedFrom && (
              <Badge variant="outline" className="gap-1"><Scissors className="h-3 w-3" />
                <Link to={`/methodologies/${m.detachedFrom.slug}`} className="hover:underline">{t("methodologies.detachedFrom", { title: methodologyTitle(m.detachedFrom, lng) })}</Link>
              </Badge>
            )}
            {m.publisher && (
              <Badge variant="secondary" className="gap-1"><Building2 className="h-3 w-3" />
                <Link to={m.publisher.type === "GUILD" ? `/guilds/${m.publisher.id}` : `/companies/${m.publisher.id}`} className="hover:underline">
                  {t("methodologies.publishedBy", { name: m.publisher.name })}
                </Link>
              </Badge>
            )}
            {catalog && (
              <Badge variant="secondary" className="gap-1"><Library className="h-3 w-3" />
                <Link to={catalog.href} className="hover:underline">{t("methodologies.referencedBy", { name: catalog.name })}</Link>
              </Badge>
            )}
          </div>
          <h1 className="font-display text-3xl font-bold flex items-center gap-2"><Compass className="h-7 w-7 text-primary shrink-0" /> {title}</h1>
          {summary && <p className="text-lg text-muted-foreground">{summary}</p>}
          {(reading.shownIn || reading.toReview) && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Languages className="h-3.5 w-3.5" />
              {reading.shownIn && <span>{t(`methodologies.translation.shownIn.${reading.shownIn}`)}</span>}
              {reading.toReview && (
                <Badge variant="outline" className="border-warning/40 text-warning-foreground" title={t("methodologies.translation.toReviewHint")}>
                  {t("methodologies.translation.toReview")}
                </Badge>
              )}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {userId && !mine && (
              <Button size="sm" onClick={() => declare.mutateAsync({ p_methodology_id: m.id }).then(() => toast.success(t("methodologies.practice.declared"))).catch(fail)}>
                <BadgeCheck className="h-4 w-4 mr-1" /> {t("methodologies.practice.declare")}
              </Button>
            )}
            {canEdit && (
              <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4 mr-1" /> {t("methodologies.edit.button")}</Button>
            )}
            {userId && (
              <Button size="sm" variant="outline" onClick={() => setVariantOpen((v) => !v)}><GitBranch className="h-4 w-4 mr-1" /> {t("methodologies.variants.create")}</Button>
            )}
            {isVariantCreator && (
              <Button size="sm" variant="outline" onClick={() => setDetachOpen(true)}><Scissors className="h-4 w-4 mr-1" /> {t("methodologies.variants.detach")}</Button>
            )}
          </div>
          {!userId && <p className="text-sm text-muted-foreground">{t("methodologies.practice.signInToDeclare")}</p>}

          {variantOpen && (
            <div className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
              <Label htmlFor="variant-title">{t("methodologies.variants.titleLabel")}</Label>
              <p className="text-xs text-muted-foreground">{t("methodologies.variants.hint")}</p>
              <div className="flex gap-2">
                <Input id="variant-title" value={variantTitle} maxLength={200} onChange={(e) => setVariantTitle(e.target.value)} />
                <Button size="sm" disabled={variant.isPending || variantTitle.trim().length < 2} onClick={createVariant}>{t("methodologies.variants.confirm")}</Button>
              </div>
              {myEntities.length > 0 && (
                <Select value={variantPublisher} onValueChange={setVariantPublisher}>
                  <SelectTrigger aria-label={t("methodologies.edit.publisher")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("methodologies.edit.publisherNone")}</SelectItem>
                    {myEntities.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {mine && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
              <p className="text-sm font-medium">
                {mine.status === "recognised" ? t("methodologies.practice.youAreRecognised") : t("methodologies.practice.youDeclared")}
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <Switch id="show-on-entities" checked={mine.show_on_entities}
                    onCheckedChange={(v) => visibility.mutateAsync({ p_methodology_id: m.id, p_show: v }).catch(fail)} />
                  <Label htmlFor="show-on-entities" className="text-sm">{t("methodologies.practice.showOnEntities")}</Label>
                </div>
                <Button size="sm" variant="ghost" onClick={() => withdraw.mutateAsync({ p_methodology_id: m.id }).catch(fail)}>
                  {t("methodologies.practice.withdraw")}
                </Button>
              </div>
            </div>
          )}
        </header>

        {description.text && (
          <Section title={t("methodologies.about")} icon={BookOpen}>
            {/* Markdown sans HTML brut : react-markdown échappe le HTML et neutralise les liens javascript:. */}
            <div className="space-y-3 text-sm leading-relaxed text-foreground/85">
              <ReactMarkdown components={DESCRIPTION_MARKDOWN}>{description.text}</ReactMarkdown>
            </div>
          </Section>
        )}

        {(topicNames.length > 0 || m.facets.length > 0 || m.audiences.length > 0) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {topicNames.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">{t("methodologies.house")}</p>
                <div className="flex flex-wrap gap-1">{topicNames.map((tp: any) => (
                  <Link key={tp.id} to={`/topics/${tp.slug}`}><Badge variant="secondary">{translateTopicName(tp.name, t)}</Badge></Link>
                ))}</div>
              </div>
            )}
            {FACET_KINDS.map((kind) => {
              const values = m.facets.filter((v) => v.kind === kind);
              if (values.length === 0) return null;
              return (
                <div key={kind}>
                  <p className="text-xs font-medium text-muted-foreground mb-1">{t(`methodologies.facets.${kind}`)}</p>
                  <div className="flex flex-wrap gap-1">{values.map((v) => (
                    <Badge key={v.code} variant="outline">{facetLabel(facets.find((f) => f.kind === kind && f.code === v.code) ?? { code: v.code, label_i18n: null }, i18n.language)}</Badge>
                  ))}</div>
                </div>
              );
            })}
            {m.audiences.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">{t("methodologies.facets.audience")}</p>
                <div className="flex flex-wrap gap-1">{m.audiences.map((a) => <Badge key={a} variant="outline">{audienceLabel(a, lng)}</Badge>)}</div>
              </div>
            )}
          </div>
        )}

        {m.source_quest_id && (
          <p className="text-sm text-muted-foreground">
            {t("methodologies.fromQuest")} <Link to={`/quests/${m.source_quest_id}`} className="text-primary hover:underline">{t("methodologies.fromQuestLink")}</Link>
          </p>
        )}

        <DocumentsSection m={m} canEdit={canEdit} />

        {/* ─── Gardien·nes ─── */}
        <Section title={t("methodologies.stewards.title")} icon={ShieldCheck}>
          <p className="text-xs text-muted-foreground">{t("methodologies.stewards.explain")}</p>
          <div className="flex flex-wrap gap-2">
            {m.stewards.map((s) => (
              <PersonChip key={s.user_id} person={s} suffix={canManageStewards && m.stewards.length > 1 ? (
                <button type="button" aria-label={t("methodologies.stewards.remove")} className="text-muted-foreground hover:text-destructive"
                  onClick={() => steward.mutateAsync({ p_methodology_id: m.id, p_user_id: s.user_id, p_add: false }).catch(fail)}>
                  <X className="h-3 w-3" />
                </button>
              ) : undefined} />
            ))}
          </div>
        </Section>

        {/* ─── Praticien·nes ─── */}
        <Section id="praticiens" title={t("methodologies.practitioners.title")} icon={Users}>
          <p className="text-xs text-muted-foreground">{t("methodologies.practitioners.explain")}</p>
          {practitioners.length === 0 && <p className="text-sm text-muted-foreground">{t("methodologies.practitioners.empty")}</p>}
          <ul className="space-y-2">
            {practitioners.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/50 p-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <PersonChip person={p} />
                  {p.status === "recognised"
                    ? <Badge className="bg-success/10 text-success-foreground border-0 gap-1"><BadgeCheck className="h-3 w-3" />{t("methodologies.practitioners.recognised")}</Badge>
                    : <Badge variant="outline">{t("methodologies.practitioners.declared")}</Badge>}
                  {p.note && <span className="text-xs text-muted-foreground">{p.note}</span>}
                </div>
                <div className="flex gap-1">
                  {isSteward && p.user_id !== userId && (
                    <Button size="sm" variant="ghost"
                      onClick={() => recognise.mutateAsync({ p_methodology_id: m.id, p_user_id: p.user_id, p_recognised: p.status !== "recognised" }).catch(fail)}>
                      {p.status === "recognised" ? t("methodologies.practitioners.unrecognise") : t("methodologies.practitioners.recognise")}
                    </Button>
                  )}
                  {canManageStewards && !stewardIds.includes(p.user_id) && (
                    <Button size="sm" variant="ghost" onClick={() => steward.mutateAsync({ p_methodology_id: m.id, p_user_id: p.user_id, p_add: true }).catch(fail)}>
                      <UserPlus className="h-3.5 w-3.5 mr-1" /> {t("methodologies.stewards.add")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Section>

        {/* ─── Structures qui l'utilisent ─── */}
        <Section title={t("methodologies.entities.title")} icon={Building2}>
          {m.entityUses.length === 0 && <p className="text-sm text-muted-foreground">{t("methodologies.entities.empty")}</p>}
          <div className="flex flex-wrap gap-2">
            {m.entityUses.map((u) => (
              <Link key={`${u.entity_type}:${u.entity_id}`} to={u.entity_type === "GUILD" ? `/guilds/${u.entity_id}` : `/companies/${u.entity_id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium hover:border-primary/30">
                {u.logo_url && <img src={u.logo_url} alt="" className="h-4 w-4 rounded" />}
                {u.name}
              </Link>
            ))}
          </div>
          {(declarable.length > 0 || myUses.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {declarable.length > 0 && (
                <>
                  <Select value={entityChoice} onValueChange={setEntityChoice}>
                    <SelectTrigger className="w-[240px] h-9"><SelectValue placeholder={t("methodologies.entities.choose")} /></SelectTrigger>
                    <SelectContent>{declarable.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button size="sm" variant="outline" disabled={!entityChoice} onClick={() => {
                    const [type, id] = entityChoice.split(":");
                    entityUse.mutateAsync({ p_methodology_id: m.id, p_entity_type: type, p_entity_id: id, p_uses: true })
                      .then(() => { setEntityChoice(""); toast.success(t("methodologies.entities.declared")); }).catch(fail);
                  }}>{t("methodologies.entities.declare")}</Button>
                </>
              )}
              {myUses.map((e) => (
                <Button key={e.value} size="sm" variant="ghost" onClick={() => {
                  const [type, id] = e.value.split(":");
                  entityUse.mutateAsync({ p_methodology_id: m.id, p_entity_type: type, p_entity_id: id, p_uses: false }).catch(fail);
                }}>{t("methodologies.entities.undeclare", { name: e.label })}</Button>
              ))}
            </div>
          )}
        </Section>

        {/* ─── Variantes ─── */}
        {m.variants.length > 0 && (
          <Section title={t("methodologies.variants.title")} icon={GitBranch}>
            <ul className="space-y-1.5">
              {m.variants.map((v) => (
                <li key={v.id}>
                  <Link to={`/methodologies/${v.slug}`} className="font-medium hover:text-primary">{methodologyTitle(v, lng)}</Link>
                  {methodologySummary(v, lng) && <span className="text-sm text-muted-foreground"> — {methodologySummary(v, lng)}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* ─── Historique ─── */}
        <Section title={t("methodologies.history.title")} icon={History}>
          <ol className="space-y-1 text-sm">
            {m.versions.map((v) => (
              <li key={v.id} className="flex flex-wrap gap-x-2 text-muted-foreground">
                <span className="font-medium text-foreground">{t("methodologies.history.version", { n: v.version })}</span>
                <span>{formatDistanceToNow(new Date(v.created_at), { addSuffix: true, locale: dateLocale })}</span>
                {v.language && <span>· {t(`methodologies.history.editedIn.${v.language}`)}</span>}
                {v.note && <span>— {v.note}</span>}
              </li>
            ))}
          </ol>
        </Section>
      </div>

      <MethodologyEditDialog open={editOpen} onOpenChange={setEditOpen} methodology={m} />
      <AlertDialog open={detachOpen} onOpenChange={setDetachOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("methodologies.variants.detachTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("methodologies.variants.detachExplain", { title: m.parent ? methodologyTitle(m.parent, lng) : "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => detach.mutateAsync({ p_methodology_id: m.id })
              .then(() => toast.success(t("methodologies.variants.detached"))).catch(fail)}>
              {t("methodologies.variants.detach")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
}
