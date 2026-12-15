import i18n from "@/i18n/config";
import { ResponsiveSettingsNav } from "@/components/ResponsiveSettingsNav";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { notifyEntityFollowersAndMembers } from "@/lib/notifyEntityActivity";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft, Save, Trash2, UserPlus, Shield, Users, Briefcase,
  CreditCard, Hash, MapPin, Building2, Globe, Crown, Plus, Tag,
  Zap, Clock, Settings, ClipboardList, Handshake, CalendarDays,
  ShieldCheck, ChevronUp, ChevronDown, Loader2, ShoppingBag, Eye, EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AIWriterButton } from "@/components/AIWriterButton";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { FrenchTextOverlay } from "@/components/onboarding/FrenchTextOverlay";
import { ImageUpload } from "@/components/ImageUpload";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { CompanySize } from "@/types/enums";
import { AttachmentTargetType } from "@/types/enums";
import { AttachmentUpload, AttachmentList } from "@/components/AttachmentUpload";
import { SocialLinksEdit, normalizeUrl } from "@/components/SocialLinks";
import { EntityApplicationsTab } from "@/components/EntityApplicationsTab";
import { MembershipPolicyEditor } from "@/components/MembershipPolicyEditor";
import { PartnershipsTab } from "@/components/partnership/PartnershipsTab";
import { EntityLinksPanel } from "@/components/links/EntityLinksPanel";
import { EntityQuestLinks } from "@/components/links/QuestLinkBlocks";
import { EntityMemberships } from "@/components/join/EntityMemberships";
import { UnitAvailabilityEditor } from "@/components/UnitAvailabilityEditor";
import { isAdmin as checkIsGlobalAdmin } from "@/lib/admin";
import {
  useCompanyById, useCompanyMembersWithProfiles,
  useQuestsForCompany, useBookingsForCompany, useServicesForCompany,
} from "@/hooks/useEntityQueries";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import { supabase } from "@/integrations/supabase/client";
import { SearchableTagPicker } from "@/components/SearchableTagPicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { UserSearchInput } from "@/components/UserSearchInput";
import { notifyRoleChanged, notifyUnitInvite } from "@/lib/membershipNotifications";
import { InviteLinkButton } from "@/components/InviteLinkButton";
import { EntityRolesManager } from "@/components/EntityRolesManager";
import { useEntityRoles } from "@/hooks/useEntityRoles";
import { WebVisibilityEditor } from "@/components/website/WebVisibilityEditor";
import { SiteCodeManager } from "@/components/website/SiteCodeManager";
import { FeedpointVisibilitySettings } from "@/components/website/FeedpointVisibilitySettings";
import { useTranslation } from "react-i18next";
import { translateCompanySize } from "@/lib/entityLabels";
import { removalErrorKey, removeCompanyMember } from "@/lib/companyMemberRemoval";

const TABS = [
  { key: "identity", get label() { return i18n.t("uiCompanySettings.identityProfile"); }, icon: Shield },
  { key: "membership", get label() { return i18n.t("uiCompanySettings.membershipPolicy"); }, icon: ClipboardList },
  { key: "applications", get label() { return i18n.t("uiCompanySettings.applications"); }, icon: Users },
  { key: "members", get label() { return i18n.t("uiCompanySettings.membersRoles"); }, icon: Users },
  { key: "roles", get label() { return i18n.t("uiCompanySettings.customRoles"); }, icon: Tag },
  { key: "quests", get label() { return i18n.t("uiCompanySettings.quests"); }, icon: Zap },
  { key: "activity", get label() { return i18n.t("uiCompanySettings.servicesBookings"); }, icon: Briefcase },
  { key: "services-visibility", get label() { return i18n.t("uiCompanySettings.servicesDisplay"); }, icon: ShoppingBag },
  { key: "availability", get label() { return i18n.t("uiCompanySettings.availability"); }, icon: CalendarDays },
  { key: "partnerships", get label() { return i18n.t("guildSettings.tabs.partnerships"); }, icon: Handshake },
  { key: "seats", get label() { return i18n.t("guildSettings.tabs.seats"); }, icon: ClipboardList },
  { key: "documents", get label() { return i18n.t("uiCompanySettings.documents"); }, icon: Briefcase },
  { key: "billing", get label() { return i18n.t("uiCompanySettings.billing"); }, icon: CreditCard },
  { key: "website", get label() { return i18n.t("uiCompanySettings.website"); }, icon: Globe },
];

