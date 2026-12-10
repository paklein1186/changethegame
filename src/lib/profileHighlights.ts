type ProfileQuest = { id: string };

/** Select three distinct highlighted quests, stable for one display seed. */
export function selectProfileHighlights<T extends ProfileQuest>(
  quests: readonly T[],
  highlightedQuestIds: readonly string[],
  seed: number,
): T[] {
  const highlightedIds = new Set(highlightedQuestIds);
  const questsById = new Map<string, T>();

  for (const quest of quests) {
    if (highlightedIds.has(quest.id) && !questsById.has(quest.id)) {
      questsById.set(quest.id, quest);
    }
  }

  const selection = [...questsById.values()];
  let state = seed >>> 0;
  for (let i = selection.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    const a = selection[i];
    const b = selection[j];
    if (a && b) {
      selection[i] = b;
      selection[j] = a;
    }
  }

  return selection.slice(0, 3);
}
