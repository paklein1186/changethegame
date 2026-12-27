import i18n from "@/i18n/config";
import { useTranslation } from "react-i18next";
import { useState, useCallback, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  UserPlus, Loader2, ArrowRight, ArrowLeft,
  Rocket, Users, BookOpen, Briefcase, Compass,
  Palette, Shield, Blend, Sparkles, Check,
  Link2, Building2, X, UserCheck, UsersRound,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FrenchTextOverlay } from "@/components/onboarding/FrenchTextOverlay";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import {
  HOUSE_DEFINITIONS,
  type UniverseMode,
  getHouseLabel,
  getHouseIcon,
} from "@/lib/universeMapping";
import { searchPattern } from "@/lib/searchText";
import { nameFromSiteAddress } from "@/lib/siteReading";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actionLabel?: string;
  /** If true, skip onboarding steps and go straight to signup */
  quickSignup?: boolean;
  /** If true, don't navigate after signup (let the parent page handle it) */
  skipPostSignupNavigation?: boolean;
}

type Step = "goal" | "persona" | "interests" | "connect" | "signup" | "login";

const STEPS_ORDER: Step[] = ["goal", "persona", "interests", "connect", "signup"];
const QUICK_STEPS: Step[] = ["signup"];
const STEP_LABELS = ["Goal", "World", "Topics", "Connect", "Account"];

const GOALS = [
  { key: "create", get label() { return i18n.t("uiGuestOnboardingAssistant.launchAProject"); }, icon: Rocket, get desc() { return i18n.t("uiGuestOnboardingAssistant.startAQuestMissionOrCreation"); } },
  { key: "collaborate", get label() { return i18n.t("uiGuestOnboardingAssistant.findMyPeople"); }, icon: Users, get desc() { return i18n.t("uiGuestOnboardingAssistant.joinAGuildOrCircle"); } },
  { key: "learn", get label() { return i18n.t("uiGuestOnboardingAssistant.learnGrow"); }, icon: BookOpen, get desc() { return i18n.t("uiGuestOnboardingAssistant.takeCoursesAttendEvents"); } },
  { key: "offer", get label() { return i18n.t("uiGuestOnboardingAssistant.offerMySkills"); }, icon: Briefcase, get desc() { return i18n.t("uiGuestOnboardingAssistant.publishServicesOrSessions"); } },
  { key: "explore", get label() { return i18n.t("uiGuestOnboardingAssistant.justBrowsing"); }, icon: Compass, get desc() { return i18n.t("uiGuestOnboardingAssistant.seeWhatSPossibleFirst"); } },
];

const PERSONAS = [
  { key: "creative", get label() { return i18n.t("uiGuestOnboardingAssistant.creator"); }, icon: Palette, get desc() { return i18n.t("uiGuestOnboardingAssistant.artistDesignerWriterPerformer"); }, color: "text-purple-500", bg: "bg-purple-500/10 border-purple-500/20" },
  { key: "impact", get label() { return i18n.t("uiGuestOnboardingAssistant.impactBuilder"); }, icon: Shield, get desc() { return i18n.t("uiGuestOnboardingAssistant.consultantFacilitatorEcosystemBuilder"); }, color: "text-success-foreground", bg: "bg-success/10 border-success/20" },
  { key: "hybrid", get label() { return i18n.t("uiGuestOnboardingAssistant.both"); }, icon: Blend, get desc() { return i18n.t("uiGuestOnboardingAssistant.creativeMeetsStrategic"); }, color: "text-warning-foreground", bg: "bg-warning/10 border-warning/20" },
  { key: "org_rep", get label() { return i18n.t("uiGuestOnboardingAssistant.organizationRepresentative"); }, icon: Building2, get desc() { return i18n.t("uiGuestOnboardingAssistant.companyInstitutionFoundationOrNgo"); }, color: "text-blue-500", bg: "bg-blue-500/10 border-blue-500/20" },
];

interface TopicItem {
  id: string;
  label: string;
  icon: string;
  type: "house" | "topic";
}

interface ScrapedOrg {
  name: string | null;
  description: string | null;
  logo: string | null;
  sector: string | null;
  url: string;
}

interface SuggestedGuild {
  id: string;
  name: string;
  logo_url: string | null;
  description: string | null;
  member_count: number;
}

