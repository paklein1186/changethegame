import {
  Bell, Bot, Building2, ClipboardList, Compass, CreditCard, Flag, Gamepad2, Image as ImageIcon, Lightbulb, Scale, ScrollText,
  Shield, ShieldAlert, ShoppingBag, Sprout, Star, ToggleLeft, Users, Wallet, Landmark, Megaphone, Coins, Percent, CalendarCheck,
} from "lucide-react";

/**
 * Navigation du super admin (lot 3 de l'audit du 11/12, recommandations validées par PA) : six groupes rangés par
 * sujet, une page par sujet (les anciennes pages en double sont devenues des onglets), pages vides et remplacées
 * retirées. Les adresses restent celles d'avant, parce que des notifications envoyées y mènent ; les anciennes
 * adresses mènent au bon onglet par ADMIN_REDIRECTS.
 */
export type AdminNavItem = { to: string; labelKey: string; icon: React.ElementType; superadminOnly?: boolean };
export type AdminNavGroup = { labelKey: string; icon: React.ElementType; items: AdminNavItem[] };

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    labelKey: "uiAdminLayout.groupHome", icon: ClipboardList,
    items: [{ to: "/admin", labelKey: "uiAdminLayout.navPending", icon: ClipboardList }],
  },
  {
    labelKey: "uiAdminLayout.groupPeople", icon: Users,
    items: [
      { to: "/admin/community/users", labelKey: "uiAdminLayout.navPeople", icon: Users },
      { to: "/admin/system/stewardship", labelKey: "uiAdminLayout.navStewards", icon: Shield, superadminOnly: true },
    ],
  },
  {
    labelKey: "uiAdminLayout.groupEntities", icon: Compass,
    items: [
      { to: "/admin/community/guilds", labelKey: "uiAdminLayout.navGuilds", icon: Shield },
      { to: "/admin/community/companies", labelKey: "uiAdminLayout.navOrganizations", icon: Building2 },
      { to: "/admin/content/quests", labelKey: "uiAdminLayout.navQuests", icon: Compass },
      { to: "/admin/content/services", labelKey: "uiAdminLayout.navServices", icon: ShoppingBag },
      { to: "/admin/content/territory-covers", labelKey: "uiAdminLayout.navTerritories", icon: ImageIcon },
    ],
  },
  {
    labelKey: "uiAdminLayout.groupModeration", icon: Flag,
    items: [
      { to: "/admin/content/reports", labelKey: "uiAdminLayout.navReports", icon: Flag },
      { to: "/admin/economy/distribution-concerns", labelKey: "uiAdminLayout.navDistribution", icon: Scale },
      { to: "/admin/content/feature-suggestions", labelKey: "uiAdminLayout.navIdeas", icon: Lightbulb },
    ],
  },
  {
    labelKey: "uiAdminLayout.groupMoney", icon: Wallet,
    items: [
      { to: "/admin/economy/payments", labelKey: "uiAdminLayout.navPayments", icon: CreditCard },
      { to: "/admin/economy/bookings", labelKey: "uiAdminLayout.navBookings", icon: CalendarCheck },
      { to: "/admin/economy/commissions", labelKey: "uiAdminLayout.navCommissions", icon: Percent },
      { to: "/admin/economy/treasury", labelKey: "uiAdminLayout.navTreasury", icon: Landmark },
      { to: "/admin/economy/xp", labelKey: "uiAdminLayout.navXp", icon: Star },
      { to: "/admin/economy/agent-billing", labelKey: "uiAdminLayout.navAgentBilling", icon: Bot },
    ],
  },
  {
    labelKey: "uiAdminLayout.groupSystem", icon: Sprout,
    items: [
      { to: "/admin/economy/notifications", labelKey: "uiAdminLayout.navCommunications", icon: Bell },
      { to: "/admin/system/super-mode", labelKey: "uiAdminLayout.navSuperMode", icon: ShieldAlert, superadminOnly: true },
      { to: "/admin/system/feature-toggles", labelKey: "uiAdminLayout.navFeatures", icon: ToggleLeft, superadminOnly: true },
      { to: "/admin/system/governance", labelKey: "uiAdminLayout.navGovernance", icon: Coins, superadminOnly: true },
      { to: "/admin/system/audit", labelKey: "uiAdminLayout.navAudit", icon: ScrollText, superadminOnly: true },
      { to: "/admin/system/territory-game", labelKey: "uiAdminLayout.navTerritoryGame", icon: Gamepad2 },
    ],
  },
];

/** Anciennes adresses (sans « /admin/ ») → page et onglet d'aujourd'hui ; "" = accueil (page retirée). */
export const ADMIN_REDIRECTS: Record<string, string> = {
  "system/roles": "community/users?tab=roles",
  "content/excerpt-reports": "content/reports?tab=excerpts",
  "system/houses": "content/territory-covers?tab=topics",
  "economy/ctg": "economy/treasury?tab=ctg",
  "economy/emails": "economy/notifications?tab=emails",
  "system/email-templates": "economy/notifications?tab=templates",
  // Retirées : vides (« bientôt disponible ») ou remplacées (Mes parcours, adhésions en euros), Pods (2 en tout).
  "community/pods": "",
  "content/courses": "",
  "system/integrations": "",
  "economy/milestones": "",
  "economy/plans": "",
};

/** Adresse d'arrivée d'une ancienne adresse : ses paramètres sont gardés, l'onglet cible l'emporte. */
export function adminRedirectTarget(oldPath: string, search: string): string | null {
  const target = ADMIN_REDIRECTS[oldPath];
  if (target === undefined) return null;
  const [path, query = ""] = target.split("?");
  const params = new URLSearchParams(search);
  new URLSearchParams(query).forEach((v, k) => params.set(k, v));
  const qs = params.toString();
  return `/admin${path ? `/${path}` : ""}${qs ? `?${qs}` : ""}`;
}

/** Routes réservées aux superadmins, même tapées à la main (la navigation les cachait déjà). */
export const SUPERADMIN_ROUTES = ADMIN_NAV.flatMap((g) => g.items).filter((i) => i.superadminOnly).map((i) => i.to);

/** Item actif : l'accueil seulement sur « /admin », les autres pour toute adresse qui commence par eux. */
export const isAdminNavActive = (to: string, pathname: string) =>
  to === "/admin" ? pathname === "/admin" || pathname === "/admin/" : pathname === to || pathname.startsWith(`${to}/`);
