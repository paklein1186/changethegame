// Versement du cadre d'un chantier Trois-Tiers dans sa quête, à l'activation (décisions de PA du 8/12).
//
// Le site tient le cadre avant la quête ; il le verse une seule fois, avec son numéro de version, sa date de
// publication et le mode d'entrée du chantier. Ensuite le cadre vit dans ChangeTheGame : les versions suivantes se
// publient sur CTG (publish_quest_cadre) et continuent la numérotation ; un second versement ne change rien
// (« deja_verse »), même si le site a publié une autre version entre-temps.
// La base vérifie à nouveau chaque rubrique (quest_cadre_modalites_ok) ; on vérifie ici d'abord, pour refuser avant
// d'écrire quoi que ce soit, y compris avant de créer la quête.
// Avec le cadre, un contrat de quête en brouillon, pré-rempli à partir de lui (décision de PA : le cadre est
// l'antichambre du contrat), au nom de la personne qui active : elle seule peut le modifier, puis l'envoyer à la
// signature. Pas de brouillon si la quête a déjà un contrat.
import { SyncError } from "./guild-quest-sync.ts";

type Row = Record<string, any>;
export const MODES_ENTREE = new Set(["ouvert", "sous_validation", "ferme"]);
const CHOIX: Record<string, Set<string>> = {
  reunions: new Set(["aucune", "ponctuelles", "regulieres"]),
  enveloppe: new Set(["absente", "prevue"]),
  confidentialite_niveau: new Set(["ouverte", "interne", "intime"]),
  type_groupe: new Set(["transparent", "semi_transparent", "ferme"]),
};
const TEXTES = new Set(["reunions_note", "attentes", "confidentialite", "qui_peut_entrer", "duree", "sortie"]);
const MAX = 2000;

export interface CadreVerse {
  version: number;
  intention: string;
  modalites: Row;
  pressenties: string[];
  published_at: string;
}

const refus = (detail: string) => new SyncError("invalid_cadre", detail, 422);

/**
 * Cadre tel que le site le verse : { version?, intention, modalites, personnes_pressenties? (ou pressenties),
 * publie_le? }. Version 1 et maintenant par défaut. `modalites.mode_entree` est accepté et rendu à part.
 */
export function parseSiteCadre(c: unknown, now = Date.now()): CadreVerse & { mode_entree: string | null } {
  if (!c || typeof c !== "object" || Array.isArray(c)) throw refus("cadre attendu");
  const v = { ...(c as Row) };
  v.version ??= 1;
  if (!Number.isInteger(v.version) || v.version < 1 || v.version > 10000) throw refus("version : entier à partir de 1");
  const intention = typeof v.intention === "string" ? v.intention.trim() : v.intention == null ? "" : null;
  if (intention === null || intention.length > MAX) throw refus(`intention : texte de ${MAX} caractères au plus`);
  const m = v.modalites ?? {};
  if (typeof m !== "object" || Array.isArray(m)) throw refus("modalites : objet attendu");
  const { mode_entree, ...rubriques } = m as Row;
  const modalites: Row = {};
  for (const [k, val] of Object.entries(rubriques)) {
    if (val === null || val === undefined || val === "") continue;
    if (CHOIX[k]) {
      if (!CHOIX[k].has(String(val))) throw refus(`modalites.${k} : ${[...CHOIX[k]].join(", ")}`);
      modalites[k] = String(val);
    } else if (TEXTES.has(k)) {
      if (typeof val !== "string" || val.length > MAX) throw refus(`modalites.${k} : texte de ${MAX} caractères au plus`);
      modalites[k] = val;
    } else {
      throw refus(`modalites.${k} : rubrique inconnue`);
    }
  }
  const p = v.personnes_pressenties ?? v.pressenties ?? [];
  if (!Array.isArray(p) || p.length > 100) throw refus("pressenties : liste de 100 noms au plus");
  const pressenties = p.map((x) => (typeof x === "string" ? x.trim() : ""));
  if (pressenties.some((x) => x.length < 1 || x.length > 200)) throw refus("pressenties : noms de 1 à 200 caractères");
  const t = v.publie_le === undefined || v.publie_le === null ? now : typeof v.publie_le === "string" ? Date.parse(v.publie_le) : NaN;
  if (Number.isNaN(t) || t > now + 5 * 60_000) throw refus("publie_le : date ISO passée");
  return {
    version: v.version, intention, modalites, pressenties, published_at: new Date(t).toISOString(),
    mode_entree: parseEntryMode(mode_entree),
  };
}

