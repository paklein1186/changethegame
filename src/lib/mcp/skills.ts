/**
 * Lot 4 du connecteur : repérer, avant d'écrire, les compétences proposées qui ressemblent à une compétence que la
 * personne a déjà (même mesure que la fusion des doublons, capabilityMerge). La base écarte les noms identiques
 * (propose_my_skills) ; ici on écarte aussi les formulations proches, sauf si la personne dit qu'elles diffèrent.
 *
 * esbuild efface les annotations au regroupement : valeurs par défaut typées (ANY()).
 */
import { capabilitySimilarity, MERGE_THRESHOLD } from "../capabilityMerge";

const ANY = (): any => JSON.parse("null");
const rows = (x = ANY()) => Array.from(Object(Array.isArray(x) ? x : []), (r) => Object(r));

/** Tous les noms d'une compétence : son libellé et ses traductions. */
function names(c = ANY()) {
  const i18n = Object(c.label_i18n ?? {});
  return [c.label, i18n.fr, i18n.en, c.label_fr, c.label_en].filter((n) => typeof n === "string" && n.trim().length > 1).map((n) => String(n));
}

export function closestExisting(skill = ANY(), existing = ANY()) {
  let best = null;
  let bestScore = 0;
  for (const c of rows(existing)) {
    for (const a of names(skill)) {
      for (const b of names(c)) {
        // Même nom : la base l'écarte elle-même et dit pourquoi (déjà confirmée, à confirmer, retirée).
        if (a.trim().toLowerCase() === b.trim().toLowerCase()) return { label: String(c.label), status: String(c.status), exact: true };
        const score = capabilitySimilarity(a, b);
        if (score > bestScore) { bestScore = score; best = c; }
      }
    }
  }
  return bestScore >= MERGE_THRESHOLD && best ? { label: String(best.label), status: String(best.status), exact: false } : null;
}

/** Ce qui part à la base et ce qui reste à montrer à la personne (proche d'une compétence qu'elle a déjà). */
export function splitProposed(skills = ANY(), existing = ANY()) {
  const send = [];
  const close = [];
  const seen = rows(existing);
  for (const s of rows(skills)) {
    const near = s.really_different ? null : closestExisting(s, seen);
    if (near && !near.exact) {
      close.push({ label: String(s.label), close_to: near.label, its_status: near.status });
      continue;
    }
    send.push({ label: s.label, label_fr: s.label_fr, label_en: s.label_en, category: s.category, description: s.description, description_fr: s.description_fr, description_en: s.description_en });
    // Deux formulations proches dans le même envoi : seule la première part.
    seen.push({ label: s.label, label_i18n: { fr: s.label_fr, en: s.label_en }, status: "sent" });
  }
  return { send, close };
}

/**
 * Les compétences d'une personne pour son assistant (list_my_skills) : les domaines avec leurs compétences, puis
 * les compétences seules. Chaque compétence garde son id, ses libellés français et anglais et son statut.
 */
export function skillsWithDomains(list = ANY()) {
  const all = rows(list);
  const view = (c = ANY()) => ({
    id: String(c.id),
    label_fr: Object(c.label_i18n ?? {}).fr ?? c.label,
    label_en: Object(c.label_i18n ?? {}).en ?? c.label,
    category: c.category ?? null,
    status: c.status === "inferred" ? "to_confirm" : c.status === "dismissed" ? "removed" : String(c.status),
  });
  const domains = all.filter((c) => c.is_domain).map((d) => ({
    ...view(d),
    skills: all.filter((c) => !c.is_domain && c.domain_id === d.id).map(view),
    // Un domaine proposé, pas encore confirmé : les compétences qu'il regrouperait.
    proposed_skill_ids: Array.isArray(d.proposed_members) ? d.proposed_members : undefined,
  }));
  const inDomain = new Set(all.filter((c) => !c.is_domain && c.domain_id && all.some((d) => d.id === c.domain_id)).map((c) => c.id));
  return { domains, skills: all.filter((c) => !c.is_domain && !inDomain.has(c.id)).map(view) };
}
