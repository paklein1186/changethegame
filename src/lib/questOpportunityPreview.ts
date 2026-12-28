/**
 * Aperçu des opportunités sous les besoins d'une quête (PA, 2026-12-13) : deux ou trois exemples de qui pourrait
 * aider, en regard des besoins, puis un lien vers le panneau complet. Les lignes viennent de `get_opportunities`,
 * donc de ses règles de visibilité (besoins supposés pour les responsables et les aidants seulement).
 */
export interface PreviewRow {
  match_id: string;
  quest_id: string;
  direction: string;
  need_label: string;
  helper_id: string;
  score: number;
  my_verdict: string | null;
}

/**
 * Les meilleures pistes pour cette quête, une par besoin d'abord (on voit plusieurs besoins couverts), puis les
 * suivantes ; une même personne ou structure n'apparaît qu'une fois. Les pistes écartées (« pas pertinent ») et
 * celles où c'est moi qui pourrais aider ne comptent pas : l'aperçu répond à « qui pourrait nous aider ? ».
 */
export function pickQuestOpportunities<T extends PreviewRow>(rows: readonly T[], questId: string, count = 3): { shown: T[]; total: number } {
  const candidates = rows
    .filter((o) => o.quest_id === questId && o.direction !== "you_can_help" && o.my_verdict !== "not_relevant")
    .sort((a, b) => b.score - a.score);
  const shown: T[] = [];
  const needs = new Set<string>();
  const helpers = new Set<string>();
  for (const pass of [true, false]) {
    for (const o of candidates) {
      if (shown.length >= count) break;
      if (shown.includes(o) || helpers.has(o.helper_id)) continue;
      if (pass && needs.has(o.need_label)) continue;
      shown.push(o);
      needs.add(o.need_label);
      helpers.add(o.helper_id);
    }
  }
  return { shown, total: candidates.length };
}

/**
 * « Sur vos quêtes : qui pourrait aider », sous « Pour moi » (PA, 28/12) : « Pour moi » écarte toujours les quêtes de la
 * personne ; ce bloc les reprend, avec deux ou trois pistes par quête (même choix que l'aperçu d'une quête). Seules les
 * quêtes en cours de la personne comptent (my_active_quests, qui écarte les fiches tenues pour Pi), celles qui ont le
 * plus de pistes d'abord.
 */
export function pickHelpOnMyQuests<T extends PreviewRow & { quest_title?: string | null }>(
  rows: readonly T[],
  myQuests: readonly { quest_id: string; title?: string | null }[],
  opts: { quests?: number; perQuest?: number } = {},
): { quests: { questId: string; title: string; shown: T[]; total: number }[]; withLeads: number } {
  const all = myQuests
    .map((q) => {
      const { shown, total } = pickQuestOpportunities(rows, q.quest_id, opts.perQuest ?? 3);
      const title = q.title || shown[0]?.quest_title || "";
      return { questId: q.quest_id, title, shown, total };
    })
    .filter((q) => q.shown.length > 0)
    .sort((a, b) => b.total - a.total || a.title.localeCompare(b.title));
  return { quests: all.slice(0, opts.quests ?? 4), withLeads: all.length };
}
