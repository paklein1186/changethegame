/**
 * Onglets des pages à onglets (audit du 11/12) : les pages de guilde, de quête, d'organisation et « Mon espace » ont
 * regroupé leurs onglets, mais les anciens noms restent dans les boutons, les notifications déjà envoyées et les
 * consignes de Pi. Un onglet inconnu laissait la page vide : chaque ancien nom mène ici à l'onglet qui contient
 * désormais ce contenu (et à sa section quand il y en a une), et tout autre nom retombe sur l'onglet par défaut.
 */
export interface TabTarget { tab: string; section?: string }

interface PageTabs { tabs: readonly string[]; fallback: string; aliases: Record<string, TabTarget> }

const AI: TabTarget = { tab: "ai" };

export const PAGE_TABS = {
  guild: {
    tabs: ["overview", "network", "work", "methodologies", "activity", "ovn", "contribution-map", "living", "ai", "graph"],
    fallback: "overview",
    aliases: {
      news: { tab: "activity", section: "news" },
      // Matchmaker IA retiré (PA, 2026-12-14) : les pistes viennent des besoins et des compétences confirmées.
      matchmaker: { tab: "work" },
      discussion: { tab: "activity", section: "discussions" },
      discussions: { tab: "activity", section: "discussions" },
      wall: { tab: "activity", section: "discussions" },
      docs: { tab: "activity", section: "docs" },
      decisions: { tab: "activity", section: "decisions" },
      rituals: { tab: "activity", section: "rituals" },
      events: { tab: "work" },
      services: { tab: "work" },
      quests: { tab: "work" },
      needs: { tab: "work" },
      members: { tab: "network" },
      partners: { tab: "overview" },
      partnerships: { tab: "overview" },
      board: { tab: "overview" },
      "ai-chat": AI, facilitator: AI, memory: AI, agents: AI, "ai-guidance": AI, monetization: AI, "agent-revenue": AI,
    },
  },
  quest: {
    tabs: ["explore", "work", "activity", "living", "agents", "ai-chat", "trust", "pods", "memory", "fundraising-ai"],
    fallback: "explore",
    aliases: {
      // Les documents vivent dans Activité ; l'entrée « Documents » du menu Plus était un doublon (audit du 11/12).
      documents: { tab: "activity", section: "documents" },
      // Les ressources sont sous les besoins, dans Activité › Opportunités (lien de l'onglet Travail d'une guilde).
      resources: { tab: "activity", section: "opportunities" },
      matchmaker: { tab: "activity", section: "opportunities" },
      tasks: { tab: "work", section: "tasks" },
      subtasks: { tab: "work", section: "tasks" },
      contributions: { tab: "work", section: "contributions" },
      proposals: { tab: "work", section: "contributions" },
      validation: { tab: "work", section: "validation" },
      contract: { tab: "work", section: "contract" },
      rewards: { tab: "work", section: "rewards" },
      updates: { tab: "activity", section: "updates" },
      wall: { tab: "activity", section: "discussion" },
      discussion: { tab: "activity", section: "discussion" },
      discussions: { tab: "activity", section: "discussion" },
      rituals: { tab: "activity", section: "rituals" },
      decisions: { tab: "activity", section: "decisions" },
      opportunities: { tab: "activity", section: "opportunities" },
      needs: { tab: "explore" },
      participants: { tab: "explore" },
    },
  },
  company: {
    tabs: ["overview", "members", "quests", "services", "jobs", "partnerships", "trust", "wall", "ai-chat"],
    fallback: "overview",
    aliases: { partners: { tab: "partnerships" }, needs: { tab: "jobs" }, besoins: { tab: "jobs" } },
  },
  // « Mon espace » (/work) : toutes les affaires de la personne (décision de PA du 2026-12-11).
  work: {
    tabs: ["tasks", "quests", "ideas", "teams", "services", "bookings", "calendar", "courses", "wallet", "contributions", "starred", "drafts", "assistant"],
    fallback: "tasks",
    aliases: {
      guilds: { tab: "teams" },
      pods: { tab: "teams" },
      companies: { tab: "teams" },
      entities: { tab: "teams" },
      availability: { tab: "services" },
      requests: { tab: "bookings" },
      ovn: { tab: "contributions" },
      referrals: { tab: "wallet" },
      xp: { tab: "wallet" },
      favorites: { tab: "starred" },
    },
  },
  // Réglages (/me) : seulement ce qui règle le compte ; le reste a rejoint « Mon espace » (SPACE_TABS_FROM_SETTINGS).
  me: {
    tabs: ["profile", "persona", "language", "houses", "notifications", "account", "privacy", "apps", "website",
      "calendar", "giveback", "history"],
    fallback: "profile",
    aliases: {
      overview: { tab: "profile" },
      wall: { tab: "profile" },
      territory: { tab: "persona" },
      settings: { tab: "account" },
    },
  },
} satisfies Record<string, PageTabs>;

export type TabbedPage = keyof typeof PAGE_TABS;

/** L'onglet (et la section) à ouvrir pour la valeur de `?tab=` ; `section` explicite (`?section=`) l'emporte. */
export function resolveTab(page: TabbedPage, raw: string | null | undefined, section?: string | null): TabTarget {
  const cfg: PageTabs = PAGE_TABS[page];
  const key = (raw ?? "").trim();
  const target: TabTarget = !key
    ? { tab: cfg.fallback }
    : cfg.tabs.includes(key)
      ? { tab: key }
      : cfg.aliases[key] ?? { tab: cfg.fallback };
  return section ? { ...target, section } : target;
}

/** Repli quand l'onglet existe mais n'est pas proposé à cette personne (ex. Travail d'une quête pour un visiteur). */
export function availableTab(page: TabbedPage, tab: string, available: (tab: string) => boolean): string {
  return available(tab) ? tab : PAGE_TABS[page].fallback;
}

/**
 * Onglets de /me partis dans « Mon espace » : l'ancienne adresse (`/me?tab=wallet`, liens envoyés, consignes de Pi)
 * mène à l'onglet équivalent de /work.
 */
export const SPACE_TABS_FROM_SETTINGS: Record<string, string> = {
  quests: "quests",
  guilds: "teams",
  pods: "teams",
  courses: "courses",
  services: "services",
  bookings: "bookings",
  wallet: "wallet",
  ovn: "contributions",
  contributions: "contributions",
  // Lot 4 de l'audit du 11/12 : favoris et parrainages ne sont pas des réglages.
  starred: "starred",
  referrals: "wallet",
};

/**
 * L'adresse de Mon espace qui remplace un onglet de /me, ou `null` si cet onglet reste dans les réglages. Les autres
 * paramètres suivent : le retour d'un paiement (`coins_success`, `session_id`) arrive encore sur `/me?tab=wallet`.
 */
export function spaceUrlForSettingsTab(params: URLSearchParams): string | null {
  const tab = SPACE_TABS_FROM_SETTINGS[(params.get("tab") ?? "").trim()];
  if (!tab) return null;
  const next = new URLSearchParams(params);
  next.set("tab", tab);
  return `/work?${next.toString()}`;
}
