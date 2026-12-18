/**
 * Besoins supposés à valider, toutes quêtes confondues (PA, 2026-12-14) : le message de l'assistant menait à une
 * seule quête et laissait de côté les centaines d'autres. Regroupés par quête, la plus fournie d'abord.
 */
export interface AssumedNeed {
  id: string; quest_id: string; label: string; category: string; kind: string; reason: string | null; priority: number | null;
}

export interface AssumedNeedGroup { questId: string; items: AssumedNeed[] }

export function groupAssumedNeeds(rows: AssumedNeed[] = []): AssumedNeedGroup[] {
  const by = new Map<string, AssumedNeed[]>();
  for (const r of rows) by.set(r.quest_id, [...(by.get(r.quest_id) ?? []), r]);
  return [...by.entries()]
    .map(([questId, items]) => ({ questId, items: [...items].sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2)) }))
    .sort((a, b) => b.items.length - a.items.length);
}

/**
 * « Tout ajouter » (PA, 2026-12-14) : accepte les besoins un par un avec `accept_need_suggestion`, qui vérifie les
 * droits sur chaque quête et ne recrée jamais un besoin déjà ajouté ; un refus n'arrête pas les suivants.
 */
export async function acceptNeedSuggestions(
  accept: (id: string) => Promise<{ error: unknown }>,
  ids: string[],
): Promise<{ added: number; failed: number }> {
  let added = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      const { error } = await accept(id);
      if (error) failed++; else added++;
    } catch {
      failed++;
    }
  }
  return { added, failed };
}

/**
 * 5 besoins supposés en attente par quête au plus (PA, 2026-12-18 : 10 par quête en faisaient 800 à relire). Le
 * moteur et la base (guard_need_suggestion_limit) l'imposent ; l'écran ne fait que l'afficher.
 */
export const NEED_SUGGESTIONS_PER_QUEST = 5;

type Client = any;

/**
 * « Proposer d'autres besoins » (PA, 2026-12-18) : lève l'arrêt éventuel des suggestions, écarte au besoin ce qui
 * attend encore (après en avoir ajouté un seul, par exemple), puis relance l'analyse de la quête. Le moteur ne
 * repropose ni ce qui a été ajouté ni ce qui a été écarté. Renvoie le nombre de nouvelles suggestions.
 */
export async function proposeMoreNeeds(client: Client, questId: string, opts: { dismissRest?: boolean } = {}): Promise<number> {
  if (opts.dismissRest) {
    const { error } = await client.from("need_suggestions").update({ status: "dismissed" })
      .eq("quest_id", questId).eq("status", "suggested");
    if (error) throw error;
  }
  const { error: optError } = await client.from("need_suggestion_optouts").delete().eq("quest_id", questId);
  if (optError) throw optError;
  const { data, error } = await client.functions.invoke("opportunity-engine", { body: { mode: "quest", quest_id: questId } });
  if (error) throw error;
  return Number(data?.needs_suggested ?? 0);
}

/** « Ne plus suggérer » : l'assistant ne propose plus de besoins pour cette quête, et ce qui attendait est écarté. */
export async function stopNeedSuggestions(client: Client, questId: string, userId: string): Promise<void> {
  const { error } = await client.from("need_suggestion_optouts").insert({ quest_id: questId, decided_by: userId });
  if (error && error.code !== "23505") throw error;
  const { error: dismissError } = await client.from("need_suggestions").update({ status: "dismissed" })
    .eq("quest_id", questId).eq("status", "suggested");
  if (dismissError) throw dismissError;
}
