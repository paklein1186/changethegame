import { MotionConfig } from "framer-motion";
import { shouldRetryQuery } from "@/lib/queryRetry";
import { JOURNEYS_HREF } from "@/lib/journeys";

import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, useParams, Navigate } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { CurrentUserProvider } from "@/hooks/useCurrentUser";
import { NotificationProvider } from "@/hooks/useNotifications";
import { PersonaThemeProvider } from "@/components/PersonaThemeProvider";
import { ThemeProvider } from "next-themes";
import { ChatBubbleProvider } from "@/components/chat/ChatBubbleContext";
import { ChatBubbleOverlay } from "@/components/chat/ChatBubbleOverlay";
import { PiPanelProvider } from "@/components/pi/PiPanelProvider";
import { PiPanel } from "@/components/pi/PiPanel";
import { PiDesktopPanel } from "@/components/pi/PiDesktopPanel";
import { PiFloatingButton } from "@/components/pi/PiFloatingButton";
import { GuestBauhausShape } from "@/components/GuestBauhausShape";
import { BugReportBubble } from "@/components/BugReportBubble";
import { HarvestWindowBanner } from "@/components/ctg/HarvestWindowBanner";
import { GameArrivalCard } from "@/components/ctg/GameArrivalCard";
import { RequireAuth, RedirectIfAuthed } from "@/components/AuthGuard";
import Index from "./pages/Index";
import OnboardingStart from "./pages/OnboardingStart";
import InitiativeStart from "./pages/InitiativeStart";
import InitiativeFinish from "./pages/InitiativeFinish";
import SkillsStart from "./pages/SkillsStart";
import SkillsFinish from "./pages/SkillsFinish";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import ExploreHub from "./pages/ExploreHub";
import WorkHub from "./pages/WorkHub";
import FeedHub from "./pages/FeedHub";
import NetworkHub from "./pages/NetworkHub";
import MeHub from "./pages/MeHub";
import GuildDetail from "./pages/GuildDetail";
import GuildSettings from "./pages/GuildSettings";
import QuestDetail from "./pages/QuestDetail";
import QuestSettings from "./pages/QuestSettings";
import UserProfile from "./pages/UserProfile";
import ProfileEdit from "./pages/ProfileEdit";
import NotificationsCenter from "./pages/NotificationsCenter";
import { lazy, Suspense, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import AdminLayout from "./components/AdminLayout";

const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminPeople = lazy(() => import("./pages/admin/AdminPeople"));
const AdminModeration = lazy(() => import("./pages/admin/AdminModeration"));
const AdminTerritoriesTopics = lazy(() => import("./pages/admin/AdminTerritoriesTopics"));
const AdminTreasuryCtg = lazy(() => import("./pages/admin/AdminTreasuryCtg"));
const AdminCommunications = lazy(() => import("./pages/admin/AdminCommunications"));
const AdminLegacyRedirect = lazy(() => import("./components/admin/AdminLegacyRedirect"));
const AdminCommunityGuilds = lazy(() => import("./pages/admin/AdminCommunityGuilds"));
const AdminOrganizations = lazy(() => import("./pages/admin/AdminOrganizations"));
const AdminContentQuests = lazy(() => import("./pages/admin/AdminContentQuests"));
const AdminContentServices = lazy(() => import("./pages/admin/AdminContentServices"));
const AdminEconomyBookings = lazy(() => import("./pages/admin/AdminEconomyBookings"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminCommissions = lazy(() => import("./pages/admin/AdminCommissions"));
const AdminEconomyXp = lazy(() => import("./pages/admin/AdminEconomyXp"));
const AdminEconomyAgentBilling = lazy(() => import("./pages/admin/AdminEconomyAgentBilling"));
const AdminSystemGovernance = lazy(() => import("./pages/admin/AdminSystemGovernance"));
const AdminStewardship = lazy(() => import("./pages/admin/AdminStewardship"));
const AdminSystemAudit = lazy(() => import("./pages/admin/AdminSystemAudit"));
const AdminFeatureToggles = lazy(() => import("./pages/admin/AdminFeatureToggles"));
const AdminTerritoryGame = lazy(() => import("./pages/admin/AdminTerritoryGame"));
const AdminSuperMode = lazy(() => import("./pages/admin/AdminSuperMode"));
const AdminFeatureSuggestions = lazy(() => import("./pages/admin/AdminFeatureSuggestions"));
const AdminDistributionConcerns = lazy(() => import("./pages/admin/AdminDistributionConcerns"));
import AchievementDetail from "./pages/AchievementDetail";
import PodLegacyRedirect from "./components/PodLegacyRedirect";
import ServiceDetail from "./pages/ServiceDetail";
import BookingDetail from "./pages/BookingDetail";
import NeedResponse from "./pages/NeedResponse";
import CallRoom from "./pages/CallRoom";
import RitualCallRoom from "./pages/RitualCallRoom";
import CompanyDetail from "./pages/CompanyDetail";
import CompanySettings from "./pages/CompanySettings";
import TopicHouse from "./pages/TopicHouse";
import BuyXpPage from "./pages/BuyXpPage";
import CreditShopPage from "./pages/CreditShopPage";
import PlansPage from "./pages/PlansPage";
import SettingsPage from "./pages/SettingsPage";
import NotFound from "./pages/NotFound";
import ShareRedirect from "./pages/ShareRedirect";
import OAuthConsent from "./pages/OAuthConsent";
import PortalAuth from "./pages/PortalAuth";
import JoinGuild from "./pages/JoinGuild";
import IntegrationReview from "./pages/IntegrationReview";

import MyCompanies from "./pages/MyCompanies";
import SearchPage from "./pages/SearchPage";
import ErrorPage from "./pages/ErrorPage";
import CourseDetail from "./pages/CourseDetail";
import CourseCreate from "./pages/CourseCreate";
import LessonView from "./pages/LessonView";
import ExploreUsers from "./pages/ExploreUsers";
import ExploreHouses from "./pages/ExploreHouses";
import QuestCreate from "./pages/QuestCreate";
import ServiceCreate from "./pages/ServiceCreate";
import StructureNeedDetail from "./pages/StructureNeedDetail";
import MyFollowing from "./pages/MyFollowing";
import AboutHub from "./pages/AboutHub";
import AboutLegacyRedirect from "./components/AboutLegacyRedirect";
import EconomyLegacyRedirect from "./components/EconomyLegacyRedirect";

import QuestsInfoPage from "./pages/QuestsInfoPage";
import GuildsInfoPage from "./pages/GuildsInfoPage";
import CompaniesInfoPage from "./pages/CompaniesInfoPage";
import PeopleInfoPage from "./pages/PeopleInfoPage";
import TerritoriesHousesPage from "./pages/TerritoriesHousesPage";
import CreateQuestInfoPage from "./pages/CreateQuestInfoPage";
import ServiceInfoPage from "./pages/ServiceInfoPage";
import CreateGuildInfoPage from "./pages/CreateGuildInfoPage";
import CreateCompanyInfoPage from "./pages/CreateCompanyInfoPage";
import CoursesInfoPage from "./pages/CoursesInfoPage";
import AIInfoPage from "./pages/AIInfoPage";
import TerritoryAgentsInfoPage from "./pages/TerritoryAgentsInfoPage";
import BugReportingPage from "./pages/BugReportingPage";
import EcosystemHub from "./pages/EcosystemHub";
import LegalHub from "./pages/LegalHub";
import ContactPage from "./pages/ContactPage";
import LegalLegacyRedirect from "./components/LegalLegacyRedirect";
import AboutDocumentTitle from "./components/AboutDocumentTitle";
import HomeLanding from "./pages/HomeLanding";
import MetaHome from "./pages/MetaHome";
import IntegrateNetwork from "./pages/IntegrateNetwork";
import OrganizationsLanding from "./pages/OrganizationsLanding";
import OrganizationNextSteps from "./pages/OrganizationNextSteps";
import ProfileEnrichment from "./pages/ProfileEnrichment";
import SharesPage from "./pages/SharesPage";
import GuidesPage from "./pages/GuidesPage";
import TerritoryDetail from "./pages/TerritoryPortal";
import CreateBioregion from "./pages/CreateBioregion";
import TerritoriesHome from "./pages/TerritoriesHome";
import InboxPage from "./pages/InboxPage";
import EventDetail from "./pages/EventDetail";
import EventEdit from "./pages/EventEdit";
import EventSettings from "./pages/EventSettings";
import AgentsMarketplace from "./pages/AgentsMarketplace";
import AgentDetail from "./pages/AgentDetail";
import WebhookSpecPage from "./pages/WebhookSpecPage";
import MyAgents from "./pages/MyAgents";
import DocumentRedirect from "./pages/DocumentRedirect";
import ExternalResourceRedirect from "./pages/ExternalResourceRedirect";
import PublicWebsite from "./pages/PublicWebsite";
import PublicBooking from "./pages/PublicBooking";
import NaturalSystemPage from "./pages/NaturalSystemPage";
import { methodologiesPageRedirect, opportunitiesPageRedirect } from "@/lib/exploreTabs";
import { jobsLegacyRedirect } from "@/lib/structureNeeds";
const PlaceExplorer = lazy(() => import("./pages/PlaceExplorer"));
const OpportunityMap = lazy(() => import("./pages/OpportunityMap"));
const MethodologyDetail = lazy(() => import("./pages/MethodologyDetail"));
const DemoFeveMap = lazy(() => import("./pages/DemoFeveMap"));
const DemoFeveMatchmaker = lazy(() => import("./pages/DemoFeveMatchmaker"));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetryQuery } } });

