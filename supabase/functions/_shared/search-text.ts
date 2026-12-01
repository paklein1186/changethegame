/**
 * Recherche tolérante : ni la casse ni les accents ne comptent (« y » trouve « ÿ », « liege » trouve « Liège »,
 * « coeur » trouve « cœur », « saint gilles » trouve « Saint-Gilles »).
 *
 * - foldSearch / matchesSearch : pour filtrer une liste déjà chargée dans le navigateur.
 * - searchPattern / searchOr : pour filtrer dans la base (opérateur PostgREST `imatch`, expression régulière
 *   sans distinction de casse), là où `ilike` ne savait pas ignorer les accents.
 *
 * Aucune dépendance : ce fichier est aussi inclus dans les fonctions serveur (connecteur MCP généré depuis
 * src/lib/mcp) et recopié dans supabase/functions/_shared/search-text.ts (Pi). Le test
 * src/lib/__tests__/searchText.test.ts vérifie que les deux copies répondent pareil.
 */

// Lettres que la décomposition Unicode (NFD) ne sépare pas de leur accent.
const SPECIAL: Record<string, string> = {
  "œ": "oe", "Œ": "oe", "æ": "ae", "Æ": "ae", "ß": "ss", "ø": "o", "Ø": "o", "ł": "l", "Ł": "l",
  "đ": "d", "Đ": "d", "ħ": "h", "Ħ": "h", "ı": "i", "ŧ": "t", "Ŧ": "t",
};

/** Texte ramené à sa forme de recherche : minuscules, sans accents, ligatures dépliées. */
export function foldSearch(value: unknown): string {
  return String(value ?? "")
    .replace(/[œŒæÆßøØłŁđĐħĦıŧŦ]/g, (c) => SPECIAL[c])
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Le texte contient-il la recherche, sans tenir compte de la casse ni des accents ? (absent : non) */
export function matchesSearch(haystack: unknown, needle: unknown): boolean {
  if (haystack === null || haystack === undefined) return false;
  return foldSearch(haystack).includes(foldSearch(needle));
}

// Toutes les formes d'une lettre de base, accentuées ou non (minuscules ; les majuscules sont ajoutées plus bas).
const VARIANTS: Record<string, string> = {
  a: "aàáâãäåāăą", c: "cçćĉċč", d: "dďđ", e: "eèéêëēĕėęě", g: "gĝğġģ", h: "hĥħ", i: "iìíîïĩīĭįı",
  j: "jĵ", k: "kķ", l: "lĺļľł", n: "nñńņň", o: "oòóôõöøōŏő", r: "rŕŗř", s: "sśŝşšș", t: "tţťŧț",
  u: "uùúûüũūŭůűų", w: "wŵ", y: "yýÿŷ", z: "zźżž",
};
const LIGATURES: Record<string, string> = { oe: "œŒ", ae: "æÆ", ss: "ß" };
const SEPARATOR = "[ '’_-]+";

const letterClass = (c: string) => {
  const v = VARIANTS[c];
  return v ? `[${v}${v.toUpperCase()}]` : c;
};

/**
 * Expression régulière (syntaxe PostgreSQL) qui trouve la recherche quelle que soit la casse et l'accentuation.
 * À utiliser avec l'opérateur `imatch` : `.filter("name", "imatch", searchPattern(q))`.
 * Les espaces, tirets et apostrophes tapés se valent. Chaîne vide si la recherche est vide.
 */
export function searchPattern(term: unknown): string {
  // Guillemets, barres obliques inverses et crochets cassent la syntaxe PostgREST ou la classe de caractères.
  const t = foldSearch(term).replace(/[\\"[\]^%*]/g, " ").replace(/[\s'’_-]+/g, " ").trim().slice(0, 100);
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    const pair = t.slice(i, i + 2);
    if (LIGATURES[pair]) {
      out += `(${letterClass(pair[0])}${letterClass(pair[1])}|[${LIGATURES[pair]}])`;
      i++;
    } else if (c === " ") out += SEPARATOR;
    else if (/[a-z0-9]/.test(c)) out += letterClass(c);
    else out += `[${c}]`; // ponctuation ou autre alphabet : pris tel quel, sans rôle dans l'expression
  }
  return out;
}

/**
 * Filtre `or` PostgREST : la recherche dans l'une des colonnes, sans casse ni accents.
 * `.or(searchOr(["title", "description"], q))`
 */
export function searchOr(columns: string[], term: unknown): string {
  const p = searchPattern(term);
  return columns.map((c) => `${c}.imatch."${p}"`).join(",");
}
