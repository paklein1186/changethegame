// Veille de l'assistant (décisions de PA, 2026-12-12) : une tâche planifiée qui vit dans l'assistant de la personne
// (son Claude…), suit tout ce qu'il voit (web public et connecteurs qu'elle a branchés) et propose ce qu'il trouve
// à changethegame par propose_quest_items, avec origin « veille ». Ce module écrit la consigne de cette tâche ;
// la table assistant_watches garde de quoi reprendre à chaque passage.

// Pour le MCP : esbuild efface les annotations, les paramètres gardent une valeur par défaut typée.
const ANY = (): any => JSON.parse("null");

export const WATCH_CADENCES = ["quotidienne", "hebdomadaire", "mensuelle"] as const;
export type WatchCadence = (typeof WATCH_CADENCES)[number];

/**
 * Veilles actives par personne (décision de PA, 2026-12-18) : 3, sans limite pour les superadmins ; une veille
 * en pause ne compte pas. La base l'impose (guard_assistant_watch) ; l'écran ne fait qu'expliquer le refus.
 */
export const WATCH_ACTIVE_LIMIT = 3;

/** Le refus de la base quand une 4e veille deviendrait active. */
export function isWatchLimitError(error: unknown = ANY()): boolean {
  const e = Object(error ?? {});
  return e.hint === "active_limit" || /veilles actives au plus/i.test(String(e.message ?? ""));
}

export interface AssistantWatch {
  id: string;
  label: string;
  guild_id: string | null;
  quest_ids: string[];
  sources: { url: string; label?: string }[];
  other_sources: string | null;
  cadence: WatchCadence;
  active: boolean;
  last_run_at: string | null;
  last_run_note: string | null;
  created_at: string;
}

/** Expression cron proposée pour la tâche planifiée (8 h, lundi pour l'hebdomadaire, le 1er pour la mensuelle). */
export function cadenceCron(cadence: string = "hebdomadaire"): string {
  if (cadence === "quotidienne") return "0 8 * * *";
  if (cadence === "mensuelle") return "0 8 1 * *";
  return "0 8 * * 1";
}

/** Les adresses de sources gardées : https seulement, 40 au plus, sans doublon. */
export function cleanSources(raw: unknown = ANY()): { url: string; label?: string }[] {
  const out: { url: string; label?: string }[] = [];
  const seen = new Set<string>();
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  for (const item of list) {
    const o = Object(item);
    const url = typeof o.url === "string" ? o.url.trim() : "";
    if (!/^https:\/\/[^\s]+$/.test(url) || url.length > 500 || seen.has(url.toLowerCase())) continue;
    seen.add(url.toLowerCase());
    const label = typeof o.label === "string" && o.label.trim() ? o.label.trim().slice(0, 120) : undefined;
    out.push(label ? { url, label } : { url });
    if (out.length >= 40) break;
  }
  return out;
}

/**
 * La consigne de la tâche planifiée, à installer dans l'assistant de la personne. Elle ne contient que l'id
 * de la veille : à chaque passage l'agent relit le contexte à jour avec get_watch.
 */
export function watchPrompt(watch: { id: string; label: string } = ANY()): string {
  return [
    `Veille changethegame « ${watch.label} » (id ${watch.id}).`,
    "",
    `1. Appelle l'outil changethegame get_watch avec watch_id ${watch.id} : il donne les quêtes et la guilde suivies, les sources, ce qui est déjà sur changethegame, ce qui a déjà été proposé et la date du dernier passage.`,
    "2. Parcours tout ce que tu peux lire : les sources listées, le web public (site et actualités du réseau, des projets, des partenaires, appels à projets), et les connecteurs que j'ai branchés (messagerie, Drive, Slack, Notion, agenda…) dans la limite de ce que la veille indique. Ne garde que ce qui est nouveau depuis le dernier passage. Si ton client te permet de chercher dans nos conversations passées, regarde aussi celles depuis le dernier passage qui parlent de ces quêtes ou de ce réseau, et ignore tout le reste.",
    "Fais vraiment ces recherches à chaque passage, même si le précédent n'a rien trouvé : au moins une recherche web sur le nom du réseau et une par quête suivie, en plus des sources. Si une source refuse la lecture, cherche la même information ailleurs (recherche web, réseaux sociaux publics, pages des partenaires) et dis dans la note ce qui est resté illisible. Si la veille ne suit aucune quête, cherche d'abord les projets en cours du réseau : chacun peut devenir un « projet » proposé à la guilde.",
    "3. Ne retiens que les éléments probants : un besoin ou une ressource réels, un événement daté, un résultat, un financement obtenu, un nouveau partenaire, une tâche concrète, un nouveau projet du réseau, un nouvel acteur. Rien de spéculatif, rien d'inventé, toujours avec la source. Pour un acteur, cherche-le d'abord avec find_existing.",
    "4. Envoie-les avec propose_quest_items, origin « veille » : sur la quête concernée (quest_id) ou, pour un nouveau projet ou un acteur du réseau, sur la guilde (guild_id). Marque source_visibility « interne » tout ce qui vient d'un e-mail, d'un drive, d'une messagerie, de nos conversations ou d'un document privé, et ne recopie de ces sources que le strict nécessaire.",
    "5. Si un élément montre ce que je sais faire (une mission menée, une intervention, une publication), lis list_my_skills puis envoie-le avec propose_my_skills, origin « veille » : comme preuve d'une de mes compétences (match « same », avec une ligne de preuve), sinon comme nuance (« refines ») s'il la précise, et comme nouvelle compétence seulement si aucune ne la couvre. Ne crée jamais un doublon d'une compétence que j'ai déjà.",
    `6. Termine par log_watch_run avec watch_id ${watch.id} et une note d'une ou deux phrases (ce que tu as regardé, ce que tu as proposé).`,
    "7. Résume-moi en quelques lignes ce que tu as proposé, avec le lien vers Mon espace › Mon assistant. Si rien de nouveau, dis-le simplement.",
  ].join("\n");
}

/** La veille proposée à la validation d'un dossier : la guilde, ses quêtes, le site et les pages sources du dossier. */
export function watchFromDossier(
  dossier: { organisation?: { nom?: string; site?: string }; quetes?: { source?: string }[] } = ANY(),
  guildId: string = "",
  questIds: string[] = [],
) {
  const urls: { url: string; label?: string }[] = [];
  const name = (dossier.organisation?.nom ?? "").trim() || "Mon réseau";
  if (dossier.organisation?.site) urls.push({ url: dossier.organisation.site, label: name });
  for (const q of dossier.quetes ?? []) if (q.source) urls.push({ url: q.source });
  return {
    label: name.slice(0, 120),
    guild_id: guildId || null,
    quest_ids: [...new Set(questIds)].slice(0, 30),
    sources: cleanSources(urls),
    cadence: "hebdomadaire" as WatchCadence,
  };
}