/**
 * When the signed-in account changes (sign-out, sign-in as someone else, in this tab or another one),
 * drop every cached query: many keys do not carry the user id, and a list cached for the previous
 * account would otherwise be shown to the next one until it goes stale. Token refreshes keep the cache.
 */
function ResetCacheOnAccountChange(): null {
  useEffect(() => {
    let lastUserId: string | null | undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user?.id ?? null;
      if (lastUserId !== undefined && userId !== lastUserId) {
        // Outside the auth callback, as Supabase recommends.
        setTimeout(() => { void queryClient.resetQueries(); }, 0);
      }
      lastUserId = userId;
    });
    return () => subscription.unsubscribe();
  }, []);
  return null;
}

function ScrollToTop(): null {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** Ancienne page d'édition (données fictives) : les réglages de la guilde l'ont remplacée. */
function GuildEditRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/guilds/${id}/settings`} replace />;
}

/** Ancienne page « Opportunités » (services, emplois, missions, formations mêlés) : Explorer › Besoins (PA, 2026-12-14). */
function OpportunitiesRedirect() {
  const { search } = useLocation();
  return <Navigate to={opportunitiesPageRedirect(search)} replace />;
}

/** L'ancienne page des méthodologies : Explorer › Méthodologies, avec ses paramètres (?nouvelle=1, ?structure=…). */
function MethodologiesRedirect() {
  const { search } = useLocation();
  return <Navigate to={methodologiesPageRedirect(search)} replace />;
}

/** Ancien tableau des offres d'emploi : ce sont des besoins sans quête (PA, 2026-12-14), dans Explorer › Besoins. */
function JobsRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={`${jobsLegacyRedirect(pathname, search)}${hash}`} replace />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    {/* Les animations suivent le réglage « réduire les animations » du système (audit UX du 28/12). */}
    <MotionConfig reducedMotion="user">
    <ResetCacheOnAccountChange />
    <ThemeProvider attribute="class" defaultTheme="system" storageKey="ctg-theme" enableSystem>
    <TooltipProvider>
      <AuthProvider>
        <CurrentUserProvider>
          <NotificationProvider currentUserId="">{/* userId resolved from auth session inside provider */}
            <PersonaThemeProvider>
            <ChatBubbleProvider>
            <PiPanelProvider>
            <Sonner />
            <BrowserRouter>
            <ScrollToTop />
            <GuestBauhausShape />
            <ChatBubbleOverlay />
            <PiPanel />
            <PiDesktopPanel />
            <PiFloatingButton />
            <BugReportBubble />
            <HarvestWindowBanner />
            <GameArrivalCard />
              <Routes>
                {/* Auth pages — redirect away if already logged in */}
                <Route path="/login" element={<RedirectIfAuthed><Login /></RedirectIfAuthed>} />
                <Route path="/signup" element={<RedirectIfAuthed><Signup /></RedirectIfAuthed>} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />

                {/* Share redirect — fallback when _redirects proxy doesn't intercept */}
                <Route path="/share/:type/:id" element={<ShareRedirect />} />

                {/* MCP / OAuth consent screen */}
                <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
                <Route path="/portail" element={<PortalAuth />} />
                <Route path="/rejoindre/:guildId" element={<JoinGuild />} />
                <Route path="/integrer" element={<IntegrateNetwork />} />
                <Route path="/integrere" element={<Navigate to="/integrer" replace />} />
                <Route path="/integrer/:draftId" element={<RequireAuth><IntegrationReview /></RequireAuth>} />


                {/* Public pages */}
                <Route path="/" element={<Index />} />
                <Route path="/home" element={<MetaHome />} />
                <Route path="/home/initiative" element={<HomeLanding mode="initiative" />} />
                <Route path="/home/territoire" element={<HomeLanding mode="territory" />} />
                {/* Les six pages de « Je contribue » : la porte mène maintenant à /competences (revue des chemins du 11/12). */}
                <Route path="/welcome" element={<Navigate to="/home" replace />} />
                {/* Anciennes pages vitrines et ancien parcours organisation (décision de PA du 26/12) : la porte
                    « organisation » mène à /initiative, les autres à l'accueil, qui a ses portes. */}
                <Route path="/landing/organization" element={<Navigate to="/initiative?pour=organisation" replace />} />
                <Route path="/landing/*" element={<Navigate to="/" replace />} />
                <Route path="/organizations" element={<OrganizationsLanding />} />
                <Route path="/onboarding/organization" element={<Navigate to="/initiative?pour=organisation" replace />} />
                <Route path="/organizations/:id/next-steps" element={<RequireAuth><OrganizationNextSteps /></RequireAuth>} />
                <Route path="/error/:code" element={<ErrorPage />} />
                <Route path="/explore" element={<ExploreHub />} />
                <Route path="/jobs" element={<JobsRedirect />} />
                <Route path="/jobs/*" element={<JobsRedirect />} />
                <Route path="/needs/:id" element={<StructureNeedDetail />} />
                <Route path="/opportunities" element={<OpportunitiesRedirect />} />
                <Route path="/opportunities/carte" element={<RequireAuth><Suspense fallback={null}><OpportunityMap /></Suspense></RequireAuth>} />
                <Route path="/demo/carte" element={<RequireAuth><Suspense fallback={null}><DemoFeveMap /></Suspense></RequireAuth>} />
                <Route path="/demo/matchmaker" element={<RequireAuth><Suspense fallback={null}><DemoFeveMatchmaker /></Suspense></RequireAuth>} />
                <Route path="/explore/users" element={<ExploreUsers />} />
                <Route path="/explore/houses" element={<ExploreHouses />} />
                <Route path="/guilds/:id" element={<GuildDetail />} />
                <Route path="/guilds/:guildId/quests/new" element={<RequireAuth><QuestCreate /></RequireAuth>} />
                <Route path="/companies/:companyId/quests/new" element={<RequireAuth><QuestCreate /></RequireAuth>} />
                <Route path="/quests/new" element={<RequireAuth><QuestCreate /></RequireAuth>} />
                <Route path="/quests/:id" element={<QuestDetail />} />
                <Route path="/users/:id" element={<UserProfile />} />
                <Route path="/achievements/:id" element={<AchievementDetail />} />
                {/* Pods masqués (décision de PA du 2026-12-15) : les anciennes adresses mènent à la quête du pod ou à Mon espace. */}
                <Route path="/pods/*" element={<PodLegacyRedirect />} />
                <Route path="/services/new" element={<RequireAuth><ServiceCreate /></RequireAuth>} />
                <Route path="/services/:id/edit" element={<RequireAuth><ServiceCreate /></RequireAuth>} />
                <Route path="/services/:id" element={<ServiceDetail />} />
                <Route path="/bookings/:id" element={<RequireAuth><BookingDetail /></RequireAuth>} />
                <Route path="/apports/:id" element={<RequireAuth><NeedResponse /></RequireAuth>} />
                <Route path="/call/:bookingId" element={<RequireAuth><CallRoom /></RequireAuth>} />
                <Route path="/ritual-call/:occurrenceId" element={<RequireAuth><RitualCallRoom /></RequireAuth>} />
                <Route path="/companies/:id" element={<CompanyDetail />} />
                <Route path="/companies/:id/settings" element={<RequireAuth><CompanySettings /></RequireAuth>} />
                <Route path="/topics/:slug" element={<TopicHouse />} />
                <Route path="/courses/:id" element={<CourseDetail />} />
                <Route path="/methodologies" element={<MethodologiesRedirect />} />
                <Route path="/methodologies/:slug" element={<Suspense fallback={null}><MethodologyDetail /></Suspense>} />
                <Route path="/events/:id" element={<EventDetail />} />
                <Route path="/events/:id/edit" element={<RequireAuth><EventEdit /></RequireAuth>} />
                <Route path="/events/:id/settings" element={<RequireAuth><EventSettings /></RequireAuth>} />
                <Route path="/courses/:courseId/lessons/:lessonId" element={<LessonView />} />
                <Route path="/cookies" element={<LegalLegacyRedirect />} />
                {/* « À propos » : un hub à six onglets ; les anciennes adresses suivent ABOUT_REDIRECTS (src/lib/aboutRedirects.ts). */}
                <Route path="/about" element={<><AboutDocumentTitle /><AboutHub /></>} />
                <Route path="/how-it-works" element={<AboutLegacyRedirect />} />
                <Route path="/support" element={<AboutLegacyRedirect />} />
                <Route path="/security" element={<LegalLegacyRedirect />} />
                <Route path="/explore/quests-info" element={<QuestsInfoPage />} />
                <Route path="/explore/guilds-info" element={<GuildsInfoPage />} />
                <Route path="/explore/companies-info" element={<CompaniesInfoPage />} />
                <Route path="/explore/people-info" element={<PeopleInfoPage />} />
                <Route path="/territories-houses" element={<TerritoriesHousesPage />} />
                <Route path="/territories" element={<TerritoriesHome />} />
                <Route path="/carte" element={<Suspense fallback={null}><PlaceExplorer /></Suspense>} />
                <Route path="/territories/:id" element={<TerritoryDetail />} />
                <Route path="/create/bioregion" element={<CreateBioregion />} />
                <Route path="/natural-systems/:id" element={<NaturalSystemPage />} />
                <Route path="/create/quest-info" element={<CreateQuestInfoPage />} />
                <Route path="/create/service-info" element={<ServiceInfoPage />} />
                <Route path="/create/guild-info" element={<CreateGuildInfoPage />} />
                <Route path="/create/company-info" element={<CreateCompanyInfoPage />} />
                <Route path="/courses-info" element={<CoursesInfoPage />} />
                <Route path="/ai-info" element={<AIInfoPage />} />
                <Route path="/ai/territory-agents-info" element={<TerritoryAgentsInfoPage />} />
                <Route path="/ai-ethics" element={<LegalLegacyRedirect />} />
                <Route path="/community-guidelines" element={<LegalLegacyRedirect />} />
                <Route path="/governance" element={<AboutLegacyRedirect />} />
                <Route path="/roadmap" element={<AboutLegacyRedirect />} />
                <Route path="/bugs" element={<BugReportingPage />} />
                <Route path="/manifesto" element={<AboutLegacyRedirect />} />
                <Route path="/cooperative" element={<AboutLegacyRedirect />} />
                <Route path="/cooperative-venture" element={<AboutLegacyRedirect />} />
                <Route path="/what-comes-next" element={<AboutLegacyRedirect />} />
                <Route path="/purpose" element={<AboutLegacyRedirect />} />
                <Route path="/platform" element={<AboutLegacyRedirect />} />
                {/* Économie : les anciennes pages suivent ECONOMY_REDIRECTS (src/lib/economyRedirects.ts). */}
                <Route path="/revenue-models" element={<EconomyLegacyRedirect />} />
                <Route path="/credit-economy" element={<EconomyLegacyRedirect />} />
                <Route path="/use-cases" element={<AboutLegacyRedirect />} />
                <Route path="/features" element={<AboutLegacyRedirect />} />
                <Route path="/vision" element={<AboutLegacyRedirect />} />
                <Route path="/ecosystem" element={<EcosystemHub />} />
                <Route path="/team" element={<AboutLegacyRedirect />} />
                {/* « Légal » : un hub à cinq onglets ; les anciennes adresses suivent LEGAL_REDIRECTS (src/lib/legalRedirects.ts). */}
                <Route path="/legal" element={<LegalHub />} />
                <Route path="/terms" element={<LegalLegacyRedirect />} />
                <Route path="/privacy" element={<LegalLegacyRedirect />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/guides" element={<GuidesPage />} />
                <Route path="/agents" element={<AgentsMarketplace />} />
                <Route path="/agents/webhook-spec" element={<WebhookSpecPage />} />
                <Route path="/agents/:id" element={<AgentDetail />} />
                <Route path="/my-agents" element={<RequireAuth><MyAgents /></RequireAuth>} />
                <Route path="/documents/:id" element={<DocumentRedirect />} />
                <Route path="/external-resource" element={<ExternalResourceRedirect />} />
                <Route path="/site/:websiteSlug" element={<PublicWebsite />} />
                <Route path="/site/:websiteSlug/:pageSlug" element={<PublicWebsite />} />
                <Route path="/book/:id" element={<PublicBooking />} />

                {/* Protected pages */}
                <Route path="/onboarding" element={<RequireAuth><OnboardingStart /></RequireAuth>} />
                <Route path="/initiative" element={<InitiativeStart />} />
                <Route path="/initiative/creer" element={<RequireAuth><InitiativeFinish /></RequireAuth>} />
                <Route path="/competences" element={<SkillsStart />} />
                <Route path="/competences/creer" element={<RequireAuth><SkillsFinish /></RequireAuth>} />
                {/* Ancien questionnaire détaillé retiré : « Mes parcours » demande photo, territoire et centres d'intérêt. */}
                <Route path="/onboarding/complet" element={<Navigate to={JOURNEYS_HREF} replace />} />
                <Route path="/feed" element={<RequireAuth><FeedHub /></RequireAuth>} />
                <Route path="/work" element={<RequireAuth><WorkHub /></RequireAuth>} />
                {/* « Mon espace » (/work) réunit les affaires de la personne ; les anciennes pages mènent à leur onglet. */}
                <Route path="/calendar" element={<Navigate to="/work?tab=calendar" replace />} />
                <Route path="/network" element={<RequireAuth><NetworkHub /></RequireAuth>} />
                <Route path="/me" element={<RequireAuth><SettingsPage /></RequireAuth>} />
                <Route path="/me/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
                <Route path="/settings/wallet" element={<Navigate to="/work?tab=wallet" replace />} />
                <Route path="/guilds/:id/edit" element={<GuildEditRedirect />} />
                <Route path="/guilds/:id/settings" element={<RequireAuth><GuildSettings /></RequireAuth>} />
                <Route path="/quests/:id/settings" element={<RequireAuth><QuestSettings /></RequireAuth>} />
                <Route path="/profile/edit" element={<RequireAuth><ProfileEdit /></RequireAuth>} />
                <Route path="/profile/enrich" element={<RequireAuth><ProfileEnrichment /></RequireAuth>} />
                <Route path="/me/bookings" element={<Navigate to="/work?tab=bookings" replace />} />
                <Route path="/me/requests" element={<Navigate to="/work?tab=bookings" replace />} />
                <Route path="/me/guilds" element={<Navigate to="/work?tab=teams" replace />} />
                <Route path="/me/availability" element={<Navigate to="/work?tab=services" replace />} />
                <Route path="/me/services" element={<Navigate to="/work?tab=services" replace />} />
                <Route path="/me/xp" element={<RequireAuth><BuyXpPage /></RequireAuth>} />
                <Route path="/me/credits" element={<RequireAuth><BuyXpPage /></RequireAuth>} />
                <Route path="/me/credit-shop" element={<RequireAuth><CreditShopPage /></RequireAuth>} />
                <Route path="/me/companies" element={<RequireAuth><MyCompanies /></RequireAuth>} />
                <Route path="/plans" element={<RequireAuth><PlansPage /></RequireAuth>} />
                <Route path="/shares" element={<SharesPage />} />
                <Route path="/notifications" element={<RequireAuth><NotificationsCenter /></RequireAuth>} />
                <Route path="/admin" element={<RequireAuth><Suspense fallback={null}><AdminLayout /></Suspense></RequireAuth>}>
                  <Route index element={<Suspense fallback={null}><AdminOverview /></Suspense>} />
                  <Route path="community/users" element={<Suspense fallback={null}><AdminPeople /></Suspense>} />
                  <Route path="community/guilds" element={<Suspense fallback={null}><AdminCommunityGuilds /></Suspense>} />
                  <Route path="community/companies" element={<Suspense fallback={null}><AdminOrganizations /></Suspense>} />
                  <Route path="content/quests" element={<Suspense fallback={null}><AdminContentQuests /></Suspense>} />
                  <Route path="content/territory-covers" element={<Suspense fallback={null}><AdminTerritoriesTopics /></Suspense>} />
                  <Route path="content/services" element={<Suspense fallback={null}><AdminContentServices /></Suspense>} />
                  <Route path="content/reports" element={<Suspense fallback={null}><AdminModeration /></Suspense>} />
                  <Route path="economy/bookings" element={<Suspense fallback={null}><AdminEconomyBookings /></Suspense>} />
                  <Route path="economy/payments" element={<Suspense fallback={null}><AdminPayments /></Suspense>} />
                  <Route path="economy/commissions" element={<Suspense fallback={null}><AdminCommissions /></Suspense>} />
                  <Route path="economy/xp" element={<Suspense fallback={null}><AdminEconomyXp /></Suspense>} />
                  <Route path="economy/notifications" element={<Suspense fallback={null}><AdminCommunications /></Suspense>} />
                  <Route path="economy/treasury" element={<Suspense fallback={null}><AdminTreasuryCtg /></Suspense>} />
                  <Route path="economy/agent-billing" element={<Suspense fallback={null}><AdminEconomyAgentBilling /></Suspense>} />
                  <Route path="system/stewardship" element={<Suspense fallback={null}><AdminStewardship /></Suspense>} />
                  <Route path="system/governance" element={<Suspense fallback={null}><AdminSystemGovernance /></Suspense>} />
                  <Route path="system/audit" element={<Suspense fallback={null}><AdminSystemAudit /></Suspense>} />
                  <Route path="system/feature-toggles" element={<Suspense fallback={null}><AdminFeatureToggles /></Suspense>} />
                  <Route path="system/territory-game" element={<Suspense fallback={null}><AdminTerritoryGame /></Suspense>} />
                  <Route path="system/super-mode" element={<Suspense fallback={null}><AdminSuperMode /></Suspense>} />
                  <Route path="content/feature-suggestions" element={<Suspense fallback={null}><AdminFeatureSuggestions /></Suspense>} />
                  {/* Anciennes adresses du super admin (lot 3) : vers la page et l'onglet d'aujourd'hui. */}
                  <Route path="*" element={<Suspense fallback={null}><AdminLegacyRedirect /></Suspense>} />
                  <Route path="economy/distribution-concerns" element={<Suspense fallback={null}><AdminDistributionConcerns /></Suspense>} />
                </Route>
                <Route path="/search" element={<RequireAuth><SearchPage /></RequireAuth>} />
                {/* L'ancienne liste promettait des XP et des crédits jamais versés : « Mes parcours » la remplace. */}
                <Route path="/me/onboarding" element={<Navigate to={JOURNEYS_HREF} replace />} />
                <Route path="/courses/new" element={<RequireAuth><CourseCreate /></RequireAuth>} />
                <Route path="/courses/:id/edit" element={<RequireAuth><CourseCreate /></RequireAuth>} />
                <Route path="/work/courses" element={<Navigate to="/work?tab=courses" replace />} />
                <Route path="/me/starred-excerpts" element={<Navigate to="/work?tab=starred" replace />} />
                <Route path="/me/following" element={<RequireAuth><MyFollowing /></RequireAuth>} />
                {/* Jalons retirés le 2026-12-15 : « Mes parcours » (accueil) les remplace depuis le 11/12. */}
                <Route path="/me/milestones" element={<Navigate to={JOURNEYS_HREF} replace />} />
                <Route path="/inbox" element={<RequireAuth><InboxPage /></RequireAuth>} />

                <Route path="*" element={<NotFound />} />
              </Routes>
            </BrowserRouter>
            </PiPanelProvider>
            </ChatBubbleProvider>
            </PersonaThemeProvider>
          </NotificationProvider>
        </CurrentUserProvider>
      </AuthProvider>
    </TooltipProvider>
    </ThemeProvider>
    </MotionConfig>
  </QueryClientProvider>
);

export default App;
