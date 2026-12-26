import { EntityCompletionPanel } from "@/components/completion/EntityCompletionPanel";
import { useParams, Link, useNavigate, useSearchParams, useLocation, Navigate } from "react-router-dom";
import { CompanyClaimBanner } from "@/components/company/CompanyClaimBanner";
import { availableTab, resolveTab } from "@/lib/tabAliases";
import { notifyEntityFollowersAndMembers } from "@/lib/notifyEntityActivity";
import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { useContentTranslations } from "@/hooks/useContentTranslation";
import { useAutoTranslateEntity } from "@/hooks/useAutoTranslateEntity";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { translateTopicName, translateCompanySize } from "@/lib/entityLabels";
import { ShareLinkButton } from "@/components/ShareLinkButton";
import {
  ArrowLeft, Building2, MapPin, Zap, Plus, Heart, Pencil, Settings,
  Compass, Bot, Users, Briefcase, Clock, Euro, Trash2, Loader2, Handshake, ListChecks,
  LayoutList, LayoutGrid, Shield,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { EntityQuestsFilters } from "@/components/EntityQuestsFilters";
import { QuestStarButton } from "@/components/QuestStarButton";
import { ImageUpload } from "@/components/ImageUpload";
import { ServicesList } from "@/components/ServicesList";
import { CommentThread } from "@/components/CommentThread";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useFollow } from "@/hooks/useFollow";
import { useToast } from "@/hooks/use-toast";
import { CommentTargetType, FollowTargetType, OnlineLocationType, TrustNodeType } from "@/types/enums";
import { GiveTrustButton } from "@/components/GiveTrustButton";
import { isAdmin as checkIsGlobalAdmin } from "@/lib/admin";
import { IntegrationOrigin } from "@/components/entity/IntegrationOrigin";
import { EntityEditSuggestions } from "@/components/entity/EntityEditSuggestions";
import { SocialLinksDisplay } from "@/components/SocialLinks";
import { EntityJoinButton } from "@/components/EntityJoinButton";
import { useRememberInviteRef } from "@/hooks/useInviteRef";
import { EntityFollowersCount } from "@/components/FollowersDialog";
import {
  useCompanyById, useQuestsForCompany, useBookingsForCompany,
  usePublicProfile, useCompanyMembersWithProfiles, useServicesForCompany,
} from "@/hooks/useEntityQueries";
import { FeedSection } from "@/components/feed/FeedSection";
import { useGuilds } from "@/hooks/useSupabaseData";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UnitChat } from "@/components/UnitChat";
import { formatDistanceToNow } from "date-fns";
import { EntityApplicationsTab } from "@/components/EntityApplicationsTab";
import { PartnershipsTab } from "@/components/partnership/PartnershipsTab";
import { PartnersBlock } from "@/components/partnership/PartnersBlock";
import { LinkedEntitiesBlock } from "@/components/links/LinkedEntitiesBlock";
import { EntityQuestLinks } from "@/components/links/QuestLinkBlocks";
import { EntityMethodologies } from "@/components/methodology/EntityMethodologies";
import { PublicExploreCTA } from "@/components/PublicExploreCTA";
import { GuestOnboardingAssistant } from "@/components/GuestOnboardingAssistant";
import { GuestContentGate } from "@/components/GuestContentGate";
import { CompanyJobsTab } from "@/components/company/CompanyJobsTab";
import { useJobPositionsForCompany } from "@/hooks/useJobPositions";
import { TrustTab } from "@/components/trust/TrustTab";
import { TopTrustedMembers } from "@/components/trust/TopTrustedMembers";
import { PendingAffiliationRequests } from "@/components/entity/PendingAffiliationRequests";

