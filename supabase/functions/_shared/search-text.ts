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

// Toutes les formes d'une lettre de base, accentuées ou non, en minuscules seulement : `imatch` ignore déjà la casse,
// lettres accentuées comprises (vérifié en base le 2026-12-15 : « écologie » trouve « Écologie »). Ajouter les
// majuscules doublait la requête, que les accents encodés dans l'adresse rendent déjà longue.
const VARIANTS: Record<string, string> = {
  a: "aàáâãäåāăą", c: "cçćĉċč", d: "dďđ", e: "eèéêëēĕėęě", g: "gĝğġģ", h: "hĥħ", i: "iìíîïĩīĭįı",
  j: "jĵ", k: "kķ", l: "lĺļľł", n: "nñńņň", o: "oòóôõöøōŏő", r: "rŕŗř", s: "sśŝşšș", t: "tţťŧț",
  u: "uùúûüũūŭůűų", w: "wŵ", y: "yýÿŷ", z: "zźżž",
};
const LIGATURES: Record<string, string> = { oe: "œ", ae: "æ", ss: "ß" };
const SEPARATOR = "[ '’_-]+";

const letterClass = (c: string) => {
  const v = VARIANTS[c];
  return v ? `[${v}]` : c;
};

/**
 * Expression régulière (syntaxe PostgreSQL) qui trouve la recherche quelle que soit la casse et l'accentuation.
 * À utiliser avec l'opérateur `imatch` : `.filter("name", "imatch", searchPattern(q))`.
 * Les espaces, tirets et apostrophes tapés se valent. Chaîne vide si la recherche est vide.
 */
export function searchPattern(term: unknown): string {
  // Guillemets, barres obliques inverses et crochets cassent la syntaxe PostgREST ou la classe de caractères.
  const t = foldSearch(term).replace(/[\\"[\]^%*]/g, " ").replace(/[\s'’_-]+/g, " ").trim().slice(0, 60);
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

/**
 * Longueur au-delà de laquelle une adresse de requête devient fragile : chaque lettre accentuée y prend six caractères
 * encodés ; « gouvernance » cherchée dans les neuf colonnes des méthodologies faisait 8 Ko, et la recherche échouait
 * depuis le connecteur (remarque de PA, 2026-12-15), quand une adresse de requête dépasse 8 Ko avec ses autres
 * paramètres.
 */
export const SEARCH_OR_MAX_LENGTH = 5000;

/**
 * Comme searchOr, mais les colonnes sont données par ordre d'importance et les dernières sont laissées de côté tant
 * que le filtre encodé dépasse `maxLength` (la première est toujours gardée).
 */
export function searchOrWithin(columns: string[] = [""], term: unknown = "", maxLength = SEARCH_OR_MAX_LENGTH): string {
  let kept = columns.slice();
  let filter = searchOr(kept, term);
  while (kept.length > 1 && encodeURIComponent(filter).length > maxLength) {
    kept = kept.slice(0, -1);
    filter = searchOr(kept, term);
  }
  return filter;
}
