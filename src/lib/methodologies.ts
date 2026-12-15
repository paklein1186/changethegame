import { uiLanguage } from "@/lib/language";
import { matchesSearch } from "@/lib/searchText";
import { methodologySearchText, type TranslatableMethodology } from "@/lib/methodologyText";

/**
 * Méthodologies (décisions de PA, 2026-12-14) : une entité à part, lue sans compte, écrite seulement par les fonctions
 * de la base (`create_methodology`, `update_methodology`, `declare_practice`…), qui lisent l'appelant elles-mêmes.
 * Migration : supabase/migrations/20270117230000_methodologies.sql.
 */

// Rapport au climat et conditions d'usage ajoutés le 2026-12-14 (migration 20270118190000, renumérotée : 090000 puis 180000 étaient pris).
export type FacetKind = "approach" | "hazard" | "scale" | "duration" | "usage";
export const FACET_KINDS: FacetKind[] = ["approach", "hazard", "scale", "duration", "usage"];

export interface MethodologyFacet {
  kind: FacetKind;
  code: string;
  label_i18n: Record<string, string> | null;
  sort_order: number;
}

export interface FacetValue {
  kind: FacetKind;
  code: string;
}

/** Textes en deux langues : afficher par `methodologyTitle` / `methodologySummary` (src/lib/methodologyText.ts). */
export interface MethodologyListItem extends TranslatableMethodology {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  cover_image_url: string | null;
  parent_id: string | null;
  audiences: string[];
  topic_ids: string[];
  facets: FacetValue[];
  practitioners: number;
  recognised: number;
}

export type PracticeStatus = "declared" | "recognised";

export const DEFAULT_LICENSE = "CC BY-SA 4.0";
export const DOCUMENTS_BUCKET = "methodology-documents";

/**
 * Une licence qui n'en est pas encore une : les fiches importées (AGORA) portent « à confirmer avec la source… ».
 * L'écran le dit dans la langue de l'interface au lieu d'écrire « sous licence à confirmer… ».
 */
export const licenseToConfirm = (license: string | null | undefined): boolean =>
  /^\s*(à|a) confirmer\b/i.test(license ?? "");

/** Publics de la grille d'import (écrits en français dans la fiche) : libellé par langue ; tout autre public reste tel quel. */
const AUDIENCE_EN: Record<string, string> = {
  "grand public": "general public",
  enfants: "children",
  jeunes: "young people",
  associations: "non-profits",
  "collectivités": "local authorities",
  entreprises: "businesses",
  "étudiants": "students",
  enseignants: "teachers",
  "tiers-lieux": "third places",
  "experts / techniciens": "experts / technicians",
};

export function audienceLabel(audience: string, lng: string | null | undefined): string {
  if (uiLanguage(lng) === "fr") return audience;
  return AUDIENCE_EN[audience.trim().toLocaleLowerCase()] ?? audience;
}

/** Un lien importé sans titre porte son adresse pour titre : ne pas la répéter en dessous. */
export function documentTitleIsUrl(title: string, url: string | null | undefined): boolean {
  const bare = (v: string) => v.trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase();
  return !!url && bare(title) === bare(url);
}

/** Libellé d'une facette dans la langue de l'interface (repli : français, puis le code). */
export function facetLabel(facet: Pick<MethodologyFacet, "code" | "label_i18n"> | null | undefined, lng: string | null | undefined): string {
  if (!facet) return "";
  const labels = facet.label_i18n ?? {};
  return labels[uiLanguage(lng)] || labels.fr || facet.code;
}

export interface MethodologyFilters {
  search: string;
  topicIds: string[];
  facets: FacetValue[];
  audience: string;
}

export const EMPTY_FILTERS: MethodologyFilters = { search: "", topicIds: [], facets: [], audience: "" };

/**
 * Filtre la liste à l'écran (quelques centaines de fiches au plus) : texte sans casse ni accents (titre et résumé,
 * dans les deux langues), au moins une des maisons choisies, et pour chaque sorte de facette choisie au moins une de
 * ses valeurs (aléa ET échelle ET durée).
 */
export function filterMethodologies(items: MethodologyListItem[], f: MethodologyFilters): MethodologyListItem[] {
  const byKind = new Map<FacetKind, Set<string>>();
  for (const v of f.facets) {
    if (!byKind.has(v.kind)) byKind.set(v.kind, new Set());
    byKind.get(v.kind)!.add(v.code);
  }
  return items.filter((m) => {
    // Le texte se cherche dans ses deux langues : « flood » trouve une fiche écrite en français et traduite.
    const audiences = m.audiences.flatMap((a) => [a, audienceLabel(a, "en")]);
    if (f.search.trim() && !matchesSearch(`${methodologySearchText(m)} ${audiences.join(" ")}`, f.search)) return false;
    if (f.topicIds.length > 0 && !m.topic_ids.some((id) => f.topicIds.includes(id))) return false;
    for (const [kind, codes] of byKind) {
      if (!m.facets.some((v) => v.kind === kind && codes.has(v.code))) return false;
    }
    if (f.audience.trim() && !audiences.some((a) => matchesSearch(a, f.audience))) return false;
    return true;
  });
}