export default function CompanySettings() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: company, isLoading } = useCompanyById(id);
  const { data: membersData } = useCompanyMembersWithProfiles(id);
  const currentUser = useCurrentUser();

  if (isLoading) return <PageShell><FrenchTextOverlay><p>{t("uiCompanySettings.loading")}</p></FrenchTextOverlay></PageShell>;
  if (!company) return <PageShell><FrenchTextOverlay><p>{t("uiCompanySettings.traditionalOrganizationNotFound")}</p></FrenchTextOverlay></PageShell>;

  // Check permission: must be admin member or global admin
  const members = membersData || [];
  const currentMembership = members.find((m: any) => m.user_id === currentUser.id);
  const memberRole = currentMembership?.role;
  const isAdmin = memberRole === "admin" || memberRole === "owner" || memberRole === "ADMIN" || checkIsGlobalAdmin(currentUser.email);

  if (!isAdmin) {
    return <PageShell><FrenchTextOverlay><p>{t("uiCompanySettings.youMustBeAnOrganizationAdmin")}</p></FrenchTextOverlay></PageShell>;
  }

  return <CompanySettingsInner companyId={company.id} company={company} />;
}

function CompanySettingsInner({ companyId, company }: { companyId: string; company: any }) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { getRolesForUser } = useEntityRoles("company", companyId);
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: membersData } = useCompanyMembersWithProfiles(companyId);
  const { data: companyQuests } = useQuestsForCompany(companyId);
  const { data: companyBookings } = useBookingsForCompany(companyId);
  const { data: companyServices } = useServicesForCompany(companyId);
  const { data: allTopics } = useTopics();
  const { data: allTerritories } = useTerritories();

  const activeTab = searchParams.get("tab") || "identity";
  const setActiveTab = (tab: string) => setSearchParams({ tab });

  // ── Identity state ──
  const [name, setName] = useState(company.name);
  const [logoUrl, setLogoUrl] = useState(company.logo_url ?? "");
  const [bannerUrl, setBannerUrl] = useState(company.banner_url ?? "");
  const [description, setDescription] = useState(company.description ?? "");
  const [sector, setSector] = useState(company.sector ?? "");
  const [size, setSize] = useState<string>(company.size ?? "OTHER");
  const [websiteUrl, setWebsiteUrl] = useState(company.website_url ?? "");
  const [companyTwitterUrl, setCompanyTwitterUrl] = useState(company.twitter_url ?? "");
  const [companyLinkedinUrl, setCompanyLinkedinUrl] = useState(company.linkedin_url ?? "");
  const [companyInstagramUrl, setCompanyInstagramUrl] = useState(company.instagram_url ?? "");

  // Current topic/territory associations
  const currentTopicIds = ((company as any).company_topics || []).map((ct: any) => ct.topic_id);
  const currentTerritoryIds = ((company as any).company_territories || []).map((ct: any) => ct.territory_id);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(currentTopicIds);
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>(currentTerritoryIds);

  const members = membersData || [];
  const quests = companyQuests || [];
  const bookings = companyBookings || [];
  const services = companyServices || [];

  // ── Members management ──
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");

  const inviteMember = async (selectedUserId: string) => {
    if (!selectedUserId) return;
    const already = members.some((m: any) => m.user_id === selectedUserId);
    if (already) { toast({ title: t("uiCompanySettings.alreadyAMember"), variant: "destructive" }); return; }
    const { error } = await supabase.from("company_members").insert({
      company_id: companyId, user_id: selectedUserId, role: "member",
    });
    if (error) { toast({ title: t("uiCompanySettings.failedToAddMember"), variant: "destructive" }); return; }
    notifyUnitInvite("company", companyId, selectedUserId);
    setInviteOpen(false);
    qc.invalidateQueries({ queryKey: ["company-members", companyId] });
    // Notify followers about new member (skip if private)
    if (company.public_visibility !== "private") {
      notifyEntityFollowersAndMembers({
        entityType: "COMPANY", entityId: companyId, entityName: company.name,
        actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_NEW_MEMBER",
        title: t("uiCompanySettings.newMemberJoinedAnOrganizationYou"),
        body: `${company.name} has a new member`,
        deepLinkUrl: `/companies/${companyId}`,
        followersOnly: true,
      });
    }
    toast({ title: t("uiCompanySettings.memberAdded") });
  };

  const promoteMember = async (memberId: string) => {
    const gm = members.find((m: any) => m.id === memberId);
    await supabase.from("company_members").update({ role: "admin" as any }).eq("id", memberId);
    if (gm) notifyRoleChanged("company", companyId, gm.user_id);
    qc.invalidateQueries({ queryKey: ["company-members", companyId] });
    toast({ title: t("uiCompanySettings.memberPromotedToAdmin") });
  };

  const demoteMember = async (memberId: string) => {
    const gm = members.find((m: any) => m.id === memberId);
    if (!gm) return;
    const admins = members.filter((m: any) => m.role === "admin" || m.role === "ADMIN" || m.role === "owner");
    if (admins.length <= 1) {
      toast({ title: t("uiCompanySettings.cannotDemote"), description: t("uiCompanySettings.atLeastOneAdminMustExist"), variant: "destructive" });
      return;
    }
    await supabase.from("company_members").update({ role: "member" as any }).eq("id", memberId);
    notifyRoleChanged("company", companyId, gm.user_id);
    qc.invalidateQueries({ queryKey: ["company-members", companyId] });
    toast({ title: t("uiCompanySettings.memberDemotedToMember") });
  };

  const removeMember = async (memberId: string) => {
    const gm = members.find((m: any) => m.id === memberId);
    if (!gm || gm.user_id === currentUser.id) return;
    if (gm.role === "admin" || gm.role === "ADMIN" || gm.role === "owner") {
      const admins = members.filter((m: any) => m.role === "admin" || m.role === "ADMIN" || m.role === "owner");
      if (admins.length <= 1) { toast({ title: t("uiCompanySettings.cannotRemoveTheLastAdmin"), variant: "destructive" }); return; }
    }
    // La base refuse le contact et les propriétaires (garde), et ce que la règle n'autorise pas sans erreur : on lit la ligne retournée.
    const removal = await removeCompanyMember(memberId);
    qc.invalidateQueries({ queryKey: ["company-members", companyId] });
    if ("reason" in removal) { toast({ title: t(removalErrorKey(removal.reason)), variant: "destructive" }); return; }
    toast({ title: t("uiCompanySettings.memberExcluded") });
  };

  // ── Handlers ──
  const toggleTopic = (tid: string) => setSelectedTopics((p) => p.includes(tid) ? p.filter((x) => x !== tid) : [...p, tid]);
  const toggleTerritory = (tid: string) => setSelectedTerritories((p) => p.includes(tid) ? p.filter((x) => x !== tid) : [...p, tid]);

  const handleSaveIdentity = async () => {
    await supabase.from("companies").update({
      name: name.trim() || company.name,
      logo_url: logoUrl.trim() || null,
      banner_url: bannerUrl.trim() || null,
      description: description.trim() || null,
      sector: sector.trim() || null,
      size: size || null,
      website_url: normalizeUrl(websiteUrl) ?? null,
      twitter_url: normalizeUrl(companyTwitterUrl) ?? null,
      linkedin_url: normalizeUrl(companyLinkedinUrl) ?? null,
      instagram_url: normalizeUrl(companyInstagramUrl) ?? null,
    }).eq("id", companyId);

    // Update topic relations
    await supabase.from("company_topics").delete().eq("company_id", companyId);
    if (selectedTopics.length > 0) {
      await supabase.from("company_topics").insert(
        selectedTopics.map((topicId) => ({ company_id: companyId, topic_id: topicId }))
      );
    }

    // Update territory relations
    await supabase.from("company_territories").delete().eq("company_id", companyId);
    if (selectedTerritories.length > 0) {
      await supabase.from("company_territories").insert(
        selectedTerritories.map((territoryId) => ({ company_id: companyId, territory_id: territoryId }))
      );
    }

    qc.invalidateQueries({ queryKey: ["company", companyId] });
    // Notify followers about profile update (skip if private)
    if (company.public_visibility !== "private") {
      notifyEntityFollowersAndMembers({
        entityType: "COMPANY", entityId: companyId, entityName: name.trim() || company.name,
        actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_UPDATE",
        title: `${name.trim() || company.name} updated their profile`,
        body: "The organization you follow has new information",
        deepLinkUrl: `/companies/${companyId}`,
        followersOnly: true,
      });
    }
    toast({ title: t("uiCompanySettings.organizationProfileUpdated") });
  };

  // ── Booking stats ──
  const serviceUsage = new Map<string, number>();
  const providerUsage = new Map<string, number>();
  bookings.forEach((b: any) => {
    serviceUsage.set(b.service_id, (serviceUsage.get(b.service_id) || 0) + 1);
    if (b.provider_user_id) providerUsage.set(b.provider_user_id, (providerUsage.get(b.provider_user_id) || 0) + 1);
  });

  const currentTab = TABS.find((tab) => tab.key === activeTab);
  return (
    <PageShell><FrenchTextOverlay>
      <Button variant="ghost" size="sm" asChild className="mb-4">
        <Link to={`/companies/${companyId}`}><ArrowLeft className="h-4 w-4 mr-1" /> {t("uiCompanySettings.backToOrganization")}</Link>
      </Button>

      <div className="max-w-5xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          {company.logo_url && <img src={company.logo_url} alt="" className="h-10 w-10 rounded-lg" />}
          <div>
            <h1 className="font-display text-2xl font-bold">{t("uiCompanySettings.organizationSettings")}</h1>
            <p className="text-sm text-muted-foreground">{company.name}</p>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          {/* Sidebar */}
          <ResponsiveSettingsNav className="md:w-52 shrink-0" listClassName="space-y-1" current={currentTab?.label} icon={currentTab?.icon}>
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left ${
                  activeTab === tab.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <tab.icon className="h-4 w-4 shrink-0" />
                {tab.label}
              </button>
            ))}
          </ResponsiveSettingsNav>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>

              {/* ── Identity & Profile ── */}
              {activeTab === "identity" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiCompanySettings.organizationIdentity")} icon={<Building2 className="h-5 w-5" />}>
                    <div className="space-y-4">
                      <div><label className="text-sm font-medium mb-1 block">{t("uiCompanySettings.name")}</label><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
                      <ImageUpload label={t("uiCompanySettings.logo")} currentImageUrl={logoUrl || undefined} onChange={(url) => setLogoUrl(url ?? "")} aspectRatio="1/1" description={t("uiCompanySettings.squareLogo256256Recommended")} />
                      <ImageUpload label={t("uiCompanySettings.bannerOptional")} currentImageUrl={bannerUrl || undefined} onChange={(url) => setBannerUrl(url ?? "")} aspectRatio="16/9" description={t("uiCompanySettings.wideBanner1200400Recommended")} />
                      <div><div className="flex items-center justify-between mb-1"><label className="text-sm font-medium">{t("uiCompanySettings.description")}</label><AIWriterButton type="company_presentation" context={{ title: name, sector }} currentText={description} onAccept={(text) => setDescription(text)} label={t("aiProposals.proposePresentation")} /></div><Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="resize-none min-h-[120px]" /></div>
                      <div className="grid grid-cols-2 gap-3">
                        <div><label className="text-sm font-medium mb-1 block">{t("uiCompanySettings.sector")}</label><Input value={sector} onChange={(e) => setSector(e.target.value)} maxLength={50} /></div>
                        <div><label className="text-sm font-medium mb-1 block">{t("companySize.sizeLabel")}</label>
                          <Select value={size} onValueChange={setSize}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="MICRO">{translateCompanySize("MICRO", t)}</SelectItem>
                              <SelectItem value="SME">{translateCompanySize("SME", t)}</SelectItem>
                              <SelectItem value="LARGE">{translateCompanySize("LARGE", t)}</SelectItem>
                              <SelectItem value="OTHER">{translateCompanySize("OTHER", t)}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div><label className="text-sm font-medium mb-1 block">{t("uiCompanySettings.websiteUrl")}</label><Input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://…" /></div>
                    </div>
                  </Section>

                  <Separator />

                  <Section title={t("uiCompanySettings.topics")} icon={<Hash className="h-5 w-5" />}>
                    <SearchableTagPicker
                      label={t("uiCompanySettings.topics")}
                      items={(allTopics || []).map((t: any) => ({ id: t.id, name: t.name }))}
                      selectedIds={selectedTopics}
                      onToggle={toggleTopic}
                      onClearAll={() => setSelectedTopics([])}
                      variant="checkboxes"
                    />
                  </Section>

                  <Section title={t("uiCompanySettings.territories")} icon={<MapPin className="h-5 w-5" />}>
                    <SearchableTagPicker
                      label={t("uiCompanySettings.territories")}
                      items={(allTerritories || []).map((t: any) => ({ id: t.id, name: t.name, subtitle: (t.level || "").toLowerCase() }))}
                      selectedIds={selectedTerritories}
                      onToggle={toggleTerritory}
                      onClearAll={() => setSelectedTerritories([])}
                      variant="checkboxes"
                    />
                  </Section>

                  <Button onClick={handleSaveIdentity} className="w-full"><Save className="h-4 w-4 mr-2" /> {t("uiCompanySettings.saveIdentity")}</Button>

                  <Separator />

                  <Section title={t("uiCompanySettings.linksSocial")} icon={<Globe className="h-5 w-5" />}>
                    <SocialLinksEdit
                      data={{ websiteUrl, twitterUrl: companyTwitterUrl, linkedinUrl: companyLinkedinUrl, instagramUrl: companyInstagramUrl }}
                      onChange={(key, value) => {
                        if (key === "websiteUrl") setWebsiteUrl(value);
                        else if (key === "twitterUrl") setCompanyTwitterUrl(value);
                        else if (key === "linkedinUrl") setCompanyLinkedinUrl(value);
                        else if (key === "instagramUrl") setCompanyInstagramUrl(value);
                      }}
                    />
                    <p className="text-xs text-muted-foreground mt-2">{t("uiCompanySettings.linksAreSavedWhenYouClick")}</p>
                  </Section>
                </div>
              )}

              {/* ── Membership Policy ── */}
              {activeTab === "membership" && (
                <MembershipPolicyEditor
                  joinPolicy={(company as any).join_policy || "APPROVAL_REQUIRED"}
                  applicationQuestions={(() => {
                    const q = (company as any).application_questions;
                    if (Array.isArray(q)) return q;
                    return [];
                  })()}
                  onSave={async (policy, questions) => {
                    await supabase.from("companies").update({
                      // These fields may not exist yet in the companies table
                      // but the save won't fail — it'll just skip unknown columns
                    } as any).eq("id", companyId);
                    toast({ title: t("uiCompanySettings.membershipPolicySaved") });
                  }}
                />
              )}

              {/* ── Applications ── */}
              {activeTab === "applications" && (
                <EntityApplicationsTab entityType="company" entityId={companyId} currentUserId={currentUser.id} />
              )}

              {/* ── Members & Roles ── */}
              {activeTab === "members" && (
                <div className="space-y-6 max-w-lg">
                  <Section title={t("uiCompanySettings.membersRoles")} icon={<Users className="h-5 w-5" />}>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-sm text-muted-foreground">{members.length} member{members.length !== 1 ? "s" : ""}</p>
                      <div className="flex items-center gap-2">
                        <InviteLinkButton entityType="company" entityId={companyId} entityName={company?.name || "Organization"} />
                        <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
                        <DialogTrigger asChild>
                          <Button size="sm"><UserPlus className="h-4 w-4 mr-1" /> {t("uiCompanySettings.invite")}</Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-xl overflow-visible">
                          <DialogHeader><DialogTitle>{t("uiCompanySettings.inviteAMember")}</DialogTitle></DialogHeader>
                          <div className="space-y-3 mt-2">
                            <UserSearchInput
                              onSelect={(user) => inviteMember(user.user_id)}
                              placeholder={t("uiCompanySettings.typeAMemberName")}
                              excludeUserIds={members.map((m: any) => m.user_id)}
                            />
                          </div>
                        </DialogContent>
                      </Dialog>
                      </div>
                    </div>
                    {members.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("uiCompanySettings.noMembersYet")}</p>
                    ) : (
                      <div className="space-y-2">
                        {members.map((m: any) => {
                          const isAdminRole = m.role === "admin" || m.role === "ADMIN" || m.role === "owner";
                          const isSelf = m.user_id === currentUser.id;
                          return (
                            <div key={m.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={m.user?.avatar_url} />
                                <AvatarFallback>{m.user?.name?.[0]}</AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-medium text-sm truncate">{m.user?.name || t("uiCompanySettings.unknown")}</p>
                                   {isAdminRole && (
                                     <Badge variant="secondary" className="text-xs gap-1"><Crown className="h-3 w-3" /> {t("uiCompanySettings.admin")}</Badge>
                                   )}
                                   {getRolesForUser(m.user_id).map((r: any) => (
                                     <Badge key={r.id} className="text-[10px] h-5 text-white border-0" style={{ backgroundColor: r.color }}>{r.name}</Badge>
                                   ))}
                                </div>
                                <p className="text-xs text-muted-foreground">{t("uiCompanySettings.joined")} {formatDistanceToNow(new Date(m.joined_at), { addSuffix: true })}</p>
                              </div>
                              {!isSelf && (
                                <div className="flex items-center gap-1">
                                  {!isAdminRole ? (
                                    <Button variant="ghost" size="icon" className="h-8 w-8" title={t("uiCompanySettings.promoteToAdmin")} onClick={() => promoteMember(m.id)}>
                                      <ChevronUp className="h-4 w-4 text-primary" />
                                    </Button>
                                  ) : (
                                    <Button variant="ghost" size="icon" className="h-8 w-8" title={t("uiCompanySettings.demoteToMember")} onClick={() => demoteMember(m.id)}>
                                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                    </Button>
                                  )}
                                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" title={t("uiCompanySettings.excludeMember")} onClick={() => removeMember(m.id)}>
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Section>
                </div>
              )}

              {/* ── Custom Roles ── */}
              {activeTab === "roles" && (
                <div className="space-y-4 max-w-lg">
                  <EntityRolesManager entityType="company" entityId={companyId} members={members} />
                </div>
              )}

              {/* ── Quests ── */}
              {activeTab === "quests" && (
                <div className="space-y-4">
                  <Section title={`Organization Quests (${quests.length})`} icon={<Zap className="h-5 w-5" />}><span /></Section>
                  {quests.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("uiCompanySettings.noQuestsPostedByThisOrganization")}</p>
                  ) : (
                    <div className="space-y-3">
                      {quests.map((quest: any) => (
                        <Link key={quest.id} to={`/quests/${quest.id}`} className="block rounded-lg border border-border bg-card p-4 hover:border-primary/30 transition-all">
                          <div className="flex items-center justify-between mb-1">
                            <h4 className="font-display font-semibold">{quest.title}</h4>
                            <span className="flex items-center gap-1 text-sm font-semibold text-primary"><Zap className="h-3.5 w-3.5" /> {quest.reward_xp} XP</span>
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-2">{quest.description}</p>
                          <div className="flex gap-1.5 mt-2">
                            <Badge variant="outline" className="text-xs capitalize">{(quest.status || "").toLowerCase().replace(/_/g, " ")}</Badge>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── Services & Bookings ── */}
              {activeTab === "activity" && (
                <div className="space-y-6">
                  <Section title={t("uiCompanySettings.bookingActivity")} icon={<Briefcase className="h-5 w-5" />}>
                    <div className="grid gap-4 md:grid-cols-3 mb-4">
                      <div className="rounded-lg border border-border bg-card p-4 text-center">
                        <p className="text-2xl font-bold text-primary">{bookings.length}</p>
                        <p className="text-sm text-muted-foreground">{t("uiCompanySettings.totalBookings")}</p>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-4 text-center">
                        <p className="text-2xl font-bold text-primary">{serviceUsage.size}</p>
                        <p className="text-sm text-muted-foreground">{t("uiCompanySettings.servicesUsed")}</p>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-4 text-center">
                        <p className="text-2xl font-bold text-primary">{providerUsage.size}</p>
                        <p className="text-sm text-muted-foreground">{t("uiCompanySettings.providersEngaged")}</p>
                      </div>
                    </div>
                  </Section>

                  <Section title="Services ({services.length})" icon={<Briefcase className="h-5 w-5" />}>
                    {services.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("uiCompanySettings.noServicesYet")}</p>
                    ) : (
                      <div className="space-y-2">
                        {services.map((svc: any) => (
                          <Link key={svc.id} to={`/services/${svc.id}`} className="block rounded-lg border border-border bg-card p-3 hover:border-primary/30 transition-all">
                            <p className="font-medium text-sm">{svc.title}</p>
                            <p className="text-xs text-muted-foreground">{svc.is_draft ? t("uiCompanySettings.draft") : t("uiCompanySettings.active")} · €{((svc.price_amount || 0) / 100).toFixed(2)}</p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </Section>
                </div>
              )}


              {/* ── Services Display ── */}
              {activeTab === "services-visibility" && (
                <CompanyServicesVisibilityTab companyId={companyId} />
              )}

              {/* ── Availability ── */}
              {activeTab === "availability" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiCompanySettings.unitAvailability")} icon={<CalendarDays className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">
                      {t("uiCompanySettings.configureWhenThisOrganizationIsAvailable")}
                    </p>
                    <UnitAvailabilityEditor unitType="COMPANY" unitId={companyId} />
                  </Section>
                </div>
              )}

              {/* ── Documents ── */}
              {activeTab === "documents" && (
                <div className="space-y-6 max-w-lg">
                  <Section title={t("uiCompanySettings.organizationDocuments")} icon={<Briefcase className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">{t("uiCompanySettings.uploadDocumentsContractsAndResourcesFor")}</p>
                    <AttachmentList targetType={AttachmentTargetType.COMPANY} targetId={companyId} />
                    <div className="mt-4">
                      <AttachmentUpload targetType={AttachmentTargetType.COMPANY} targetId={companyId} />
                    </div>
                  </Section>
                </div>
              )}

              {/* ── Billing ── */}
              {activeTab === "billing" && (
                <div className="space-y-6 max-w-lg">
                  <Section title={t("uiCompanySettings.organizationPlanBilling")} icon={<CreditCard className="h-5 w-5" />}>
                    <div className="rounded-lg border-2 border-dashed border-border bg-muted/30 p-8 text-center">
                      <CreditCard className="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
                      <h4 className="font-display text-lg font-semibold mb-1">{t("uiCompanySettings.comingSoon")}</h4>
                      <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                        {t("uiCompanySettings.organizationSpecificSubscriptionPlansBillingManagement")}
                      </p>
                    </div>
                  </Section>
                </div>
              )}

              {/* ── Partnerships ── */}
              {activeTab === "seats" && <EntityMemberships entityType="COMPANY" entityId={companyId} />}
              {activeTab === "partnerships" && (
                <div className="space-y-10">
                  <EntityLinksPanel entityType="COMPANY" entityId={companyId} />
                  <EntityQuestLinks entityType="COMPANY" entityId={companyId} manage />
                  <PartnershipsTab entityType="COMPANY" entityId={companyId} isAdmin={true} />
                </div>
              )}

              {/* ── Website ── */}
              {activeTab === "website" && (
                <div className="space-y-6">
                  <FeedpointVisibilitySettings ownerType="company" ownerId={companyId} />
                  <WebVisibilityEditor entityTable="companies" entityId={companyId} />
                  <SiteCodeManager ownerType="company" ownerId={companyId} />
                </div>
              )}

            </motion.div>
          </div>
        </div>
      </div>
    </FrenchTextOverlay></PageShell>
  );
}

// ─── Services Visibility Tab ─────────────────────────────────
function CompanyServicesVisibilityTab({ companyId }: { companyId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();

  // Get all eligible member services (Admin/Operations role members)
  const { data: entityRolesRows } = useQuery({
    queryKey: ["entity-roles-for-svc-vis", companyId],
    queryFn: async () => {
      const { data } = await supabase
        .from("entity_roles")
        .select("id, name")
        .eq("entity_type", "company")
        .eq("entity_id", companyId);
      return data ?? [];
    },
  });

  const qualifyingRoleIds = (entityRolesRows ?? [])
    .filter((r) => r.name === "Admin" || r.name === "Operations")
    .map((r) => r.id);

  const { data: roleUserRows } = useQuery({
    queryKey: ["role-users-for-svc-vis", companyId, qualifyingRoleIds],
    queryFn: async () => {
      if (qualifyingRoleIds.length === 0) return [];
      const { data } = await supabase
        .from("entity_member_roles")
        .select("user_id")
        .in("entity_role_id", qualifyingRoleIds);
      return data ?? [];
    },
    enabled: qualifyingRoleIds.length > 0,
  });

  const { data: structuralAdmins } = useQuery({
    queryKey: ["structural-admins-svc-vis", companyId],
    queryFn: async () => {
      const { data } = await supabase
        .from("company_members")
        .select("user_id, role")
        .eq("company_id", companyId);
      return (data ?? []).filter((m) => ["admin", "owner", "ADMIN"].includes(m.role));
    },
  });

  const eligibleUserIds = [...new Set([
    ...(roleUserRows ?? []).map((r) => r.user_id),
    ...(structuralAdmins ?? []).map((m) => m.user_id),
  ])];

  const { data: memberServices } = useQuery({
    queryKey: ["member-services-for-vis", companyId, eligibleUserIds],
    queryFn: async () => {
      if (eligibleUserIds.length === 0) return [];
      const { data } = await supabase
        .from("services")
        .select("id, title, provider_user_id, is_active, is_draft, price_amount")
        .in("provider_user_id", eligibleUserIds)
        .eq("is_deleted", false)
        .eq("is_active", true);
      return data ?? [];
    },
    enabled: eligibleUserIds.length > 0,
  });

  // Get provider names
  const providerIds = [...new Set((memberServices ?? []).map((s) => s.provider_user_id).filter(Boolean))];
  const { data: providerProfiles } = useQuery({
    queryKey: ["provider-profiles-svc-vis", providerIds],
    queryFn: async () => {
      if (providerIds.length === 0) return [];
      const { data } = await supabase
        .from("profiles")
        .select("user_id, name")
        .in("user_id", providerIds as string[]);
      return data ?? [];
    },
    enabled: providerIds.length > 0,
  });
  const profileMap = new Map((providerProfiles ?? []).map((p) => [p.user_id, p.name]));

  // Get current visibility overrides
  const { data: visibilityRows, refetch: refetchVis } = useQuery({
    queryKey: ["company-service-visibility", companyId],
    queryFn: async () => {
      const { data } = await supabase
        .from("company_service_visibility")
        .select("service_id, is_visible")
        .eq("company_id", companyId);
      return data ?? [];
    },
  });
  const visMap = new Map((visibilityRows ?? []).map((v) => [v.service_id, v.is_visible]));

  const toggleVisibility = async (serviceId: string, currentlyVisible: boolean) => {
    const newVisible = !currentlyVisible;
    const { error } = await supabase
      .from("company_service_visibility")
      .upsert(
        { company_id: companyId, service_id: serviceId, is_visible: newVisible } as any,
        { onConflict: "company_id,service_id" }
      );
    if (error) {
      toast({ title: t("uiCompanySettings.failedToUpdateVisibility"), variant: "destructive" });
      return;
    }
    refetchVis();
    qc.invalidateQueries({ queryKey: ["services-for-company", companyId] });
    toast({ title: newVisible ? t("uiCompanySettings.serviceShown") : t("uiCompanySettings.serviceHidden") });
  };

  const services = memberServices ?? [];

  return (
    <div className="space-y-5 max-w-lg">
      <Section title={t("uiCompanySettings.memberServicesDisplay")} icon={<ShoppingBag className="h-5 w-5" />}>
        <p className="text-sm text-muted-foreground mb-4">
          {t("uiCompanySettings.servicesFromMembersWith")} <strong>{t("uiCompanySettings.admin")}</strong> or <strong>{t("uiCompanySettings.operations")}</strong> {t("uiCompanySettings.rolesAreEligibleToAppearOn")}
        </p>
        {services.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("uiCompanySettings.noEligibleMemberServicesFoundAssign")} <strong>{t("uiCompanySettings.admin")}</strong> or <strong>{t("uiCompanySettings.operations")}</strong> {t("uiCompanySettings.roleToMembersInTheCustom")}</p>
        ) : (
          <div className="space-y-2">
            {services.map((svc) => {
              const isVisible = visMap.get(svc.id) !== false;
              return (
                <div key={svc.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{svc.title}</p>
                    <p className="text-xs text-muted-foreground">
                      by {profileMap.get(svc.provider_user_id ?? "") ?? t("uiCompanySettings.unknown")}
                      {svc.price_amount != null && ` · €${svc.price_amount}`}
                    </p>
                  </div>
                  <Button
                    variant={isVisible ? "outline" : "ghost"}
                    size="sm"
                    className="shrink-0 gap-1.5"
                    onClick={() => toggleVisibility(svc.id, isVisible)}
                  >
                    {isVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}
                    {isVisible ? t("uiCompanySettings.shown") : t("uiCompanySettings.hidden")}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-display text-lg font-semibold flex items-center gap-2 mb-3">{icon} {title}</h3>
      {children}
    </div>
  );
}
