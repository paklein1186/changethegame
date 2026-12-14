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
        if (a.trim().toLowerCase() === b.trim().toLowerCase()) return { id: c.id ?? null, label: String(c.label), status: String(c.status), exact: true };
        const score = capabilitySimilarity(a, b);
        if (score > bestScore) { bestScore = score; best = c; }
      }
    }
  }
  return bestScore >= MERGE_THRESHOLD && best ? { id: best.id ?? null, label: String(best.label), status: String(best.status), exact: false } : null;
}

/**
 * Ce qui part à la base et ce qui reste à montrer à la personne. Preuve ou nuance d'une compétence existante (match
 * « same » ou « refines », PA, 2026-12-14) : part tel quel, la base vérifie que la compétence est bien la sienne. Une
 * nouveauté proche d'une compétence qu'elle a déjà est retenue, avec l'id de celle-ci, pour être renvoyée comme preuve
 * ou nuance, sauf si la personne dit qu'elle diffère.
 */
export function splitProposed(skills = ANY(), existing = ANY()) {
  const send = [];
  const close = [];
  const seen = rows(existing);
  const pick = (s = ANY()) => ({ label: s.label, label_fr: s.label_fr, label_en: s.label_en, category: s.category,
    description: s.description, description_fr: s.description_fr, description_en: s.description_en,
    match: s.match ?? "new", skill_id: s.skill_id, evidence: s.evidence, url: s.url, sector_id: s.sector_id });
  for (const s of rows(skills)) {
    if (s.match === "same" || s.match === "refines") { send.push(pick(s)); continue; }
    const near = s.really_different ? null : closestExisting(s, seen);
    if (near && !near.exact) {
      close.push({ label: String(s.label), close_to: near.label, close_to_id: near.id, its_status: near.status });
      continue;
    }
    send.push(pick(s));
    // Deux formulations proches dans le même envoi : seule la première part.
    seen.push({ label: s.label, label_i18n: { fr: s.label_fr, en: s.label_en }, status: "sent" });
  }
  return { send, close };
}

/**
 * Les compétences d'une personne pour son assistant (list_my_skills), par secteur (PA, 2026-12-13 : un seul classement,
 * les thèmes du site) : chaque secteur avec sa phrase (« ce que je propose ici ») et ses compétences, puis les
 * compétences sans secteur. Les anciens domaines (is_domain) sont écartés.
 */
export function skillsBySector(list = ANY(), topics = ANY(), notes = ANY(), findings = ANY()) {
  const all = rows(list).filter((c) => !c.is_domain);
  // Preuves gardées et nuance en attente par compétence : l'assistant voit ce qui est déjà prouvé.
  const proofs = new Map();
  const nuances = new Set();
  for (const f of rows(findings)) {
    if (f.kind === "proof") proofs.set(String(f.capability_id), (proofs.get(String(f.capability_id)) ?? 0) + 1);
    else if (f.kind === "nuance") nuances.add(String(f.capability_id));
  }
  const names = new Map(rows(topics).map((t) => [String(t.id), String(t.name)]));
  const noteOf = new Map(rows(notes).map((n) => [String(n.topic_id), n]));
  const view = (c = ANY()) => ({
    id: String(c.id),
    label_fr: Object(c.label_i18n ?? {}).fr ?? c.label,
    label_en: Object(c.label_i18n ?? {}).en ?? c.label,
    category: c.category ?? null,
    status: c.status === "inferred" ? "to_confirm" : c.status === "dismissed" ? "removed" : String(c.status),
    proofs: proofs.get(String(c.id)) ?? 0,
    nuance_waiting: nuances.has(String(c.id)),
  });
  const bySector = new Map();
  for (const c of all) {
    if (!c.sector_topic_id) continue;
    const id = String(c.sector_topic_id);
    bySector.set(id, [...(bySector.get(id) ?? []), c]);
  }
  const sectors = [...bySector.entries()].map(([id, caps]) => {
    const note = noteOf.get(id);
    return {
      sector_id: id,
      sector: names.get(id) ?? null,
      // Le secteur est proposé par le moteur tant que la personne ne l'a pas validé.
      sector_status: caps.every((c = ANY()) => c.sector_confirmed) ? "confirmed" : "to_confirm",
      sentence: note ? {
        fr: Object(note.description_i18n ?? {}).fr ?? note.description,
        en: Object(note.description_i18n ?? {}).en ?? null,
        status: note.status === "proposed" ? "to_confirm" : "confirmed",
      } : null,
      skills: caps.map(view),
    };
  }).sort((a, b) => b.skills.length - a.skills.length);
  return { sectors, skills_without_sector: all.filter((c) => !c.sector_topic_id).map(view) };
}