/**
 * Nombre de fiches derrière chaque valeur de facette, compte tenu des autres filtres (PA, 2026-12-15 : des puces sans
 * fiche vidaient la liste et les filtres semblaient cassés). Dans une même facette les valeurs s'ajoutent (« ou ») :
 * le compte d'une valeur ignore donc la sélection de sa propre facette. Clé : `kind:code`.
 */
export function facetCounts(items: MethodologyListItem[], f: MethodologyFilters): Map<string, number> {
  const counts = new Map<string, number>();
  for (const kind of FACET_KINDS) {
    const others = filterMethodologies(items, { ...f, facets: f.facets.filter((v) => v.kind !== kind) });
    for (const m of others) {
      for (const code of new Set(m.facets.filter((v) => v.kind === kind).map((v) => v.code))) {
        counts.set(`${kind}:${code}`, (counts.get(`${kind}:${code}`) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/** Valeurs de facette présentes sur au moins une fiche du catalogue (les autres ne sont pas proposées). Clé : `kind:code`. */
export function usedFacetKeys(items: MethodologyListItem[]): Set<string> {
  return new Set(items.flatMap((m) => m.facets.map((v) => `${v.kind}:${v.code}`)));
}

/**
 * Publics réellement visés par les fiches, du plus fréquent au moins fréquent, une fois chacun (sans casse), avec le
 * nombre de fiches compte tenu des autres filtres : remplace la saisie libre, où « élus » ne trouvait rien.
 */
export function audienceOptions(items: MethodologyListItem[], f: MethodologyFilters): { value: string; total: number; count: number }[] {
  const others = new Set(filterMethodologies(items, { ...f, audience: "" }).map((m) => m.id));
  const byKey = new Map<string, { value: string; total: number; count: number }>();
  for (const m of items) {
    for (const a of new Set(m.audiences.map((x) => x.trim()).filter(Boolean))) {
      const key = a.toLocaleLowerCase();
      const row = byKey.get(key) ?? { value: a, total: 0, count: 0 };
      row.total += 1;
      if (others.has(m.id)) row.count += 1;
      byKey.set(key, row);
    }
  }
  return [...byKey.values()].sort((a, b) => b.total - a.total || a.value.localeCompare(b.value));
}

/** Ajoute ou retire une valeur de facette d'une sélection. */
export function toggleFacet(selected: FacetValue[], value: FacetValue): FacetValue[] {
  const has = selected.some((v) => v.kind === value.kind && v.code === value.code);
  return has ? selected.filter((v) => !(v.kind === value.kind && v.code === value.code)) : [...selected, value];
}

/** Public visé : une ligne par valeur ou des virgules, sans doublon (sans casse), 12 au plus, 60 caractères chacune. */
export function parseAudiences(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,;]+/)) {
    const value = part.trim().slice(0, 60);
    const key = value.toLocaleLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length === 12) break;
  }
  return out;
}

/** Chemin d'un fichier déposé : toujours sous le dossier de la méthodologie (règle du compartiment). */
export function documentPath(methodologyId: string, fileName: string, now = Date.now()): string {
  const clean = fileName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^-+|-+$/g, "")
    .slice(-80) || "document";
  return `${methodologyId}/${now}-${clean}`;
}

/** Message de la base → clé de traduction (`methodologies.errors.*`). */
export function methodologyErrorKey(message: string | null | undefined): string {
  const m = /methodology_[a-z_]+|not_authenticated/.exec(message ?? "");
  return m ? `methodologies.errors.${m[0]}` : "methodologies.errors.generic";
}

export interface PractitionerRow {
  user_id: string;
  status: PracticeStatus;
  note: string | null;
  recognised_at: string | null;
  show_on_entities: boolean;
}

/** Reconnu·es d'abord, puis par date de reconnaissance. */
export function sortPractitioners<T extends PractitionerRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    if (a.status !== b.status) return a.status === "recognised" ? -1 : 1;
    return (a.recognised_at ?? "").localeCompare(b.recognised_at ?? "");
  });
}

/** Qui peut modifier la fiche (même règle que `can_edit_methodology`, pour afficher les boutons ; la base décide). */
export function canEditMethodology(
  m: { created_by: string | null; parent_id: string | null; detached_from_id: string | null },
  stewardIds: string[],
  userId: string | null | undefined,
  isPlatformAdmin = false,
): boolean {
  if (!userId) return false;
  if (isPlatformAdmin || stewardIds.includes(userId)) return true;
  return m.created_by === userId && (m.parent_id !== null || m.detached_from_id !== null);
}

/**
 * « Référencée par … » sur la fiche (demande de PA, 2026-12-15) : la guilde qui rassemble la fiche dans son catalogue
 * (`catalog_guild_id`, AGORA 2030), à côté de l'éditrice, qui reste la source. Le lien ouvre l'onglet Méthodologies de
 * la guilde. Rien quand la guilde du catalogue est aussi l'éditrice (« Publiée par » le dit déjà) ou ne se lit pas.
 */
export function methodologyCatalogMention(m: {
  catalogGuild: { id: string; name: string } | null;
  publisher: { type: "GUILD" | "COMPANY"; id: string } | null;
}): { name: string; href: string } | null {
  const g = m.catalogGuild;
  if (!g || !g.name.trim()) return null;
  if (m.publisher?.type === "GUILD" && m.publisher.id === g.id) return null;
  return { name: g.name, href: `/guilds/${g.id}?tab=methodologies` };
}
