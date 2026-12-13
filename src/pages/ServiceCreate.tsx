import { useTranslation } from "react-i18next";
import { useState, useEffect } from "react";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import { Loader2, Check, CalendarClock, ArrowRight, Video, Briefcase, Users } from "lucide-react";
import { UrlScrapePanel } from "@/components/UrlScrapePanel";
import { ImageUpload } from "@/components/ImageUpload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notifyServiceCreated } from "@/lib/broadcastNotifications";
import { useAuth } from "@/hooks/useAuth";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import { TerritoryChooser } from "@/components/TerritoryChooser";
import { PageShell } from "@/components/PageShell";
import { autoFollowEntity } from "@/hooks/useFollow";
import { WebVisibilityEditor } from "@/components/website/WebVisibilityEditor";
import { closestOffer, serviceFormat, type Offer } from "@/lib/serviceFormats";
import { Checkbox } from "@/components/ui/checkbox";

export default function ServiceCreate() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const { id: editId } = useParams<{ id: string }>();
  const isEditMode = !!editId;

  // Prefill from "Make it a service" on a capability (?title=…&description=…), new services only.
  const [prefill] = useSearchParams();
  const [title, setTitle] = useState(() => (prefill.get("title") ?? "").slice(0, 120));
  const [description, setDescription] = useState(() => prefill.get("description") ?? "");
  const [duration, setDuration] = useState("60");
  const [price, setPrice] = useState("0");
  const [currency, setCurrency] = useState("EUR");
  const [serviceType, setServiceType] = useState<"online_call" | "service_mission" | "event_attendance">("online_call");
  const [locationType, setLocationType] = useState("JITSI");
  const [locationTypeMode, setLocationTypeMode] = useState<"online" | "in_person" | "hybrid">("online");
  const [locationText, setLocationText] = useState("");
  const [isDraft, setIsDraft] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [selectedTerritoryIds, setSelectedTerritoryIds] = useState<string[]>([]);
  // Un nouveau service part des territoires du profil ; la personne en retire ou en ajoute (retour de PA, 2026-12-13).
  const [territoriesTouched, setTerritoriesTouched] = useState(false);
  const [fromProfile, setFromProfile] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Fetch topics, territories, and global availability
  const { data: topics = [] } = useTopics();
  const { data: territories = [] } = useTerritories();
  const { data: profileTerritoryIds = [] } = useQuery({
    queryKey: ["service-create-profile-territories", user?.id],
    enabled: !!user?.id && !isEditMode,
    queryFn: async () => {
      const { data } = await supabase.from("user_territories").select("territory_id, is_primary").eq("user_id", user!.id);
      return ((data ?? []) as { territory_id: string; is_primary: boolean }[])
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map((r) => r.territory_id);
    },
  });
  useEffect(() => {
    if (isEditMode || territoriesTouched || !profileTerritoryIds.length) return;
    setSelectedTerritoryIds((prev) => (prev.length ? prev : profileTerritoryIds));
    setFromProfile(true);
  }, [isEditMode, territoriesTouched, profileTerritoryIds]);

  // Check if user has any global availability rules
  const { data: globalRulesCount = 0 } = useQuery({
    queryKey: ["global-availability-check", user?.id],
    queryFn: async () => {
      const { count } = await supabase
        .from("availability_rules")
        .select("id", { count: "exact", head: true })
        .eq("provider_user_id", user!.id)
        .is("service_id", null)
        .eq("is_active", true);
      return count ?? 0;
    },
    enabled: !!user?.id && !isEditMode,
  });

  const hasNoGlobalAvailability = !isEditMode && globalRulesCount === 0;

  // Un service de plus seulement s'il est « réellement différenciant » (PA, 2026-12-12) : on compare le titre aux
  // services et compétences confirmées de la personne, qui se réservent déjà par son échange découverte.
  const { data: offers = [] } = useQuery({
    queryKey: ["my-offers", user?.id],
    enabled: !!user?.id && !isEditMode,
    queryFn: async () => {
      const [{ data: svcs }, { data: caps }] = await Promise.all([
        supabase.from("services").select("title").eq("provider_user_id", user!.id).eq("is_deleted", false),
        (supabase as any).from("capabilities").select("label").eq("owner_type", "profile").eq("owner_id", user!.id)
          .eq("status", "confirmed").in("category", ["SKILLS", "MENTORSHIP"]),
      ]);
      return [
        ...(svcs ?? []).map((s) => ({ title: s.title, kind: "service" as const })),
        ...((caps ?? []) as { label: string }[]).map((c) => ({ title: c.label, kind: "skill" as const })),
      ] as Offer[];
    },
  });
  const closeOffer = isEditMode ? null : closestOffer(title, offers);
  const [differentOffer, setDifferentOffer] = useState(false);

  // Load existing service for editing
  const { data: existingService, isLoading: loadingService } = useQuery({
    queryKey: ["service-edit", editId],
    queryFn: async () => {
      if (!editId) return null;
      const { data, error } = await supabase
        .from("services")
        .select("*, service_topics(topic_id), service_territories(territory_id)")
        .eq("id", editId)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: isEditMode,
  });

  // Populate form when service data loads
  useEffect(() => {
    if (existingService && !loaded) {
      setTitle(existingService.title || "");
      setDescription(existingService.description || "");
      setDuration(String(existingService.duration_minutes || 60));
      setPrice(String(existingService.price_amount || 0));
      setCurrency(existingService.price_currency || "EUR");
      setServiceType((existingService as any).service_type || "online_call");
      setLocationType(existingService.online_location_type || "JITSI");
      setLocationTypeMode((existingService as any).location_type || "online");
      setLocationText((existingService as any).location_text || "");
      setIsDraft(existingService.is_draft || false);
      setIsActive(existingService.is_active ?? true);
      setImageUrl(existingService.image_url || undefined);
      const topicIds = (existingService as any).service_topics?.map((st: any) => st.topic_id) || [];
      const territoryIds = (existingService as any).service_territories?.map((st: any) => st.territory_id) || [];
      setSelectedTopicIds(topicIds);
      setSelectedTerritoryIds(territoryIds);
      setLoaded(true);
    }
  }, [existingService, loaded]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Not authenticated");

      if (isEditMode && editId) {
        // UPDATE existing service
        const { error } = await supabase.from("services").update({
          title: title.trim(),
          description: description.trim() || null,
          duration_minutes: Number(duration) || 60,
          price_amount: Number(price) || 0,
          price_currency: currency,
          service_type: serviceType,
          online_location_type: serviceType === "online_call" ? locationType : null,
          location_type: locationTypeMode,
          location_text: locationTypeMode !== "online" ? locationText.trim() || null : null,
          is_draft: isDraft,
          is_active: !isDraft && isActive,
          image_url: imageUrl || null,
        } as any).eq("id", editId);
        if (error) throw error;

        // Update topics and territories
        await supabase.from("service_topics").delete().eq("service_id", editId);
        await supabase.from("service_territories").delete().eq("service_id", editId);
        if (selectedTopicIds.length > 0) {
          await supabase.from("service_topics").insert(
            selectedTopicIds.map(tid => ({ service_id: editId, topic_id: tid }))
          );
        }
        if (selectedTerritoryIds.length > 0) {
          await supabase.from("service_territories").insert(
            selectedTerritoryIds.map(tid => ({ service_id: editId, territory_id: tid }))
          );
        }
      } else {
        // CREATE new service
        const { data, error } = await supabase.from("services").insert({
          title: title.trim(),
          description: description.trim() || null,
          provider_user_id: user.id,
          owner_type: "USER",
          owner_id: user.id,
          duration_minutes: Number(duration) || 60,
          price_amount: Number(price) || 0,
          price_currency: currency,
          service_type: serviceType,
          online_location_type: serviceType === "online_call" ? locationType : null,
          location_type: locationTypeMode,
          location_text: locationTypeMode !== "online" ? locationText.trim() || null : null,
          is_active: true,
          image_url: imageUrl || null,
        } as any).select("id").single();
        if (error) throw error;

        const serviceId = (data as any).id;

        // Create default Mon-Fri 9:00–17:00 availability rules
        const defaultRules = [0, 1, 2, 3, 4].map(weekday => ({
          provider_user_id: user.id,
          service_id: serviceId,
          weekday,
          start_time: "09:00",
          end_time: "17:00",
          is_active: true,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris",
        }));
        await supabase.from("availability_rules").insert(defaultRules);

        // Add topics
        if (selectedTopicIds.length > 0) {
          await supabase.from("service_topics").insert(
            selectedTopicIds.map(tid => ({ service_id: serviceId, topic_id: tid }))
          );
        }

        // Add territories
        if (selectedTerritoryIds.length > 0) {
          await supabase.from("service_territories").insert(
            selectedTerritoryIds.map(tid => ({ service_id: serviceId, territory_id: tid }))
          );
        }

        // Auto-follow
        if (data) await autoFollowEntity(user.id, "SERVICE", serviceId);

        // Les abonnés de la personne (nouveau service publié seulement) : la base relit le service.
        if (!isEditMode) notifyServiceCreated(serviceId);
      }
    },
    onSuccess: () => {
      toast({ title: isEditMode ? t("uiServiceCreate.serviceUpdated") : t("uiServiceCreate.serviceCreated") });
      if (isEditMode && editId) {
        navigate(`/services/${editId}`);
      } else {
        navigate("/work?tab=services");
      }
    },
    onError: (err: any) => {
      toast({ title: t("uiServiceCreate.error"), description: err.message, variant: "destructive" });
    },
  });

  if (isEditMode && loadingService) {
    return <PageShell><div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  }

  return (
    <PageShell>
      <div className="max-w-xl mx-auto py-10 px-4 space-y-6">
        <h1 className="text-2xl font-display font-bold">{isEditMode ? t("uiServiceCreate.editService") : t("uiServiceCreate.createService")}</h1>

        {hasNoGlobalAvailability && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 flex items-start gap-3">
            <CalendarClock className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">{t("uiServiceCreate.noAvailabilitySlotsConfigured")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("uiServiceCreate.youDonTHaveGlobalAvailability")}
              </p>
              <Link to="/work?tab=services">
                <Button variant="outline" size="sm" className="mt-2 gap-1.5">
                  {t("uiServiceCreate.setUpAvailability")} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        )}
        {/* URL Scrape Panel */}
        {!isEditMode && (
          <UrlScrapePanel
            topics={topics}
            territories={territories}
            onApply={({ title: t, description: d, coverImage, topicIds, territoryIds }) => {
              if (t && !title.trim()) setTitle(t);
              if (d && !description.trim()) setDescription(d);
              if (coverImage && !imageUrl) setImageUrl(coverImage);
              if (topicIds.length) setSelectedTopicIds(prev => [...new Set([...prev, ...topicIds])]);
              if (territoryIds.length) setSelectedTerritoryIds(prev => [...new Set([...prev, ...territoryIds])]);
            }}
          />
        )}
        <ImageUpload
          label={t("uiServiceCreate.coverImage")}
          description={t("uiServiceCreate.addAVisualToMakeYour")}
          currentImageUrl={imageUrl}
          onChange={setImageUrl}
          aspectRatio="16/9"
        />
        {/* Service Type Selector */}
        <div>
          <label className="text-sm font-medium mb-2 block">{t("uiServiceCreate.serviceType")}</label>
          <div className="grid grid-cols-3 gap-3">
            {([
              { value: "online_call" as const, icon: Video, label: t("uiServiceCreate.onlineCall"), desc: t("uiServiceCreate.videoSessionViaJitsiZoom") },
              { value: "service_mission" as const, icon: Briefcase, label: t("uiServiceCreate.serviceMission"), desc: t("uiServiceCreate.deliverableOrEngagement") },
              { value: "event_attendance" as const, icon: Users, label: t("uiServiceCreate.eventAttendance"), desc: t("uiServiceCreate.inPersonOrHybridEvent") },
            ]).map(opt => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setServiceType(opt.value);
                  if (opt.value === "online_call") setLocationTypeMode("online");
                  else if (opt.value === "event_attendance") setLocationTypeMode("in_person");
                }}
                className={`p-3 rounded-lg border text-left transition-all ${
                  serviceType === opt.value
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border hover:border-foreground/30"
                }`}
              >
                <opt.icon className={`h-5 w-5 mb-1.5 ${serviceType === opt.value ? "text-primary" : "text-muted-foreground"}`} />
                <p className="text-sm font-medium">{opt.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
              </button>
            ))}
          </div>
          {serviceType !== "online_call" && (
            <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
              {t("uiServiceCreate.bookingsForThisTypeRequireAdmin")}
            </p>
          )}
        </div>

        <div>
          <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.title")}</label>
          <Input value={title} onChange={(e) => { setTitle(e.target.value); setDifferentOffer(false); }} placeholder={t("uiServiceCreate.eGStrategyWorkshop")} maxLength={120} />
          {closeOffer && (
            <div className="mt-2 rounded-lg border border-dashed border-border p-3 text-xs space-y-2">
              <p className="text-muted-foreground">{t(closeOffer.kind === "skill" ? "serviceFormats.closeToSkill" : "serviceFormats.closeToService", { title: closeOffer.title })}</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={differentOffer} onCheckedChange={(v) => setDifferentOffer(v === true)} />
                <span>{t("serviceFormats.reallyDifferent")}</span>
              </label>
            </div>
          )}
          {isEditMode && serviceFormat(existingService as any) === "accompagnement" && (
            <p className="mt-2 text-xs text-muted-foreground">{t("serviceFormats.accompanimentEditHint")}</p>
          )}
        </div>
        <div>
          <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.description")}</label>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("uiServiceCreate.whatThisServiceIncludes")} maxLength={500} className="resize-none" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.durationMin")}</label>
            <Input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} min={15} max={480} />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.priceShownAsCoinsToClients")}</label>
            <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} min={0} step={5} />
            <p className="text-[11px] text-muted-foreground mt-1">
              {t("uiServiceCreate.priceDisplaysAs", { price: price || 45, coins: Math.round(Number(price || 45) / 0.04).toLocaleString() })}
            </p>
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20 p-3 mt-2">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-1">
                {t("uiServiceCreate.youAlsoEarnCtgOnDelivery")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("uiServiceCreate.eachTimeYouDeliverAConfirmed")}{" "}
                <strong>20 🌱 $CTG</strong> {t("uiServiceCreate.yourContributionToTheCommonsThis")}
              </p>
            </div>
          </div>
        </div>

        {/* Location settings */}
        {serviceType !== "online_call" && (
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.locationMode")}</label>
              <Select value={locationTypeMode} onValueChange={(v: "online" | "in_person" | "hybrid") => setLocationTypeMode(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="online">{t("uiServiceCreate.online")}</SelectItem>
                  <SelectItem value="in_person">{t("uiServiceCreate.inPerson")}</SelectItem>
                  <SelectItem value="hybrid">{t("uiServiceCreate.hybrid")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {locationTypeMode !== "online" && (
              <div>
                <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.locationAddress")}</label>
                <Input value={locationText} onChange={e => setLocationText(e.target.value)} placeholder="e.g. 42 Rue de la Paix, Paris" maxLength={200} />
              </div>
            )}
          </div>
        )}

        {/* Online call tool selector */}
        {(serviceType === "online_call" || locationTypeMode === "online" || locationTypeMode === "hybrid") && (
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiServiceCreate.callTool")}</label>
            <Select value={locationType} onValueChange={setLocationType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="JITSI">Jitsi</SelectItem>
                <SelectItem value="ZOOM">{t("uiServiceCreate.zoom")}</SelectItem>
                <SelectItem value="OTHER">{t("uiServiceCreate.other")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium">{t("uiServiceCreate.topics")}</label>
            <div className="flex gap-2">
              <button
                onClick={() => setSelectedTopicIds(topics.map(t => t.id))}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors underline"
              >
                {t("uiServiceCreate.selectAll")}
              </button>
              <button
                onClick={() => setSelectedTopicIds([])}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors underline"
              >
                {t("uiServiceCreate.deselectAll")}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {topics.map(topic => {
              const isSelected = selectedTopicIds.includes(topic.id);
              return (
                <button
                  key={topic.id}
                  onClick={() => setSelectedTopicIds(p => isSelected ? p.filter(id => id !== topic.id) : [...p, topic.id])}
                  className={`px-3 py-1.5 rounded-full border text-sm transition-all flex items-center gap-2 ${
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border hover:border-foreground/50"
                  }`}
                >
                  {topic.name}
                  {isSelected && <Check className="h-3.5 w-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-sm font-medium mb-2 block">{t("uiServiceCreate.territories")}</label>
          <TerritoryChooser
            territories={territories as { id: string; name: string }[]}
            selected={selectedTerritoryIds}
            onChange={(ids) => { setTerritoriesTouched(true); setSelectedTerritoryIds(ids); }}
            hint={!isEditMode && fromProfile ? t("territoryChooser.fromProfile") : undefined}
          />
        </div>

        {isEditMode && (
          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">{t("uiServiceCreate.draftMode")}</label>
              <Switch checked={isDraft} onCheckedChange={(v) => { setIsDraft(v); if (v) setIsActive(false); }} />
            </div>
            {!isDraft && (
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">{t("uiServiceCreate.activeVisibleToPublic")}</label>
                <Switch checked={isActive} onCheckedChange={setIsActive} />
              </div>
            )}
          </div>
        )}

        {isEditMode && editId && existingService && (
          <WebVisibilityEditor
            entityId={editId}
            entityTable="services"
            initialVisibility={(existingService as any).public_visibility || "private"}
            initialScopes={(existingService as any).web_scopes || []}
            initialTags={(existingService as any).web_tags || []}
            initialFeaturedOrder={(existingService as any).featured_order ?? null}
          />
        )}
        <Button onClick={() => saveMutation.mutate()} disabled={!title.trim() || saveMutation.isPending || (!!closeOffer && !differentOffer)} className="w-full" size="lg">
          {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
          {isEditMode ? t("uiServiceCreate.saveChanges") : t("uiServiceCreate.createService2")}
        </Button>
      </div>
    </PageShell>
  );
}