export default function CompanyDetail() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { data: company, isLoading } = useCompanyById(id);
  // Lien d'invitation (?ref=invite.<jeton>) : gardé le temps de se connecter, consommé par join_entity.
  useRememberInviteRef("company", id);
  // Fiche fusionnée dans une autre (admin_merge_companies) : sa page mène à la fiche gardée. Lue par une fonction,
  // parce que la fiche supprimée n'est plus lisible ; lancée tout de suite pour ne pas attendre l'échec de la lecture.
  const location = useLocation();
  const { data: mergedInto } = useQuery({
    queryKey: ["company-merged-into", id],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("company_merged_into", { _id: id });
      if (error) return null;
      return (data as string | null) ?? null;
    },
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
  // Organisation devenue guilde (admin_company_to_guild) : l'ancienne adresse mène à la guilde.
  const { data: convertedTo } = useQuery({
    queryKey: ["company-converted-to-guild", id],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("company_converted_to_guild", { _id: id });
      if (error) return null;
      return (data as string | null) ?? null;
    },
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
  const { data: companyQuests } = useQuestsForCompany(id);
  const { data: companyBookings } = useBookingsForCompany(id);
  const { data: companyServices } = useServicesForCompany(id);
  const { data: companyJobs } = useJobPositionsForCompany(id);
  const { data: membersData } = useCompanyMembersWithProfiles(id);
  const { data: allGuilds } = useGuilds();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const { isFollowing, toggle: toggleFollow } = useFollow(FollowTargetType.COMPANY, id!);
  const qc = useQueryClient();

  const { data: contact } = usePublicProfile(company?.contact_user_id ?? undefined);

  const [searchParamsC, setSearchParamsC] = useSearchParams();
  const requestedCompanyTab = resolveTab("company", searchParamsC.get("tab")).tab;
  const setActiveCompanyTab = (v: string) => setSearchParamsC(prev => {
    const next = new URLSearchParams(prev);
    if (v === "overview") next.delete("tab"); else next.set("tab", v);
    return next;
  }, { replace: true });

  // Service creation state
  const [svcOpen, setSvcOpen] = useState(false);
  const [svcTitle, setSvcTitle] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcDuration, setSvcDuration] = useState("60");
  const [svcPrice, setSvcPrice] = useState("0");
  const [svcLocationType, setSvcLocationType] = useState<OnlineLocationType>(OnlineLocationType.JITSI);
  const [svcImageUrl, setSvcImageUrl] = useState<string | undefined>();
  const [svcDraft, setSvcDraft] = useState(false);

  // Edit company state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSector, setEditSector] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editLogoUrl, setEditLogoUrl] = useState<string | undefined>();
  const [editBannerUrl, setEditBannerUrl] = useState<string | undefined>();
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authPromptAction, setAuthPromptAction] = useState("");

  // ─── Auto-translation ───
  const { t, i18n } = useTranslation();
  const companyTrFields = useMemo(() => [
    { fieldName: "name", originalText: company?.name ?? null },
    { fieldName: "description", originalText: company?.description ?? null },
  ], [company?.name, company?.description]);
  const { translations: companyTr } = useContentTranslations("COMPANY", id, companyTrFields);
  useAutoTranslateEntity("COMPANY", id, companyTrFields, companyTr);
  const trName = (companyTr.name?.isTranslated ? companyTr.name.text : null) ?? company?.name;
  const trDesc = (companyTr.description?.isTranslated ? companyTr.description.text : null) ?? company?.description;
  useDocumentTitle(company && !company.is_deleted ? trName : null);

  if (convertedTo) return <Navigate to={`/guilds/${convertedTo}${location.hash}`} replace />;
  if (mergedInto && mergedInto !== id) return <Navigate to={`/companies/${mergedInto}${location.search}${location.hash}`} replace />;
  if (isLoading) return <PageShell><p>{t("uiCompanyDetail.loading")}</p></PageShell>;
  if (!company) return <PageShell><p>{t("uiCompanyDetail.traditionalOrganizationNotFound")}</p></PageShell>;
  if (company.is_deleted && !checkIsGlobalAdmin(currentUser.email)) return <PageShell><p>{t("uiCompanyDetail.thisTraditionalOrganizationHasBeenRemoved")}</p></PageShell>;

  const members = membersData || [];
  const quests = companyQuests || [];
  const services = companyServices || [];
  const bookings = companyBookings || [];
  const territories = ((company as any).company_territories || []).map((ct: any) => ct.territories).filter(Boolean);
  const topics = ((company as any).company_topics || []).map((ct: any) => ct.topics).filter(Boolean);

  // Role-based permissions
  const isLoggedIn = !!currentUser.id;
  const currentMembership = isLoggedIn ? ((company as any).company_members || []).find((cm: any) => cm.user_id === currentUser.id) : undefined;
  const memberRole = currentMembership?.role;
  const isAdmin = isLoggedIn && (memberRole === "admin" || memberRole === "owner" || memberRole === "ADMIN" || checkIsGlobalAdmin(currentUser.email));
  const isMember = !!currentMembership;
  const activeCompanyTab = availableTab("company", requestedCompanyTab, (tab) => tab !== "ai-chat" || isMember);

  const createService = async () => {
    if (!svcTitle.trim()) return;
    const { error } = await supabase.from("services").insert({
      title: svcTitle.trim(), description: svcDesc.trim() || null,
      owner_type: "COMPANY", owner_id: company.id,
      duration_minutes: Number(svcDuration) || 60,
      price_amount: Number(svcPrice) || 0, price_currency: "EUR",
      online_location_type: svcLocationType, is_active: true,
      image_url: svcImageUrl || null, is_draft: svcDraft,
    } as any);
    if (error) { toast({ title: t("uiCompanyDetail.failedToCreateService"), variant: "destructive" }); return; }
    notifyEntityFollowersAndMembers({
      entityType: "COMPANY", entityId: company.id, entityName: company.name,
      actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_NEW_SERVICE",
      title: `New service: ${svcTitle.trim()}`, body: `A new service was added in ${company.name}`,
      deepLinkUrl: `/companies/${company.id}`,
    });
    qc.invalidateQueries({ queryKey: ["services-for-company", id] });
    setSvcOpen(false); setSvcTitle(""); setSvcDesc(""); setSvcDuration("60"); setSvcPrice("0");
    setSvcLocationType(OnlineLocationType.JITSI); setSvcImageUrl(undefined); setSvcDraft(false);
    toast({ title: t("uiCompanyDetail.organizationServiceCreated") });
  };

  const openEdit = () => {
    setEditName(company.name); setEditDesc(company.description || "");
    setEditSector(company.sector || ""); setEditWebsite(company.website_url || "");
    setEditLogoUrl(company.logo_url ?? undefined); setEditBannerUrl(company.banner_url ?? undefined);
    setEditOpen(true);
  };

  const saveEdit = async () => {
    await supabase.from("companies").update({
      name: editName.trim() || company.name, description: editDesc.trim() || null,
      sector: editSector.trim() || null, website_url: editWebsite.trim() || null,
      logo_url: editLogoUrl || null, banner_url: editBannerUrl || null,
    }).eq("id", company.id);
    qc.invalidateQueries({ queryKey: ["company", id] });
    setEditOpen(false); toast({ title: t("uiCompanyDetail.organizationUpdated") });
  };

  return (
    <PageShell>
      <CompanyClaimBanner company={company as any} />
      <IntegrationOrigin entityType="COMPANY" entityId={company.id} />
      <EntityEditSuggestions entityType="COMPANY" entityId={company.id} current={company as Record<string, unknown>} canDecide={isAdmin} entityQueryKey={["company", id]} />
      <GuestOnboardingAssistant open={authPromptOpen} onOpenChange={setAuthPromptOpen} actionLabel={authPromptAction} />
      <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="mb-4">
        <ArrowLeft className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.back")}
      </Button>

      {company.banner_url && (
        <div className="w-full h-40 md:h-56 rounded-xl overflow-hidden mb-6">
          <img src={company.banner_url} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <div className="flex items-center gap-4 mb-3">
          {company.logo_url && <img src={company.logo_url} alt="" className="h-14 w-14 rounded-xl" />}
          <div className="flex-1">
            <h1 className="font-display text-3xl font-bold">{trName}</h1>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {company.sector && <span>{company.sector}</span>}
              {company.size && <><span>·</span><Badge variant="outline">{translateCompanySize(company.size, t)}</Badge></>}
              <span>·</span>
              <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {t("uiCompanyDetail.memberCount", { count: members.length })}</span>
            </div>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
              <Button size="sm" variant={isFollowing ? "outline" : "default"} onClick={() => {
                if (!isLoggedIn) { setAuthPromptAction("follow this organization"); setAuthPromptOpen(true); return; }
                toggleFollow();
              }}><Heart className={`h-4 w-4 mr-1 ${isFollowing ? "fill-current" : ""}`} />{isFollowing ? t("uiCompanyDetail.unfollow") : t("uiCompanyDetail.follow")}</Button>
              {!isMember && (
                isLoggedIn ? (
                  <EntityJoinButton entityType="company" entityId={company.id} joinPolicy="APPROVAL_REQUIRED" applicationQuestions={[]} currentUserId={currentUser.id} onJoined={() => { qc.invalidateQueries({ queryKey: ["company", id] }); qc.invalidateQueries({ queryKey: ["company-members-profiles", id] }); }} />
                ) : (
                  <Button size="sm" onClick={() => { setAuthPromptAction("join this organization"); setAuthPromptOpen(true); }}>
                    <Users className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.join")}
                  </Button>
                )
              )}
              <ShareLinkButton entityType="company" entityId={company.id} entityName={company.name} />
              {isLoggedIn && <GiveTrustButton targetNodeType={TrustNodeType.PARTNER_ENTITY} targetNodeId={company.id} targetName={company.name} />}
              {isAdmin && (
                <>
                  <Button size="sm" variant="outline" onClick={openEdit}><Pencil className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.edit")}</Button>
                  <Button size="sm" variant="outline" asChild><Link to={`/companies/${company.id}/settings`}><Settings className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.settings")}</Link></Button>
                </>
              )}
            </div>
        </div>

        {trDesc && <GuestContentGate blur previewText={trDesc} previewSentences={3}><p className="text-muted-foreground max-w-4xl mb-3">{trDesc}</p></GuestContentGate>}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {territories.map((t: any) => <Badge key={t.id} variant="outline" className="text-xs"><MapPin className="h-3 w-3 mr-0.5" />{t.name}</Badge>)}
          {topics.map((topic: any) => <Badge key={topic.id} variant="secondary" className="text-xs"><Compass className="h-3 w-3 mr-0.5" />{translateTopicName(topic.name, t)}</Badge>)}
        </div>
        <SocialLinksDisplay data={{ websiteUrl: company.website_url, twitterUrl: company.twitter_url, linkedinUrl: company.linkedin_url, instagramUrl: company.instagram_url }} />

        {/* Edit dialog */}
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{t("uiCompanyDetail.editTraditionalOrganization")}</DialogTitle></DialogHeader>
            <div className="space-y-4 mt-2">
              <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.name")}</label><Input value={editName} onChange={e => setEditName(e.target.value)} maxLength={80} /></div>
              <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.description")}</label><Textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} maxLength={500} className="resize-none" /></div>
              <ImageUpload label={t("uiCompanyDetail.logo")} currentImageUrl={editLogoUrl} onChange={setEditLogoUrl} aspectRatio="1/1" description={t("uiCompanyDetail.squareLogo")} />
              <ImageUpload label={t("uiCompanyDetail.banner")} currentImageUrl={editBannerUrl} onChange={setEditBannerUrl} aspectRatio="16/9" />
              <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.sector")}</label><Input value={editSector} onChange={e => setEditSector(e.target.value)} maxLength={50} /></div>
              <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.websiteUrl")}</label><Input value={editWebsite} onChange={e => setEditWebsite(e.target.value)} placeholder="https://…" /></div>
              <Button onClick={saveEdit} className="w-full">{t("uiCompanyDetail.saveChanges")}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </motion.div>

      <Tabs value={activeCompanyTab} onValueChange={(v) => { if (!isLoggedIn && v !== "overview" && v !== "quests") { setAuthPromptAction("explore this organization"); setAuthPromptOpen(true); return; } setActiveCompanyTab(v); }}>
        <TabsList>
          <TabsTrigger value="overview"><Building2 className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.overview")}</TabsTrigger>
          <TabsTrigger value="members"><Users className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.members")}{members.length})</TabsTrigger>
          <TabsTrigger value="quests"><Compass className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.quests")}{quests.length})</TabsTrigger>
          <TabsTrigger value="services"><Briefcase className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.services")}{services.length})</TabsTrigger>
          <TabsTrigger value="jobs"><Briefcase className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.jobs")}{(companyJobs ?? []).length})</TabsTrigger>
          <TabsTrigger value="partnerships"><Handshake className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.partners")}</TabsTrigger>
          <TabsTrigger value="trust"><Shield className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.trust")}</TabsTrigger>
          <TabsTrigger value="wall">{t("uiCompanyDetail.wall")}</TabsTrigger>
          {isMember && <TabsTrigger value="ai-chat"><Bot className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.chatAi")}</TabsTrigger>}
        </TabsList>

        {/* Overview */}
        <TabsContent value="overview" className="mt-6 space-y-6">
          {/* Ce qui manque encore, avec une proposition (PA, 2026-12-14). */}
          <EntityCompletionPanel type="COMPANY" id={company.id} name={company.name} description={company.description}
            imageUrl={company.logo_url} websiteUrl={company.website_url} canEdit={isAdmin} />
          {company.description && (
            <div>
              <h3 className="font-display font-semibold mb-2">{t("uiCompanyDetail.about")}</h3>
              <div className="rounded-xl border border-border bg-card/50 p-4">
                <GuestContentGate blur previewText={trDesc || ""} previewSentences={3}>
                  <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line">{trDesc}</p>
                </GuestContentGate>
              </div>
            </div>
          )}

          {/* Unit details */}
          <div>
            <h3 className="font-display font-semibold mb-2">{t("uiCompanyDetail.details")}</h3>
            <div className="rounded-xl border border-border bg-card/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("uiCompanyDetail.membershipPolicy")}</span>
                <Badge variant="secondary" className="capitalize text-xs">{t("uiCompanyDetail.approvalRequired")}</Badge>
              </div>
              {company.sector && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{t("companySize.sectorLabel")}</span>
                  <span className="text-sm">{company.sector}</span>
                </div>
              )}
              {company.size && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{t("companySize.sizeLabel")}</span>
                  <Badge variant="outline" className="text-xs">{translateCompanySize(company.size, t)}</Badge>
                </div>
              )}
              {contact && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{t("uiCompanyDetail.contact")}</span>
                  <Link to={`/users/${contact.user_id}`} className="flex items-center gap-1.5 text-sm font-medium hover:text-primary transition-colors">
                    <Avatar className="h-5 w-5"><AvatarImage src={contact.avatar_url ?? undefined} /><AvatarFallback className="text-[11px]">{contact.name?.[0]}</AvatarFallback></Avatar>
                    {contact.name}
                  </Link>
                </div>
              )}
              {(() => {
                const admins = members.filter((m: any) => ["admin", "owner", "ADMIN"].includes(m.role));
                if (admins.length === 0) return null;
                return (
                  <div>
                    <span className="text-sm text-muted-foreground block mb-1.5">{t("uiCompanyDetail.admins")}</span>
                    <div className="flex flex-wrap gap-2">
                      {admins.map((m: any) => (
                        <Link key={m.id} to={`/users/${m.user_id}`} className="flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium hover:border-primary/30 transition-colors">
                          <Avatar className="h-4 w-4"><AvatarImage src={m.user?.avatar_url} /><AvatarFallback className="text-[11px]">{m.user?.name?.[0]}</AvatarFallback></Avatar>
                          {m.user?.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("uiCompanyDetail.created")}</span>
                <span className="text-sm">{formatDistanceToNow(new Date(company.created_at), { addSuffix: true })}</span>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <EntityFollowersCount entityId={company.id} entityType="COMPANY" />
            <div className="rounded-lg border border-border bg-card p-4 text-center"><p className="text-2xl font-bold text-primary">{members.length}</p><p className="text-sm text-muted-foreground">{t("uiCompanyDetail.members2")}</p></div>
            <div className="rounded-lg border border-border bg-card p-4 text-center"><p className="text-2xl font-bold text-primary">{quests.length}</p><p className="text-sm text-muted-foreground">{t("uiCompanyDetail.quests2")}</p></div>
            <div className="rounded-lg border border-border bg-card p-4 text-center"><p className="text-2xl font-bold text-primary">{services.length}</p><p className="text-sm text-muted-foreground">{t("uiCompanyDetail.services2")}</p></div>
          </div>
          <PartnersBlock entityType="COMPANY" entityId={company.id} />
          <LinkedEntitiesBlock entityType="COMPANY" entityId={company.id} />
          <EntityQuestLinks entityType="COMPANY" entityId={company.id} />
          <EntityMethodologies entityType="COMPANY" entityId={company.id} entityName={company.name} canCreate={isAdmin} />
        </TabsContent>

        {/* Partnerships */}
        <TabsContent value="partnerships" className="mt-6">
          <PartnershipsTab entityType="COMPANY" entityId={company.id} isAdmin={isAdmin} />
        </TabsContent>

        {/* Trust */}
        <TabsContent value="trust" className="mt-6">
          <TrustTab nodeType={TrustNodeType.PARTNER_ENTITY} nodeId={company.id} />
        </TabsContent>

        {/* Members */}
        <TabsContent value="members" className="mt-6 space-y-4">
          <TopTrustedMembers
            memberIds={(membersData || []).map((m: any) => m.user_id)}
            relevantTags={(company.company_topics || []).map((ct: any) => ct.topics?.name).filter(Boolean)}
          />
          {isAdmin && (
            <EntityApplicationsTab entityType="company" entityId={company.id} currentUserId={currentUser.id} />
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {members.map((m: any) => (
              <Link key={m.id} to={`/users/${m.user_id}`} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-primary/30 transition-all">
                <Avatar className="h-10 w-10"><AvatarImage src={m.user?.avatar_url} /><AvatarFallback>{m.user?.name?.[0]}</AvatarFallback></Avatar>
                <div className="flex-1"><p className="text-sm font-medium">{m.user?.name}</p><p className="text-xs text-muted-foreground capitalize">{m.role}</p></div>
                <span className="text-xs text-muted-foreground">{t("uiCompanyDetail.joined")} {formatDistanceToNow(new Date(m.joined_at), { addSuffix: true })}</span>
              </Link>
            ))}
          </div>
          {members.length === 0 && <p className="text-muted-foreground">{t("uiCompanyDetail.noMembersYet")}</p>}
        </TabsContent>

        {/* Quests */}
        <TabsContent value="quests" className="mt-6 space-y-3">
          <PendingAffiliationRequests entityType="COMPANY" entityId={company.id} isAdmin={isAdmin} />
          {isAdmin && (
            <Button size="sm" className="mb-3" asChild>
              <Link to={`/companies/${company.id}/quests/new`}><Plus className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.createQuestForThisOrganization")}</Link>
            </Button>
          )}
          {!isLoggedIn && quests.some((q: any) => q.pinned_at) && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">
              {t("uiCompanyDetail.showingFeaturedQuestsOnly")} <button className="underline font-medium" onClick={() => { setAuthPromptAction("explore all quests"); setAuthPromptOpen(true); }}>{t("uiCompanyDetail.signUp")}</button> {t("uiCompanyDetail.toSeeThemAll")}
            </div>
          )}
          <EntityQuestsFilters quests={isLoggedIn ? quests : quests.filter((q: any) => q.pinned_at)}>
            {(filtered, viewMode) => (
              <>
                {filtered.length === 0 && (
                  isLoggedIn
                    ? <p className="text-muted-foreground">{t("uiCompanyDetail.noQuestsMatchFilters")}</p>
                    : <p className="text-sm text-muted-foreground text-center py-6">{t("uiCompanyDetail.noFeaturedQuestsYet")} <button className="underline" onClick={() => { setAuthPromptAction("explore all quests"); setAuthPromptOpen(true); }}>{t("uiCompanyDetail.signUp")}</button> {t("uiCompanyDetail.toSeeAllQuests")}</p>
                )}
                <div className={viewMode === "grid" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "space-y-3"}>
                  {filtered.map((quest: any) => (
                    <div key={quest.id} className="relative">
                      <Link to={`/quests/${quest.id}`} className="block rounded-lg border border-border bg-card hover:border-primary/30 transition-all overflow-hidden">
                        <div className="p-4">
                          <div className="flex items-center justify-between gap-2 mb-1"><h4 className="font-display font-semibold truncate">{quest.title}</h4><span className="flex items-center gap-1 text-sm font-semibold text-primary shrink-0"><Zap className="h-3.5 w-3.5" /> {quest.reward_xp}</span></div>
                          {viewMode === "list" && <p className="text-sm text-muted-foreground line-clamp-2">{quest.description}</p>}
                          <div className="flex gap-1.5 mt-2"><Badge variant="outline" className="text-[11px] capitalize">{quest.status?.toLowerCase().replace(/_/g, " ")}</Badge>{(quest as any)._subtasks && (quest as any)._subtasks.total > 0 && <Badge variant="secondary" className="text-[11px] gap-0.5"><ListChecks className="h-3 w-3" />{(quest as any)._subtasks.done}/{(quest as any)._subtasks.total}</Badge>}</div>
                        </div>
                      </Link>
                      {isAdmin && (
                        <div className="absolute top-2 right-2 bg-background/80 backdrop-blur rounded-md">
                          <QuestStarButton
                            questId={quest.id}
                            pinned={!!quest.pinned_at}
                            scope="entity"
                            invalidateKeys={[["quests-for-company", company.id]]}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </EntityQuestsFilters>
        </TabsContent>

        {/* Services */}
        <TabsContent value="services" className="mt-6 space-y-3">
          {isAdmin && (
            <Dialog open={svcOpen} onOpenChange={setSvcOpen}>
              <DialogTrigger asChild><Button size="sm" className="mb-3"><Plus className="h-4 w-4 mr-1" /> {t("uiCompanyDetail.createOrganizationService")}</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{t("uiCompanyDetail.createOrganizationService2")}</DialogTitle></DialogHeader>
                <div className="space-y-4 mt-2">
                  <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.title")}</label><Input value={svcTitle} onChange={e => setSvcTitle(e.target.value)} placeholder={t("uiCompanyDetail.eGConsultingSession")} maxLength={120} /></div>
                  <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.description")}</label><Textarea value={svcDesc} onChange={e => setSvcDesc(e.target.value)} maxLength={500} className="resize-none" /></div>
                  <ImageUpload label={t("uiCompanyDetail.imageOptional")} currentImageUrl={svcImageUrl} onChange={setSvcImageUrl} aspectRatio="16/9" />
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.durationMin")}</label><Input type="number" value={svcDuration} onChange={e => setSvcDuration(e.target.value)} min={15} max={480} /></div>
                    <div><label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.price")}</label><Input type="number" value={svcPrice} onChange={e => setSvcPrice(e.target.value)} min={0} step={5} /></div>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiCompanyDetail.locationType")}</label>
                    <Select value={svcLocationType} onValueChange={v => setSvcLocationType(v as OnlineLocationType)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={OnlineLocationType.JITSI}>Jitsi</SelectItem>
                        <SelectItem value={OnlineLocationType.ZOOM}>{t("uiCompanyDetail.zoom")}</SelectItem>
                        <SelectItem value={OnlineLocationType.OTHER}>{t("uiCompanyDetail.other")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between"><label className="text-sm font-medium">{t("uiCompanyDetail.saveAsDraft")}</label><Switch checked={svcDraft} onCheckedChange={setSvcDraft} /></div>
                  <Button onClick={createService} disabled={!svcTitle.trim()} className="w-full">{t("uiCompanyDetail.create")}</Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          <ServicesList services={services} isAdmin={isAdmin} onToggleActive={async (svc: any) => {
            const { error } = await supabase.from("services").update({ is_active: !svc.is_active }).eq("id", svc.id);
            if (!error) { qc.invalidateQueries({ queryKey: ["services-for-company", id] }); toast({ title: svc.is_active ? t("uiCompanyDetail.servicePaused") : t("uiCompanyDetail.serviceResumed") }); }
          }} onDelete={async (svc: any) => {
            const { error } = await supabase.from("services").update({ is_deleted: true, deleted_at: new Date().toISOString() }).eq("id", svc.id);
            if (!error) { qc.invalidateQueries({ queryKey: ["services-for-company", id] }); toast({ title: t("uiCompanyDetail.serviceDeleted") }); }
          }} />
        </TabsContent>

        {/* Jobs */}
        <TabsContent value="jobs" className="mt-6">
          <CompanyJobsTab companyId={company.id} isAdmin={isAdmin} />
        </TabsContent>

        {/* Wall */}
        <TabsContent value="wall" className="mt-6 space-y-6">
          <FeedSection contextType="COMPANY" contextId={company.id} canPost={isMember} showDisplayToggle initialTerritoryIds={territories.map((t: any) => t.id)} initialTopicIds={topics.map((t: any) => t.id)} />
        </TabsContent>

        {/* Chat & AI */}
        {isMember && (
          <TabsContent value="ai-chat" className="mt-6">
            <UnitChat entityType="COMPANY" entityId={company.id} entityName={company.name} />
          </TabsContent>
        )}
      </Tabs>
    </PageShell>
  );
}
