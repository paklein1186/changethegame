/**
 * Ressources des quêtes d'une guilde, dans son onglet Travail (décision de PA du 2026-12-13) : ce que chaque projet a et
 * peut partager, et ce que ses membres ont dit pouvoir apporter. Lues avec les droits de la personne (`quest_resources`
 * suit la lecture du contenu de la quête) : une quête qu'elle ne voit pas ne montre rien.
 */
import { sortResources, type QuestResource } from "@/lib/questResources";

export interface GuildResource extends QuestResource {
  questTitle: string;
}

const CLOSED = new Set(["COMPLETED", "CANCELLED", "DRAFT"]);

/** Quêtes en cours seulement, celles dont la guilde affiche les besoins. */
export function liveQuests<Q extends { status?: string | null }>(quests: Q[]): Q[] {
  return quests.filter((q) => !CLOSED.has(String(q.status ?? "").toUpperCase()));
}

/** Les ressources des quêtes données, celles des projets d'abord, puis ce que chacun apporte ; sans doublon de titre par quête. */
export function guildResources(rows: QuestResource[], quests: { id: string; title: string }[]): GuildResource[] {
  const titles = new Map(quests.map((q) => [q.id, q.title]));
  const seen = new Set<string>();
  const out: GuildResource[] = [];
  for (const r of sortResources(rows)) {
    const questTitle = titles.get(r.quest_id);
    if (!questTitle) continue;
    const key = `${r.quest_id}|${r.offered_by ?? ""}|${r.title.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...r, questTitle });
  }
  return out;
}
