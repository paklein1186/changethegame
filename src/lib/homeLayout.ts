/**
 * L'accueil selon ce que la personne porte (audit UX du 28/12, décision de PA) : `my_home_profile()` dit, en nombres,
 * les quêtes qu'elle mène, les guildes et organisations qu'elle administre, les territoires qu'elle tient et ses
 * services ; l'intention donnée à l'inscription ne sert qu'aux comptes qui ne portent encore rien.
 */
export interface HomeProfile {
  leads_quests: number;
  admin_guilds: number;
  admin_companies: number;
  stewarded_territories: number;
  active_services: number;
  intent: string | null;
}

export type HomeBlock =
  | "pending" | "journeys" | "quests" | "guildShortcuts" | "opportunities" | "guildsActivity"
  | "news" | "digest" | "tasks" | "inspirations";

const BASE: HomeBlock[] = ["pending", "journeys", "quests", "guildShortcuts", "opportunities", "guildsActivity", "news", "digest", "tasks", "inspirations"];

/** Porte quelque chose : une quête, une guilde, une organisation, un territoire ou un service. */
export function carriesSomething(p: HomeProfile | null | undefined): boolean {
  if (!p) return false;
  return p.leads_quests + p.admin_guilds + p.admin_companies + p.stewarded_territories + p.active_services > 0;
}

/** Place `block` juste après `after`, sans rien changer d'autre. */
function moveAfter(order: HomeBlock[], block: HomeBlock, after: HomeBlock): HomeBlock[] {
  const rest = order.filter((b) => b !== block);
  const i = rest.indexOf(after);
  return [...rest.slice(0, i + 1), block, ...rest.slice(i + 1)];
}

/**
 * L'ordre des blocs. « À traiter » et « Mes parcours » restent en tête pour tout le monde ; ensuite :
 * - qui ne porte rien voit d'abord des inspirations (ou les opportunités s'il est venu pour contribuer) ;
 * - qui administre une guilde voit ce qui bouge dans ses guildes avant ses quêtes ;
 * - qui propose des services sans mener de quête voit les opportunités avant ses quêtes.
 */
export function homeBlocks(p: HomeProfile | null | undefined): HomeBlock[] {
  let order = [...BASE];
  if (!p) return order;
  if (!carriesSomething(p)) {
    if (p.intent === "skills" || p.intent === "join_quest") return moveAfter(order, "opportunities", "journeys");
    if (p.intent === "join_guild" || p.intent === "claim") return moveAfter(order, "guildShortcuts", "journeys");
    return moveAfter(order, "inspirations", "journeys");
  }
  if (p.admin_guilds > 0 && p.leads_quests === 0) order = moveAfter(order, "guildsActivity", "journeys");
  if (p.active_services > 0 && p.leads_quests === 0) order = moveAfter(order, "opportunities", "journeys");
  return order;
}

/** Le lien « Intégrer votre réseau » : pour qui administre une guilde ou une organisation, ou en a l'intention. */
export function showIntegrateLink(p: HomeProfile | null | undefined): boolean {
  if (!p) return false;
  return p.admin_guilds + p.admin_companies > 0 || p.intent === "network" || p.intent === "register_org";
}

/**
 * L'onglet de l'Explorer ouvert sans `?tab=` (PA, 28/12) : ce que la personne vient y chercher. Qui administre une
 * guilde ou une organisation garde les entités ; qui mène une quête cherche des personnes ; qui propose ses services,
 * des besoins ; qui tient un territoire, les territoires. Sans rien porter, l'intention d'inscription décide.
 */
export function exploreDefaultTab(p: HomeProfile | null | undefined): string {
  if (!p) return "entities";
  if (!carriesSomething(p)) {
    if (p.intent === "skills" || p.intent === "join_quest") return "needs";
    if (p.intent === "discover") return "quests";
    return "entities";
  }
  if (p.admin_guilds + p.admin_companies > 0) return "entities";
  if (p.leads_quests > 0) return "users";
  if (p.active_services > 0) return "needs";
  if (p.stewarded_territories > 0) return "territories";
  return "entities";
}

/** Proximité d'une personne de l'orbite : une quête partagée compte plus qu'une grande guilde partagée (PA, 28/12). */
export function orbitScore(c: { sharedGuilds: number; sharedCompanies: number; sharedQuests: number; isFollowed: boolean }): number {
  return c.sharedQuests * 3 + c.sharedCompanies * 2 + c.sharedGuilds + (c.isFollowed ? 2 : 0);
}

/**
 * L'ordre des sections de Réseau › Vue d'ensemble : la persona donne l'ordre de base, puis ce que la personne porte
 * met en tête la section qui la concerne (personnes pour qui mène une quête, guildes pour leurs admins…).
 */
export function networkSections(p: HomeProfile | null | undefined, persona: string | null | undefined): string[] {
  let order = persona === "IMPACT" ? ["guilds", "companies", "territories", "people", "ai"]
    : persona === "CREATIVE" ? ["people", "guilds", "territories", "companies", "ai"]
    : ["people", "guilds", "companies", "territories", "ai"];
  if (!p) return order;
  const first = p.leads_quests > 0 ? "people"
    : p.admin_guilds > 0 ? "guilds"
    : p.admin_companies > 0 ? "companies"
    : p.stewarded_territories > 0 ? "territories"
    : null;
  if (first) order = [first, ...order.filter((s) => s !== first)];
  return order;
}
