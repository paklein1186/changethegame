import { useTranslation } from "react-i18next";
import { useState, useCallback, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { useTerritories, useTopics } from "@/hooks/useSupabaseData";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Upload, Link2, MessageSquareText, Sparkles, Check, X,
  ChevronRight, Leaf, Building2, Target, MapPin, Lightbulb,
  Loader2, FileText, Plus,
} from "lucide-react";

/* ─── Types ─── */
interface EnrichmentResult {
  bioVariants: { short: string; medium: string; narrative: string };
  headline: string;
  suggestedTopics: string[];
  suggestedTerritories: string[];
  detectedOrganizations: { name: string; role: string; type: string; isCurrent: boolean }[];
  suggestedCompletedQuests: { title: string; description: string }[];
  suggestedOpenQuests: { title: string; description: string }[];
  skills: string[];
  pulseMessage: string;
}

type Step = "welcome" | "input" | "processing" | "review" | "done";

interface CatalogItem {
  id: string;
  name: string;
  reference_name?: string;
}

interface ExistingProfileDetails {
  name: string;
  bio: string;
  headline: string;
  topics: string[];
  territories: string[];
}

function normalizeName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
}

function catalogIdForName(name: string, catalog: CatalogItem[]): string | null {
  const normalized = normalizeName(name);
  const exact = catalog.find((item) => normalizeName(item.name) === normalized
    || (!!item.reference_name && normalizeName(item.reference_name) === normalized));
  if (exact) return exact.id;
  const closeMatches = catalog.filter((item) => {
    const candidate = normalizeName(item.name);
    return candidate.startsWith(normalized) || normalized.startsWith(candidate);
  });
  return closeMatches.length === 1 ? closeMatches[0].id : null;
}

function catalogIdsForNames(names: string[], catalog: CatalogItem[]) {
  return names.map((name) => catalogIdForName(name, catalog)).filter(Boolean) as string[];
}

