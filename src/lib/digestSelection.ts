type DigestMatch = { match_id: string; my_verdict: string | null };

/** The same rows in an order drawn from the seed: stable for one display, renewed by a new seed. */
export function seededShuffle<T>(rows: readonly T[], seed: number): T[] {
  const result = [...rows];
  let state = seed >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a && b) { result[i] = b; result[j] = a; }
  }
  return result;
}

/** Stable for one display; a new seed renews the selection without changing match scores. */
export function digestSelection<T extends DigestMatch>(rows: readonly T[], seed: number): T[] {
  return seededShuffle(rows.filter((row) => row.my_verdict !== "not_relevant"), seed);
}
/**
 * Les premières cartes d'un digest ne se répètent pas : une même personne proposée pour deux de mes quêtes,
 * ou une même quête pour deux de mes compétences, n'apparaît qu'une fois tant qu'il reste d'autres choix.
 * Les doublons passent ensuite, dans leur ordre ; rien n'est retiré.
 */
export function diversifyFirst<T>(rows: readonly T[], keyOf: (row: T) => string): T[] {
  const seen = new Set<string>();
  const first: T[] = [];
  const later: T[] = [];
  for (const row of rows) {
    const key = keyOf(row);
    if (seen.has(key)) later.push(row);
    else { seen.add(key); first.push(row); }
  }
  return [...first, ...later];
}