interface SuggestedUser {
  id: string;
  display_name: string;
  avatar_url: string | null;
  headline: string | null;
}

function getUniverseForPersona(persona: string | null): UniverseMode {
  if (persona === "creative") return "creative";
  if (persona === "impact") return "impact";
  return "both";
}

export function GuestOnboardingAssistant({ open, onOpenChange, actionLabel = "perform this action", quickSignup = false, skipPostSignupNavigation = false }: Props) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  // Track dismissal so auto-trigger doesn't fire again in the same session
  const handleOpenChange = useCallback((newOpen: boolean) => {
    if (!newOpen) {
      localStorage.setItem("guestAssistantDismissed", Date.now().toString());
    }
    onOpenChange(newOpen);
  }, [onOpenChange]);
  const { signUp, signIn } = useAuth();
  const { toast } = useToast();

  const activeSteps = quickSignup ? QUICK_STEPS : STEPS_ORDER;
  const activeLabels = quickSignup ? ["Account"] : STEP_LABELS;
  const [step, setStep] = useState<Step>(quickSignup ? "signup" : "goal");

  // Reset step when dialog opens or mode changes
  useEffect(() => {
    if (open) {
      setStep(quickSignup ? "signup" : "goal");
    }
  }, [open, quickSignup]);
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null);
  const [selectedPersona, setSelectedPersona] = useState<string | null>(null);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  // Dynamic topics from DB + Houses
  const [topicItems, setTopicItems] = useState<TopicItem[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(false);

  // Connect step
  const [orgUrl, setOrgUrl] = useState("");
  const [scraping, setScraping] = useState(false);
  const [scrapedOrg, setScrapedOrg] = useState<ScrapedOrg | null>(null);
  const [suggestedGuilds, setSuggestedGuilds] = useState<SuggestedGuild[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<SuggestedUser[]>([]);
  const [selectedGuildIds, setSelectedGuildIds] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  // Signup form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [signingUp, setSigningUp] = useState(false);
  // When true, the user wants to skip the long onboarding wizard and stay
  // on the page they came from. The full onboarding is then surfaced via a
  // dismissable banner once they're logged in.
  const [skipPersonalization, setSkipPersonalization] = useState(false);
  // Login form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const redirectParam = `?redirect=${encodeURIComponent(location.pathname + location.search)}`;

  const stepIndex = activeSteps.indexOf(step);
  const totalSteps = activeSteps.length;
  const universe = getUniverseForPersona(selectedPersona);

  // Fetch topics when persona changes
  useEffect(() => {
    if (quickSignup) return; // skip topic fetching in quick mode
    if (!selectedPersona) return;
    setLoadingTopics(true);
    setSelectedInterests([]);

    // Fetch all DB topics (now includes both impact and creative universe_type)
    supabase
      .from("topics")
      .select("id, name, slug, universe_type")
      .eq("is_deleted", false)
      .order("name")
      .limit(50)
      .then(({ data }) => {
        const items: TopicItem[] = [];
        if (data) {
          data.forEach((t: any) => {
            const isCreative = t.universe_type === "creative";
            const showForUniverse =
              universe === "both" ||
              (universe === "creative" && isCreative) ||
              (universe === "impact" && !isCreative);
            if (!showForUniverse) return;

            const slug = t.slug;
            const houseDef = slug ? HOUSE_DEFINITIONS[slug] : null;
            items.push({
              id: `topic:${t.id}`,
              label: houseDef ? getHouseLabel(slug, universe) : t.name,
              icon: houseDef ? houseDef.icon : "📌",
              type: isCreative ? "house" : "topic",
            });
          });
        }
        setTopicItems(items);
        setLoadingTopics(false);
      });
  }, [selectedPersona, universe]);

  const goNext = useCallback(() => {
    const idx = activeSteps.indexOf(step);
    if (idx < activeSteps.length - 1) setStep(activeSteps[idx + 1]);
  }, [step, activeSteps]);

  const goBack = useCallback(() => {
    const idx = activeSteps.indexOf(step);
    if (idx > 0) setStep(activeSteps[idx - 1]);
  }, [step, activeSteps]);

  const toggleInterest = (id: string) => {
    setSelectedInterests((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : prev.length < 7 ? [...prev, id] : prev
    );
  };

  const toggleGuild = (id: string) => {
    setSelectedGuildIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const toggleUser = (id: string) => {
    setSelectedUserIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  // Scrape org URL and fetch suggestions
  const handleScrapeOrg = async () => {
    let url = orgUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;

    setScraping(true);
    setScrapedOrg(null);
    setSuggestedGuilds([]);
    setSuggestedUsers([]);

    try {
      // Un visiteur n'a pas de compte : la plateforme ne lit pas son site (PA, 2026-12-14, scrape-entity exige un
      // compte). Le nom se tire de l'adresse, pour chercher des communautés proches ; l'adresse reste dans le
      // contexte du parcours (org_url), comme avant.
      const derived = nameFromSiteAddress(url);
      if (!derived) throw new Error("invalid_url");
      const clean: ScrapedOrg = { name: derived, description: null, logo: null, sector: null, url };
      setScrapedOrg(clean);

      const [guildsRes, usersRes] = await Promise.all([
        clean?.name
          ? supabase
              .from("guilds")
              .select("id, name, logo_url, description")
              .eq("is_deleted", false)
              .eq("is_draft", false)
              .filter("name", "imatch", searchPattern((clean.name || "").split(/\s+/)[0]))
              .limit(5)
          : Promise.resolve({ data: [] }),
        clean?.sector
          ? supabase
              .from("profiles_public")
              .select("user_id, name, avatar_url, headline")
              .filter("headline", "imatch", searchPattern(clean.sector.split(/\s+/)[0]))
              .eq("has_completed_onboarding", true)
              .limit(6)
          : Promise.resolve({ data: [] }),
      ]);

      const guildData = guildsRes.data || [];
      if (guildData.length > 0) {
        const guildIds = guildData.map((g: any) => g.id);
        const { data: memberCounts } = await supabase
          .from("guild_members")
          .select("guild_id", { count: "exact", head: false })
          .in("guild_id", guildIds);

        const countMap: Record<string, number> = {};
        (memberCounts || []).forEach((m: any) => {
          countMap[m.guild_id] = (countMap[m.guild_id] || 0) + 1;
        });

        setSuggestedGuilds(
          guildData.map((g: any) => ({
            id: g.id, name: g.name, logo_url: g.logo_url, description: g.description,
            member_count: countMap[g.id] || 0,
          }))
        );
      }

      setSuggestedUsers(
        (usersRes.data || []).map((u: any) => ({
          id: u.user_id, display_name: u.name, avatar_url: u.avatar_url, headline: u.headline,
        }))
      );
    } catch (err) {
      console.error("Scrape error:", err);
      toast({ title: t("uiGuestOnboardingAssistant.couldNotAnalyzeUrl"), description: t("uiGuestOnboardingAssistant.checkTheUrlAndTryAgain"), variant: "destructive" });
    } finally {
      setScraping(false);
    }
  };

  const clearOrg = () => {
    setOrgUrl("");
    setScrapedOrg(null);
    setSuggestedGuilds([]);
    setSuggestedUsers([]);
    setSelectedGuildIds([]);
    setSelectedUserIds([]);
  };

  const [signupError, setSignupError] = useState<string | null>(null);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError(null);
    if (!name.trim() || !email.trim() || !password) return;
    if (password !== confirmPassword) {
      toast({ title: t("uiGuestOnboardingAssistant.passwordsDonTMatch"), variant: "destructive" });
      return;
    }
    if (password.length < 6) {
      toast({ title: t("uiGuestOnboardingAssistant.passwordMustBeAtLeast6"), variant: "destructive" });
      return;
    }
    setSigningUp(true);

    // No pre-check on the address: sign-up itself reports an existing account. (A lookup function
    // returning a list made every address look taken, and it let anyone test which addresses have an account.)
    const roleMap: Record<string, string> = { creative: "GAMECHANGER", impact: "GAMECHANGER", hybrid: "BOTH", org_rep: "ECOSYSTEM_BUILDER" };
    const role = roleMap[selectedPersona || ""] || "GAMECHANGER";
    const { error } = await signUp(email.trim(), password, name.trim(), role);
    setSigningUp(false);
    if (error) {
      if (/already (registered|exists)|user_already_exists/i.test(error)) {
        setSignupError("This email is already registered. Please use a different one or log in.");
        toast({ title: t("uiGuestOnboardingAssistant.emailAlreadyInUse"), description: t("uiGuestOnboardingAssistant.tryADifferentEmailAddressOr"), variant: "destructive" });
      } else {
        setSignupError(error);
        toast({ title: t("uiGuestOnboardingAssistant.signupFailed"), description: error, variant: "destructive" });
      }
    } else {
      setSignupError(null);
      // Resolve interest labels and keep raw IDs for persistence
      const interestLabels = selectedInterests.map((id) => {
        const item = topicItems.find((t) => t.id === id);
        return item?.label ?? id;
      });

      // All interests now use "topic:<uuid>" format (both Houses and Topics are DB rows)
      const topicIds = selectedInterests
        .filter((id) => id.startsWith("topic:"))
        .map((id) => id.replace("topic:", ""));

      const personaMap: Record<string, string> = { creative: "CREATIVE", impact: "IMPACT", hybrid: "HYBRID", org_rep: "IMPACT" };
      const mappedPersona = personaMap[selectedPersona || ""] || "IMPACT";

      const ctx = {
        persona: selectedPersona === "org_rep" ? "impact" : selectedPersona,
        interests: interestLabels,
        interest_topic_ids: topicIds,
        goals: selectedGoal ? [selectedGoal] : [],
        suggested_role: role,
        org: scrapedOrg ? { name: scrapedOrg.name, url: scrapedOrg.url, sector: scrapedOrg.sector, logo: scrapedOrg.logo } : null,
        is_org_rep: selectedPersona === "org_rep",
        preselected_guild_ids: selectedGuildIds,
        preselected_follow_user_ids: selectedUserIds,
        show_post_signup_wizard: false,
        org_url: orgUrl || null,
      };
      localStorage.setItem("guestOnboardingContext", JSON.stringify(ctx));
      // Clear dismissal flag so post-signup flows work
      localStorage.removeItem("guestAssistantDismissed");

      // Persist persona + topics to the profile immediately after signup
      // (use a short delay to allow auth trigger to create the profile row)
      setTimeout(async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          const uid = session?.user?.id;
          if (uid) {
            const profileUpdate: Record<string, any> = {
              persona_type: mappedPersona,
              persona_source: "guest_onboarding",
            };
            if (skipPersonalization) {
              // Mark onboarding as completed so RequireAuth lets the user through,
              // but flag it as "skipped" so we can show the reminder banner.
              profileUpdate.has_completed_onboarding = true;
              profileUpdate.onboarding_skipped = true;
            }
            await supabase.from("profiles").update(profileUpdate as any).eq("user_id", uid);

            if (topicIds.length > 0) {
              const topicRows = topicIds.map((tid: string) => ({ user_id: uid, topic_id: tid }));
              await supabase.from("user_topics").upsert(topicRows, { onConflict: "user_id,topic_id", ignoreDuplicates: true });
            }
          }
        } catch (e) {
          console.error("Post-signup persist error:", e);
        }
      }, 1500);

      handleOpenChange(false);
      if (!skipPostSignupNavigation) {
        if (skipPersonalization) {
          // Stay on the current page — they came here from a quest/profile/entity
          // and just want to keep reading/interacting. The reminder banner will
          // nudge them to complete onboarding later.
          toast({
            title: t("uiGuestOnboardingAssistant.welcomeAboard"),
            description: t("uiGuestOnboardingAssistant.youCanCompleteYourProfileAnytime"),
          });
        } else {
          // Navigate to onboarding wizard
          navigate("/onboarding");
        }
      }
      // If skipPostSignupNavigation is true, the parent page handles the post-signup flow
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!loginEmail.trim() || !loginPassword) return;
    setLoggingIn(true);
    const { error } = await signIn(loginEmail.trim(), loginPassword);
    setLoggingIn(false);
    if (error) {
      setLoginError(error);
      toast({ title: t("uiGuestOnboardingAssistant.loginFailed"), description: error, variant: "destructive" });
    } else {
      handleOpenChange(false);
      toast({ title: t("uiGuestOnboardingAssistant.welcomeBack") });
    }
  };

  const canProceed =
    (step === "goal" && !!selectedGoal) ||
    (step === "persona" && !!selectedPersona) ||
    step === "interests" ||
    step === "connect" ||
    step === "signup" ||
    step === "login";

  const motionProps = {
    initial: { opacity: 0, x: 30 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -30 },
    transition: { duration: 0.2 },
  };

  // Section heading for interests based on universe
  const interestsHeading =
    universe === "creative"
      ? "Choose your creative houses"
      : universe === "impact"
        ? "What topics interest you?"
        : "Pick your topics & houses";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden max-h-[85vh]">
        <FrenchTextOverlay>
        {/* Header */}
        <div className="p-4 pb-3 border-b bg-gradient-to-r from-primary/5 to-accent/5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <p className="font-display font-semibold text-sm">{quickSignup ? t("uiGuestOnboardingAssistant.quickSignup") : t("uiGuestOnboardingAssistant.getStarted")}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("uiGuestOnboardingAssistant.step")} {stepIndex + 1} of {totalSteps}
            </p>
          </div>
          <div className="flex gap-1.5">
            {activeLabels.map((label, i) => (
              <div key={label} className="flex-1 flex flex-col gap-1">
                <div className={`h-1 rounded-full transition-colors duration-300 ${i <= stepIndex ? "bg-primary" : "bg-muted"}`} />
                <span className={`text-[11px] ${i <= stepIndex ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <ScrollArea className="max-h-[60vh]">
          <AnimatePresence mode="wait">
            {/* ─── Step 1: Goal ─── */}
            {step === "goal" && (
              <motion.div key="goal" {...motionProps} className="p-5">
                <h2 className="font-display font-semibold text-base mb-1">{t("uiGuestOnboardingAssistant.whatBringsYouHere")}</h2>
                <p className="text-xs text-muted-foreground mb-4">{t("uiGuestOnboardingAssistant.pickWhatResonatesMostYouCan")}</p>
                <div className="space-y-2">
                  {GOALS.map((g) => {
                    const Icon = g.icon;
                    const selected = selectedGoal === g.key;
                    return (
                      <button
                        key={g.key}
                        onClick={() => setSelectedGoal(g.key)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-left ${
                          selected ? "border-primary bg-primary/5 shadow-sm" : "border-border hover:border-primary/30 hover:bg-muted/50"
                        }`}
                      >
                        <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                          selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                        }`}>
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{g.label}</p>
                          <p className="text-xs text-muted-foreground">{g.desc}</p>
                        </div>
                        {selected && <Check className="h-4 w-4 text-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* ─── Step 2: Persona ─── */}
            {step === "persona" && (
              <motion.div key="persona" {...motionProps} className="p-5">
                <h2 className="font-display font-semibold text-base mb-1">{t("uiGuestOnboardingAssistant.whichWorldFitsYou")}</h2>
                <p className="text-xs text-muted-foreground mb-4">{t("uiGuestOnboardingAssistant.thisShapesYourVocabularyExperienceChangeable")}</p>
                <div className="space-y-3">
                  {PERSONAS.map((p) => {
                    const Icon = p.icon;
                    const selected = selectedPersona === p.key;
                    return (
                      <button
                        key={p.key}
                        onClick={() => setSelectedPersona(p.key)}
                        className={`w-full flex items-center gap-3 p-4 rounded-xl border transition-all text-left ${
                          selected ? `border-2 ${p.bg} shadow-sm` : "border-border hover:border-primary/30 hover:bg-muted/50"
                        }`}
                      >
                        <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${selected ? p.bg : "bg-muted"}`}>
                          <Icon className={`h-5 w-5 ${selected ? p.color : "text-muted-foreground"}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-semibold ${selected ? p.color : ""}`}>{p.label}</p>
                          <p className="text-xs text-muted-foreground">{p.desc}</p>
                        </div>
                        {selected && <Check className={`h-4 w-4 shrink-0 ${p.color}`} />}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* ─── Step 3: Interests (Dynamic Topics + Houses) ─── */}
            {step === "interests" && (
              <motion.div key="interests" {...motionProps} className="p-5">
                <h2 className="font-display font-semibold text-base mb-1">{interestsHeading}</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  {t("uiGuestOnboardingAssistant.pickUpTo7HelpsUs")} <span className="italic">{t("uiGuestOnboardingAssistant.optional")}</span>
                </p>

                {loadingTopics ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <>
                    {/* Houses section (creative / both) */}
                    {topicItems.some((t) => t.type === "house") && (
                      <div className="mb-4">
                        {universe === "both" && (
                          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                            {t("uiGuestOnboardingAssistant.creativeHouses")}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {topicItems
                            .filter((t) => t.type === "house")
                            .map((t) => {
                              const selected = selectedInterests.includes(t.id);
                              return (
                                <button
                                  key={t.id}
                                  onClick={() => toggleInterest(t.id)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 ${
                                    selected
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : "bg-muted/50 text-muted-foreground border-border hover:border-primary/30 hover:text-foreground"
                                  }`}
                                >
                                  <span>{t.icon}</span>
                                  {t.label}
                                  {selected && <Check className="h-3 w-3 ml-0.5" />}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {/* Topics section (impact / both) */}
                    {topicItems.some((t) => t.type === "topic") && (
                      <div>
                        {universe === "both" && (
                          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                            {t("uiGuestOnboardingAssistant.impactTopics")}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {topicItems
                            .filter((t) => t.type === "topic")
                            .map((t) => {
                              const selected = selectedInterests.includes(t.id);
                              return (
                                <button
                                  key={t.id}
                                  onClick={() => toggleInterest(t.id)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                                    selected
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : "bg-muted/50 text-muted-foreground border-border hover:border-primary/30 hover:text-foreground"
                                  }`}
                                >
                                  {selected && <Check className="inline h-3 w-3 mr-1 -mt-0.5" />}
                                  {t.label}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {selectedInterests.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-3">{selectedInterests.length}/7 selected</p>
                )}
              </motion.div>
            )}

            {/* ─── Step 4: Connect (Org URL) ─── */}
            {step === "connect" && (
              <motion.div key="connect" {...motionProps} className="p-5">
                <h2 className="font-display font-semibold text-base mb-1">{t("uiGuestOnboardingAssistant.yourProjectOrOrganization")}</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  {t("uiGuestOnboardingAssistant.pasteAWebsiteToDiscoverRelevant")} <span className="italic">{t("uiGuestOnboardingAssistant.optional")}</span>
                </p>

                {!scrapedOrg ? (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          value={orgUrl}
                          onChange={(e) => setOrgUrl(e.target.value)}
                          placeholder="https://your-project.com"
                          className="pl-9"
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleScrapeOrg(); } }}
                        />
                      </div>
                      <Button onClick={handleScrapeOrg} disabled={scraping || !orgUrl.trim()} size="default">
                        {scraping ? <Loader2 className="h-4 w-4 animate-spin" /> : t("uiGuestOnboardingAssistant.analyze")}
                      </Button>
                    </div>
                    {scraping && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" /> {t("uiGuestOnboardingAssistant.analyzingWebsite")}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground mt-2">
                      {t("uiGuestOnboardingAssistant.weLlLookForMatchingCommunities")}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Scraped org card */}
                    <div className="flex items-start gap-3 p-3 rounded-xl border border-primary/20 bg-primary/5">
                      {scrapedOrg.logo ? (
                        <img src={scrapedOrg.logo} alt="" className="h-10 w-10 rounded-lg object-cover bg-background shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                      ) : (
                        <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                          <Building2 className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{scrapedOrg.name || t("uiGuestOnboardingAssistant.organization")}</p>
                        {scrapedOrg.sector && (
                          <span className="inline-block text-[11px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full mt-0.5">
                            {scrapedOrg.sector}
                          </span>
                        )}
                        {scrapedOrg.description && (
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{scrapedOrg.description}</p>
                        )}
                      </div>
                      <button onClick={clearOrg} className="text-muted-foreground hover:text-foreground p-1 shrink-0">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Suggested guilds */}
                    {suggestedGuilds.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-foreground mb-2 flex items-center gap-1.5">
                          <UsersRound className="h-3.5 w-3.5" /> {t("uiGuestOnboardingAssistant.communitiesToJoin")}
                        </p>
                        <ScrollArea className="max-h-[120px]">
                          <div className="space-y-1.5">
                            {suggestedGuilds.map((g) => {
                              const selected = selectedGuildIds.includes(g.id);
                              return (
                                <button
                                  key={g.id}
                                  onClick={() => toggleGuild(g.id)}
                                  className={`w-full flex items-center gap-2.5 p-2 rounded-lg border text-left transition-all ${
                                    selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
                                  }`}
                                >
                                  <Avatar className="h-8 w-8 shrink-0">
                                    {g.logo_url && <AvatarImage src={g.logo_url} />}
                                    <AvatarFallback className="text-[11px]">{g.name.slice(0, 2)}</AvatarFallback>
                                  </Avatar>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium truncate">{g.name}</p>
                                    <p className="text-[11px] text-muted-foreground">{g.member_count} {g.member_count === 1 ? "member" : "members"}</p>
                                  </div>
                                  {selected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      </div>
                    )}

                    {/* Suggested users */}
                    {suggestedUsers.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-foreground mb-2 flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5" /> {t("uiGuestOnboardingAssistant.peopleToFollow")}
                        </p>
                        <ScrollArea className="max-h-[120px]">
                          <div className="space-y-1.5">
                            {suggestedUsers.map((u) => {
                              const selected = selectedUserIds.includes(u.id);
                              return (
                                <button
                                  key={u.id}
                                  onClick={() => toggleUser(u.id)}
                                  className={`w-full flex items-center gap-2.5 p-2 rounded-lg border text-left transition-all ${
                                    selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
                                  }`}
                                >
                                  <Avatar className="h-8 w-8 shrink-0">
                                    {u.avatar_url && <AvatarImage src={u.avatar_url} />}
                                    <AvatarFallback className="text-[11px]">{u.display_name?.slice(0, 2)}</AvatarFallback>
                                  </Avatar>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium truncate">{u.display_name}</p>
                                    {u.headline && <p className="text-[11px] text-muted-foreground truncate">{u.headline}</p>}
                                  </div>
                                  {selected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      </div>
                    )}

                    {suggestedGuilds.length === 0 && suggestedUsers.length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-2">
                        {t("uiGuestOnboardingAssistant.noMatchingCommunitiesFoundYetYou")}
                      </p>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {/* ─── Step 5: Signup ─── */}
            {step === "signup" && (
              <motion.div key="signup" {...motionProps} className="p-5">
                <h2 className="font-display font-semibold text-base mb-1">{t("uiGuestOnboardingAssistant.createYourAccount")}</h2>
                <p className="text-xs text-muted-foreground mb-4">{t("uiGuestOnboardingAssistant.oneLastStepThenWeLl")}</p>

                {/* Summary chips */}
                {(selectedGoal || selectedPersona || selectedInterests.length > 0 || scrapedOrg) && (
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {selectedGoal && (
                      <span className="text-[11px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                        🎯 {GOALS.find((g) => g.key === selectedGoal)?.label}
                      </span>
                    )}
                    {selectedPersona && (
                      <span className="text-[11px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                        🌍 {PERSONAS.find((p) => p.key === selectedPersona)?.label}
                      </span>
                    )}
                    {scrapedOrg?.name && (
                      <span className="text-[11px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                        🏢 {scrapedOrg.name}
                      </span>
                    )}
                    {selectedInterests.slice(0, 4).map((id) => {
                      const item = topicItems.find((t) => t.id === id);
                      return (
                        <span key={id} className="text-[11px] bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                          {item?.icon} {item?.label ?? id}
                        </span>
                      );
                    })}
                    {selectedInterests.length > 4 && (
                      <span className="text-[11px] bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        +{selectedInterests.length - 4} more
                      </span>
                    )}
                  </div>
                )}

                <form onSubmit={handleSignup} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="guest-name" className="text-xs">{t("uiGuestOnboardingAssistant.fullName")}</Label>
                    <Input id="guest-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("uiGuestOnboardingAssistant.yourName")} required autoComplete="name" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="guest-email" className="text-xs">{t("uiGuestOnboardingAssistant.email")}</Label>
                    <Input id="guest-email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setSignupError(null); }} placeholder={t("uiGuestOnboardingAssistant.youExampleCom")} required autoComplete="email" className={signupError ? "border-destructive" : ""} />
                    {signupError && <p className="text-[11px] text-destructive">{signupError}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="guest-pw" className="text-xs">{t("uiGuestOnboardingAssistant.password")}</Label>
                      <Input id="guest-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("uiGuestOnboardingAssistant.min6Chars")} required minLength={6} autoComplete="new-password" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="guest-pw2" className="text-xs">{t("uiGuestOnboardingAssistant.confirm")}</Label>
                      <Input id="guest-pw2" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder={t("uiGuestOnboardingAssistant.repeat")} required autoComplete="new-password" />
                    </div>
                  </div>

                  <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer select-none rounded-lg border border-dashed border-border p-2.5 hover:border-primary/40 hover:bg-muted/30 transition-colors">
                    <input
                      type="checkbox"
                      checked={skipPersonalization}
                      onChange={(e) => setSkipPersonalization(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer"
                    />
                    <span className="flex-1 leading-snug">
                      <span className="font-medium text-foreground">{t("uiGuestOnboardingAssistant.skipPersonalizationForNow")}</span>
                      <br />
                      {t("uiGuestOnboardingAssistant.justCreateMyAccountAndTake")}
                    </span>
                  </label>

                  <Button type="submit" className="w-full" disabled={signingUp}>
                    {signingUp ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
                    {skipPersonalization ? t("uiGuestOnboardingAssistant.createAccountContinue") : t("uiGuestOnboardingAssistant.createAccount")}
                  </Button>
                </form>

                <p className="text-center text-xs text-muted-foreground mt-4">
                  {t("uiGuestOnboardingAssistant.alreadyHaveAnAccount")}{" "}
                  <button onClick={() => setStep("login")} className="text-primary font-medium hover:underline">
                    {t("uiGuestOnboardingAssistant.logIn")}
                  </button>
                </p>
              </motion.div>
            )}

            {/* ─── Login Step ─── */}
            {step === "login" && (
              <motion.div key="login" {...motionProps} className="p-5">
                <h2 className="font-display font-semibold text-base mb-1">{t("uiGuestOnboardingAssistant.welcomeBack2")}</h2>
                <p className="text-xs text-muted-foreground mb-4">{t("uiGuestOnboardingAssistant.logInToContinueWithYour")}</p>

                <form onSubmit={handleLogin} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email" className="text-xs">{t("uiGuestOnboardingAssistant.email")}</Label>
                    <Input id="login-email" type="email" value={loginEmail} onChange={(e) => { setLoginEmail(e.target.value); setLoginError(null); }} placeholder={t("uiGuestOnboardingAssistant.youExampleCom")} required autoComplete="email" className={loginError ? "border-destructive" : ""} />
                    {loginError && <p className="text-[11px] text-destructive">{loginError}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-pw" className="text-xs">{t("uiGuestOnboardingAssistant.password")}</Label>
                    <Input id="login-pw" type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder={t("uiGuestOnboardingAssistant.yourPassword")} required autoComplete="current-password" />
                  </div>

                  <Button type="submit" className="w-full" disabled={loggingIn}>
                    {loggingIn ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                    {t("uiGuestOnboardingAssistant.logIn")}
                  </Button>
                </form>

                <p className="text-center text-xs text-muted-foreground mt-4">
                  {t("uiGuestOnboardingAssistant.donTHaveAnAccount")}{" "}
                  <button onClick={() => setStep("signup")} className="text-primary font-medium hover:underline">
                    {t("uiGuestOnboardingAssistant.signUp")}
                  </button>
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </ScrollArea>

        {/* Footer nav */}
        <div className="p-3 border-t flex items-center justify-between">
          {stepIndex > 0 && step !== "login" ? (
            <Button variant="ghost" size="sm" onClick={goBack}>
              <ArrowLeft className="h-3.5 w-3.5 mr-1" /> {t("uiGuestOnboardingAssistant.back")}
            </Button>
          ) : step === "login" ? (
            <Button variant="ghost" size="sm" onClick={() => setStep("signup")}>
              <ArrowLeft className="h-3.5 w-3.5 mr-1" /> {t("uiGuestOnboardingAssistant.back")}
            </Button>
          ) : (
            <div />
          )}
          {step !== "signup" && step !== "login" && (
            <Button size="sm" onClick={goNext} disabled={!canProceed}>
              {step === "connect" ? t("uiGuestOnboardingAssistant.createAccount") : t("uiGuestOnboardingAssistant.continue")} <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          )}
        </div>
        </FrenchTextOverlay>
      </DialogContent>
    </Dialog>
  );
}