/* ─── Component ─── */
export default function ProfileEnrichment() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const { data: topicCatalog = [] } = useTopics();
  const { data: territoryCatalog = [] } = useTerritories();
  const [step, setStep] = useState<Step>("welcome");

  // Input state
  const [resumeText, setResumeText] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [linkedinPrefilled, setLinkedinPrefilled] = useState(false);
  const [existingProfile, setExistingProfile] = useState<ExistingProfileDetails>({
    name: "", bio: "", headline: "", topics: [], territories: [],
  });

  // Pre-fill from the real profile so enrichment complements it instead of replacing it blindly.
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      const [profileResult, topicsResult, territoriesResult] = await Promise.all([
        supabase.from("profiles").select("name, bio, headline, linkedin_url").eq("user_id", user.id).maybeSingle(),
        supabase.from("user_topics").select("topics(name)").eq("user_id", user.id),
        supabase.from("user_territories").select("territories(name)").eq("user_id", user.id),
      ]);
      if (cancelled) return;
      const profile = profileResult.data;
      if (profile?.linkedin_url) {
        setLinkedinUrl(profile.linkedin_url);
        setLinkedinPrefilled(true);
      }
      setExistingProfile({
        name: profile?.name || user.name,
        bio: profile?.bio || "",
        headline: profile?.headline || "",
        topics: (topicsResult.data ?? []).map((row) => (row.topics as any)?.name).filter(Boolean),
        territories: (territoriesResult.data ?? []).map((row) => (row.territories as any)?.name).filter(Boolean),
      });
    })();
    return () => { cancelled = true; };
  }, [user?.id, user?.name]);
  const [pastedDescription, setPastedDescription] = useState("");
  const [resumeFileName, setResumeFileName] = useState("");

  // Result state
  const [result, setResult] = useState<EnrichmentResult | null>(null);
  const [selectedBioVariant, setSelectedBioVariant] = useState<"short" | "medium" | "narrative">("medium");
  const [editedHeadline, setEditedHeadline] = useState("");
  const [editedBio, setEditedBio] = useState("");
  const [acceptedTopics, setAcceptedTopics] = useState<Set<string>>(new Set());
  const [acceptedTerritories, setAcceptedTerritories] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  const inputCount = [resumeText, linkedinUrl, pastedDescription].filter(Boolean).length;

  /* ─── File handling (text extraction from PDF) ─── */
  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.endsWith(".pdf")) {
      toast.error(t("uiProfileEnrichment.pleaseUploadAPdfFile"));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("uiProfileEnrichment.fileMustBeUnder5mb"));
      return;
    }
    setResumeFileName(file.name);
    // Extract text from PDF using FileReader
    const reader = new FileReader();
    reader.onload = () => {
      // For simplicity, send the raw text content. Real PDF parsing would need a library.
      // We'll extract what we can from the raw data.
      const text = reader.result as string;
      // Basic text extraction from PDF binary — will be imperfect but AI can handle noise
      const cleaned = text
        .replace(/[^\x20-\x7E\n\r\t]/g, " ")
        .replace(/\s{3,}/g, "\n")
        .slice(0, 8000);
      setResumeText(cleaned || `[PDF uploaded: ${file.name}]`);
    };
    reader.readAsText(file);
  }, []);

  /* ─── Submit to AI ─── */
  const handleAnalyze = useCallback(async () => {
    if (inputCount === 0) {
      toast.error(t("uiProfileEnrichment.pleaseProvideAtLeastOneInput"));
      return;
    }
    setStep("processing");
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("profile-enrichment", {
        body: {
          resumeText: resumeText || undefined,
          linkedinUrl: linkedinUrl || undefined,
          pastedDescription: pastedDescription || undefined,
          existingProfile: user ? existingProfile : undefined,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      const normalizedResult: EnrichmentResult = {
        bioVariants: {
          short: data.bioVariants?.short || "",
          medium: data.bioVariants?.medium || data.bioVariants?.short || "",
          narrative: data.bioVariants?.narrative || data.bioVariants?.medium || "",
        },
        headline: data.headline || "",
        suggestedTopics: Array.isArray(data.suggestedTopics) ? data.suggestedTopics : [],
        suggestedTerritories: Array.isArray(data.suggestedTerritories) ? data.suggestedTerritories : [],
        detectedOrganizations: Array.isArray(data.detectedOrganizations) ? data.detectedOrganizations : [],
        suggestedCompletedQuests: Array.isArray(data.suggestedCompletedQuests) ? data.suggestedCompletedQuests : [],
        suggestedOpenQuests: Array.isArray(data.suggestedOpenQuests) ? data.suggestedOpenQuests : [],
        skills: Array.isArray(data.skills) ? data.skills : [],
        pulseMessage: data.pulseMessage || "",
      };

      setResult(normalizedResult);
      setSelectedBioVariant("medium");
      setEditedHeadline(normalizedResult.headline);
      setEditedBio(normalizedResult.bioVariants.medium);
      setAcceptedTopics(new Set(catalogIdsForNames(normalizedResult.suggestedTopics, topicCatalog)));
      setAcceptedTerritories(new Set(catalogIdsForNames(normalizedResult.suggestedTerritories, territoryCatalog)));
      setStep("review");
    } catch (err: any) {
      console.error("Enrichment error:", err);
      toast.error(err?.message || t("uiProfileEnrichment.failedToAnalyzeYourProfile"));
      setStep("input");
    } finally {
      setLoading(false);
    }
  }, [resumeText, linkedinUrl, pastedDescription, user, inputCount, existingProfile, topicCatalog, territoryCatalog, t]);

  /* ─── Apply changes ─── */
  const handleApply = useCallback(async () => {
    if (!result || !user) return;
    if (!editedHeadline.trim() || !editedBio.trim()) {
      toast.error(t("uiProfileEnrichment.completeRequiredFields"));
      return;
    }
    setLoading(true);
    try {
      const { data: updatedProfile, error: profileError } = await supabase
        .from("profiles")
        .update({
          bio: editedBio.trim(),
          headline: editedHeadline.trim(),
          ...(linkedinUrl.trim() ? { linkedin_url: linkedinUrl.trim() } : {}),
        })
        .eq("user_id", user.id)
        .select("user_id")
        .maybeSingle();

      if (profileError) throw profileError;
      if (!updatedProfile) throw new Error(t("uiProfileEnrichment.failedToUpdateProfile"));

      const relationResults = await Promise.all([
        acceptedTopics.size > 0
          ? supabase.from("user_topics").upsert(
              [...acceptedTopics].map((topicId) => ({ user_id: user.id, topic_id: topicId })),
              { onConflict: "user_id,topic_id", ignoreDuplicates: true },
            )
          : Promise.resolve({ error: null }),
        acceptedTerritories.size > 0
          ? supabase.from("user_territories").upsert(
              [...acceptedTerritories].map((territoryId) => ({
                user_id: user.id,
                territory_id: territoryId,
                attachment_type: "CARE_FOR",
              })),
              { onConflict: "user_id,territory_id", ignoreDuplicates: true },
            )
          : Promise.resolve({ error: null }),
      ]);
      const relationError = relationResults.find((relationResult) => relationResult.error)?.error;
      if (relationError) throw relationError;

      await refreshProfile();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["onboarding-profile", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["onboarding-counts", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["home-onboarding", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["network-topics", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["network-territories", user.id] }),
      ]);
      toast.success(t("uiProfileEnrichment.profileEnrichedSuccessfully"));
      setStep("done");
    } catch (err: any) {
      console.error("Failed to apply profile enrichment:", err);
      toast.error(err?.message || t("uiProfileEnrichment.failedToUpdateProfile"));
    } finally {
      setLoading(false);
    }
  }, [result, user, editedHeadline, editedBio, linkedinUrl, acceptedTopics, acceptedTerritories, refreshProfile, queryClient, t]);

  const toggleItem = (set: Set<string>, setFn: React.Dispatch<React.SetStateAction<Set<string>>>, item: string) => {
    const next = new Set(set);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    setFn(next);
  };

  const suggestedTopicIds = useMemo(
    () => result ? [...new Set(catalogIdsForNames(result.suggestedTopics, topicCatalog))] : [],
    [result, topicCatalog],
  );
  const suggestedTerritoryIds = useMemo(
    () => result ? [...new Set(catalogIdsForNames(result.suggestedTerritories, territoryCatalog))] : [],
    [result, territoryCatalog],
  );
  const visibleTopicIds = useMemo(
    () => [...new Set([...suggestedTopicIds, ...acceptedTopics])],
    [suggestedTopicIds, acceptedTopics],
  );
  const visibleTerritoryIds = useMemo(
    () => [...new Set([...suggestedTerritoryIds, ...acceptedTerritories])],
    [suggestedTerritoryIds, acceptedTerritories],
  );
  const topicNamesById = useMemo(() => new Map(topicCatalog.map((topic) => [topic.id, topic.name])), [topicCatalog]);
  const territoryNamesById = useMemo(() => new Map(territoryCatalog.map((territory) => [territory.id, territory.name])), [territoryCatalog]);
  const hasUnmatchedTopics = !!result && result.suggestedTopics.some((name) => !catalogIdForName(name, topicCatalog));
  const hasUnmatchedTerritories = !!result && result.suggestedTerritories.some((name) => !catalogIdForName(name, territoryCatalog));

  /* ─── Render steps ─── */
  return (
    <PageShell>
      <div className="max-w-2xl mx-auto py-6">
        {/* Progress */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
            <Leaf className="h-4 w-4 text-success-foreground" />
            <span>
              {step === "welcome" && "Welcome"}
              {step === "input" && "Share your story"}
              {step === "processing" && "Pulse is reading…"}
              {step === "review" && "Review suggestions"}
              {step === "done" && "Complete!"}
            </span>
          </div>
          <Progress
            value={
              step === "welcome" ? 10 :
              step === "input" ? 30 :
              step === "processing" ? 55 :
              step === "review" ? 80 :
              100
            }
            className="h-2"
          />
        </div>

        <AnimatePresence mode="wait">
          {/* ─── WELCOME ─── */}
          {step === "welcome" && (
            <motion.div
              key="welcome"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="text-center space-y-6"
            >
              <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl bg-success/10 mx-auto">
                <Sparkles className="h-8 w-8 text-success-foreground" />
              </div>
              <div>
                <h2 className="text-2xl font-display font-bold mb-2">
                  {t("uiProfileEnrichment.letSBuildYourShowcase")}
                </h2>
                <p className="text-muted-foreground max-w-md mx-auto leading-relaxed">
                  {t("commonText.iAm")} <strong>Pulse</strong>{t("uiProfileEnrichment.yourLivingGuideShareABit")}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button onClick={() => setStep("input")} size="lg">
                  {t("uiProfileEnrichment.startEnrichment")} <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
                <Button variant="ghost" onClick={() => navigate(-1)}>
                  {t("uiProfileEnrichment.maybeLater")}
                </Button>
              </div>
            </motion.div>
          )}

          {/* ─── INPUT ─── */}
          {step === "input" && (
            <motion.div
              key="input"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-6"
            >
              <p className="text-muted-foreground text-sm">
                {t("uiProfileEnrichment.chooseUpTo3WaysTo")}
              </p>

              {/* Option A: Resume */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="h-4 w-4 text-primary" />
                    {t("uiProfileEnrichment.uploadResumePdf")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <label className="flex items-center gap-3 px-4 py-3 border border-dashed border-border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors">
                    <Upload className="h-5 w-5 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">
                      {resumeFileName || t("uiProfileEnrichment.clickToUploadPdf")}
                    </span>
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={handleFileUpload}
                    />
                  </label>
                  {resumeText && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-success-foreground">
                      <Check className="h-3 w-3" /> {t("uiProfileEnrichment.extractedTextFrom")} {resumeFileName}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Option B: LinkedIn */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Link2 className="h-4 w-4 text-primary" />
                    {t("uiProfileEnrichment.linkedinProfileUrl")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Input
                    placeholder="https://linkedin.com/in/your-profile"
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                  />
                  {linkedinPrefilled && (
                    <p className="text-xs text-muted-foreground mt-1">{t("uiProfileEnrichment.preFilledFromYourProfileUpdate")}</p>
                  )}
                </CardContent>
              </Card>

              {/* Option C: Paste */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquareText className="h-4 w-4 text-primary" />
                    {t("uiProfileEnrichment.pasteADescription")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    placeholder={t("uiProfileEnrichment.tellUsAboutYourselfYourPassions")}
                    value={pastedDescription}
                    onChange={(e) => setPastedDescription(e.target.value)}
                    rows={5}
                  />
                </CardContent>
              </Card>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-muted-foreground">{inputCount}/3 sources provided</span>
                <Button onClick={handleAnalyze} disabled={inputCount === 0}>
                  <Sparkles className="mr-1.5 h-4 w-4" />
                  {t("uiProfileEnrichment.analyzeWithPulse")}
                </Button>
              </div>
            </motion.div>
          )}

          {/* ─── PROCESSING ─── */}
          {step === "processing" && (
            <motion.div
              key="processing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center space-y-6 py-12"
            >
              <Loader2 className="h-12 w-12 animate-spin text-success-foreground mx-auto" />
              <div>
                <h3 className="font-display font-semibold text-lg mb-1">{t("uiProfileEnrichment.pulseIsReading")}</h3>
                <p className="text-muted-foreground text-sm">
                  {t("uiProfileEnrichment.extractingYourStoryMappingTopicsDetecting")}
                </p>
              </div>
            </motion.div>
          )}

          {/* ─── REVIEW ─── */}
          {step === "review" && result && (
            <motion.div
              key="review"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-6"
            >
              {/* Pulse message */}
              <Card className="border-success/30 bg-success/5">
                <CardContent className="pt-4">
                  <div className="flex items-start gap-3">
                    <div className="h-8 w-8 rounded-full bg-success/20 flex items-center justify-center shrink-0">
                      <Leaf className="h-4 w-4 text-success-foreground" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-success-foreground mb-1">Pulse</p>
                      <p className="text-sm text-foreground leading-relaxed">{result.pulseMessage}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Headline */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Lightbulb className="h-4 w-4" /> {t("uiProfileEnrichment.suggestedHeadline")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <label className="text-xs text-muted-foreground block mb-1.5" htmlFor="enrichment-headline">
                    {t("uiProfileEnrichment.editHeadline")}
                  </label>
                  <Input
                    id="enrichment-headline"
                    value={editedHeadline}
                    onChange={(event) => setEditedHeadline(event.target.value)}
                    maxLength={160}
                  />
                </CardContent>
              </Card>

              {/* Bio variants */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{t("uiProfileEnrichment.bioChooseYourStyle")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(["short", "medium", "narrative"] as const).map((variant) => (
                    <button
                      key={variant}
                      onClick={() => {
                        setSelectedBioVariant(variant);
                        setEditedBio(result.bioVariants[variant]);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-colors text-sm ${
                        selectedBioVariant === variant
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/50"
                      }`}
                    >
                      <span className="text-xs font-medium uppercase text-muted-foreground block mb-1">
                        {variant === "short" ? t("uiProfileEnrichment.short3Lines") : variant === "medium" ? t("uiProfileEnrichment.mediumAboutSection") : t("uiProfileEnrichment.narrativeStorytelling")}
                      </span>
                      <p className="text-foreground leading-relaxed">{result.bioVariants[variant]}</p>
                    </button>
                  ))}
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1.5" htmlFor="enrichment-bio">
                      {t("uiProfileEnrichment.editBio")}
                    </label>
                    <Textarea
                      id="enrichment-bio"
                      value={editedBio}
                      onChange={(event) => setEditedBio(event.target.value)}
                      rows={6}
                      maxLength={3000}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Topics: AI suggestions plus manual additions */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Target className="h-4 w-4" /> {t("uiProfileEnrichment.suggestedTopics")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {visibleTopicIds.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {visibleTopicIds.map((topicId) => (
                        <Badge
                          key={topicId}
                          variant={acceptedTopics.has(topicId) ? "default" : "outline"}
                          className="cursor-pointer"
                          onClick={() => toggleItem(acceptedTopics, setAcceptedTopics, topicId)}
                        >
                          {acceptedTopics.has(topicId) ? <Check className="h-3 w-3 mr-1" /> : <X className="h-3 w-3 mr-1" />}
                          {topicNamesById.get(topicId) || topicId}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {hasUnmatchedTopics && <p className="text-xs text-muted-foreground">{t("uiProfileEnrichment.someSuggestionsUnavailable")}</p>}
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1.5">{t("uiProfileEnrichment.addTopicManually")}</label>
                    <Select
                      value="none"
                      onValueChange={(topicId) => {
                        if (topicId === "none") return;
                        setAcceptedTopics((current) => new Set(current).add(topicId));
                      }}
                    >
                      <SelectTrigger aria-label={t("uiProfileEnrichment.addTopicManually")}>
                        <Plus className="h-3.5 w-3.5 mr-1.5" /><SelectValue placeholder={t("uiProfileEnrichment.chooseTopic")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none" disabled>{t("uiProfileEnrichment.chooseTopic")}</SelectItem>
                        {topicCatalog.filter((topic) => !acceptedTopics.has(topic.id)).map((topic) => (
                          <SelectItem key={topic.id} value={topic.id}>{topic.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              {/* Territories: AI suggestions plus manual additions */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <MapPin className="h-4 w-4" /> {t("uiProfileEnrichment.suggestedTerritories")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {visibleTerritoryIds.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {visibleTerritoryIds.map((territoryId) => (
                        <Badge
                          key={territoryId}
                          variant={acceptedTerritories.has(territoryId) ? "default" : "outline"}
                          className="cursor-pointer"
                          onClick={() => toggleItem(acceptedTerritories, setAcceptedTerritories, territoryId)}
                        >
                          {acceptedTerritories.has(territoryId) ? <Check className="h-3 w-3 mr-1" /> : <X className="h-3 w-3 mr-1" />}
                          {territoryNamesById.get(territoryId) || territoryId}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {hasUnmatchedTerritories && <p className="text-xs text-muted-foreground">{t("uiProfileEnrichment.someSuggestionsUnavailable")}</p>}
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1.5">{t("uiProfileEnrichment.addTerritoryManually")}</label>
                    <Select
                      value="none"
                      onValueChange={(territoryId) => {
                        if (territoryId === "none") return;
                        setAcceptedTerritories((current) => new Set(current).add(territoryId));
                      }}
                    >
                      <SelectTrigger aria-label={t("uiProfileEnrichment.addTerritoryManually")}>
                        <Plus className="h-3.5 w-3.5 mr-1.5" /><SelectValue placeholder={t("uiProfileEnrichment.chooseTerritory")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none" disabled>{t("uiProfileEnrichment.chooseTerritory")}</SelectItem>
                        {territoryCatalog.filter((territory) => !acceptedTerritories.has(territory.id)).map((territory) => (
                          <SelectItem key={territory.id} value={territory.id}>{territory.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              {/* Organizations detected */}
              {result.detectedOrganizations.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Building2 className="h-4 w-4" /> {t("uiProfileEnrichment.organizationsDetected")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {result.detectedOrganizations.map((org, i) => (
                      <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-muted/50">
                        <div>
                          <p className="text-sm font-medium">{org.name}</p>
                          <p className="text-xs text-muted-foreground">{org.role} · {org.type}{org.isCurrent ? ` ${t("uiProfileEnrichment.current")}` : ""}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate("/onboarding/organization")}
                        >
                          {t("uiProfileEnrichment.createProfile")}
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Quests */}
              {(result.suggestedCompletedQuests.length > 0 || result.suggestedOpenQuests.length > 0) && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Target className="h-4 w-4" /> {t("uiProfileEnrichment.suggestedQuests")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {result.suggestedCompletedQuests.map((q, i) => (
                      <div key={`c-${i}`} className="p-2 rounded-lg bg-muted/50">
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant="secondary" className="text-xs">{t("uiProfileEnrichment.past")}</Badge>
                          <span className="text-sm font-medium">{q.title}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">{q.description}</p>
                      </div>
                    ))}
                    {result.suggestedOpenQuests.map((q, i) => (
                      <div key={`o-${i}`} className="p-2 rounded-lg bg-primary/5 border border-primary/20">
                        <div className="flex items-center gap-2 mb-1">
                          <Badge className="text-xs">{t("uiProfileEnrichment.open")}</Badge>
                          <span className="text-sm font-medium">{q.title}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">{q.description}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Apply */}
              <div className="flex items-center justify-between pt-4 border-t border-border">
                <Button variant="ghost" onClick={() => setStep("input")}>
                  {t("uiProfileEnrichment.backToInputs")}
                </Button>
                <Button onClick={handleApply} disabled={loading}>
                  {loading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}
                  {t("uiProfileEnrichment.applyToProfile")}
                </Button>
              </div>
            </motion.div>
          )}

          {/* ─── DONE ─── */}
          {step === "done" && (
            <motion.div
              key="done"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center space-y-6 py-12"
            >
              <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-success/20 mx-auto">
                <Check className="h-8 w-8 text-success-foreground" />
              </div>
              <div>
                <h2 className="text-2xl font-display font-bold mb-2">{t("uiProfileEnrichment.yourVitrineIsGrowing")}</h2>
                <p className="text-muted-foreground">
                  {t("uiProfileEnrichment.profileEnhancedYouCanAlwaysRefine")}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button onClick={() => navigate(`/users/${user?.id}`)}>
                  {t("uiProfileEnrichment.viewMyProfile")}
                </Button>
                <Button variant="outline" onClick={() => navigate("/home")}>
                  {t("uiProfileEnrichment.backToHome")}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </PageShell>
  );
}