export function parseEntryMode(mode: unknown): string | null {
  if (mode === undefined || mode === null) return null;
  if (!MODES_ENTREE.has(String(mode))) throw refus("mode_entree : ouvert, sous_validation ou ferme");
  return String(mode);
}

/**
 * Verse le cadre (et le mode d'entrée) dans une quête qui n'en a pas encore. La quête doit déjà être vérifiée
 * (reliée au projet, dans la guilde). Rejouer l'appel ne change rien.
 */
export async function pushCadre(admin: any, questId: string, cadre: CadreVerse, mode: string | null, publiePar: string | null,
  contratPar: string | null = publiePar) {
  const { data: deja } = await admin.from("quest_cadres").select("version").eq("quest_id", questId).limit(1);
  if ((deja ?? []).length) return { etat: "deja_verse" };
  const { error } = await admin.from("quest_cadres").insert({
    quest_id: questId, version: cadre.version, intention: cadre.intention, modalites: cadre.modalites,
    pressenties: cadre.pressenties, published_at: cadre.published_at, published_by: publiePar, source: "site",
  });
  // Course avec un autre versement, ou une version publiée sur CTG entre-temps : celle qui est là fait foi.
  if (error?.code === "23505" || error?.code === "22023") return { etat: "deja_verse" };
  if (error?.code === "23514") throw refus(error.message ?? "cadre refusé par la base");
  if (error) throw new SyncError("db", error.message ?? "insert failed", 500);
  // Le mode suit le chantier seulement avec le versement : ensuite il se règle sur CTG (set_quest_entry_mode).
  if (mode) {
    const { error: e2 } = await admin.from("quests").update({ entry_mode: mode }).eq("id", questId);
    if (e2) throw new SyncError("db", e2.message ?? "update failed", 500);
  }
  return { etat: "verse", version: cadre.version, mode_entree: mode, contrat: await draftContract(admin, questId, cadre, contratPar) };
}

const LIBELLES: [string, string][] = [
  ["reunions", "Réunions"], ["reunions_note", "Réunions (précisions)"], ["enveloppe", "Enveloppe"], ["attentes", "Attentes"],
  ["confidentialite_niveau", "Confidentialité"], ["confidentialite", "Usage des contenus"], ["type_groupe", "Type de groupe"],
  ["qui_peut_entrer", "Qui peut entrer"], ["duree", "Durée"], ["sortie", "Conditions de sortie"],
];
const VALEURS: Record<string, string> = {
  aucune: "aucune", ponctuelles: "ponctuelles", regulieres: "régulières", absente: "pas d'enveloppe", prevue: "prévue (à décider dans ce contrat)",
  ouverte: "ouverte", interne: "interne", intime: "intime", transparent: "transparent", semi_transparent: "semi-transparent", ferme: "fermé",
};
const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br/>");

/** Corps du brouillon : l'intention et les modalités du cadre, à compléter (enveloppe, répartition, sortie). */
export function contractDraftHtml(cadre: CadreVerse): string {
  const lignes = LIBELLES.filter(([k]) => cadre.modalites[k] !== undefined)
    .map(([k, l]) => `<li><strong>${l}</strong> : ${html(VALEURS[cadre.modalites[k]] ?? String(cadre.modalites[k]))}</li>`);
  return [
    `<p><em>Brouillon pré-rempli à partir du cadre (version ${cadre.version}). À compléter par les responsables avant l'envoi à la signature.</em></p>`,
    `<h3>Intention</h3>`, `<p>${cadre.intention ? html(cadre.intention) : "<em>à écrire</em>"}</p>`,
    `<h3>Modalités du cadre</h3>`, lignes.length ? `<ul>${lignes.join("")}</ul>` : `<p><em>aucune</em></p>`,
    `<h3>Enveloppe et répartition</h3>`, `<p><em>à décider dans ce contrat</em></p>`,
  ].join("\n");
}

async function draftContract(admin: any, questId: string, cadre: CadreVerse, auteur: string | null) {
  const { data: deja } = await admin.from("quest_contracts").select("id").eq("quest_id", questId).limit(1);
  if ((deja ?? []).length) return { etat: "deja_un_contrat" };
  const { data: q } = await admin.from("quests").select("title").eq("id", questId).maybeSingle();
  const { data, error } = await admin.from("quest_contracts").insert({
    quest_id: questId, title: `Contrat — ${String(q?.title ?? "quête").slice(0, 180)}`, status: "draft",
    content: { html: contractDraftHtml(cadre), cadre_version: cadre.version }, created_by: auteur,
  }).select("id").single();
  if (error) throw new SyncError("db", error.message ?? "contract insert failed", 500);
  return { etat: "brouillon", id: data?.id };
}
