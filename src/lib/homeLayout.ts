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
