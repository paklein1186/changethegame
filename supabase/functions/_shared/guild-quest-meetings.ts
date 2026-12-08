// Réunions et décisions de quête créées depuis le site Trois-Tiers (point 3, feu vert de PA du 9/12).
//
// guild-quest-sync vérifie la clé du site et que la quête est reliée au projet ; l'écriture se fait ensuite avec le
// jeton CTG de la personne (client « au nom de la personne »), par site_quest_meeting / site_quest_decision : la base
// vérifie qu'elle est responsable de la quête (ou de sa coordination) et qu'elle peut y écrire, et la réunion ou la
// décision a un vrai auteur. Le `ref` du site rend l'appel rejouable sans doublon.
import { SOURCE, SyncError } from "./guild-quest-sync.ts";

type Row = Record<string, any>;
const REF = /^[0-9A-Za-z_.:-]{1,120}$/;
const txt = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : null);

export function parseRef(ref: unknown): string {
  const r = typeof ref === "string" ? ref : "";
  if (!REF.test(r)) throw new SyncError("invalid_ref", "ref : identifiant du site (lettres, chiffres, _ . : -, 120 au plus)", 422);
  return r;
}

const date = (v: unknown, champ: string): string => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  if (Number.isNaN(t)) throw new SyncError("invalid_date", `${champ} : date ISO attendue`, 422);
  return new Date(t).toISOString();
};

/** { titre, description?, debut, duree_minutes?, lien_visio? } ; les créneaux à choisir ne sont pas encore pris. */
export function parseMeeting(r: unknown): Row {
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new SyncError("invalid_meeting", "reunion attendue", 422);
  const v = r as Row;
  if (v.creneaux !== undefined) {
    throw new SyncError("creneaux_non_pris_en_charge", "créneaux à choisir : pas encore ; créer une décision dont les options sont les dates", 422);
  }
  const titre = txt(v.titre);
  if (!titre || titre.length > 200) throw new SyncError("invalid_meeting", "titre de 1 à 200 caractères", 422);
  const description = txt(v.description);
  if (description === null || description.length > 5000) throw new SyncError("invalid_meeting", "description de 5000 caractères au plus", 422);
  const duree = v.duree_minutes ?? 60;
  if (!Number.isInteger(duree) || duree < 15 || duree > 720) throw new SyncError("invalid_meeting", "duree_minutes : de 15 à 720", 422);
  const visio = v.lien_visio == null || v.lien_visio === "" ? null : String(v.lien_visio);
  if (visio !== null && (!/^https:\/\/\S+$/.test(visio) || visio.length > 500)) throw new SyncError("invalid_meeting", "lien_visio : adresse https", 422);
  return {
    p_title: titre, p_description: description || null, p_starts_at: date(v.debut, "debut"),
    p_duration_minutes: duree, p_visio_link: visio,
  };
}

/** { titre, description?, options?: [2 à 10], echeance?, choix_multiple? } ; sans options : Pour / Contre / Abstention. */
export function parseDecision(d: unknown): Row {
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new SyncError("invalid_decision", "decision attendue", 422);
  const v = d as Row;
  const titre = txt(v.titre);
  if (!titre || titre.length > 300) throw new SyncError("invalid_decision", "titre de 1 à 300 caractères", 422);
  const description = txt(v.description);
  if (description === null || description.length > 5000) throw new SyncError("invalid_decision", "description de 5000 caractères au plus", 422);
  let options: string[] | null = null;
  if (v.options !== undefined && v.options !== null) {
    if (!Array.isArray(v.options)) throw new SyncError("invalid_decision", "options : liste", 422);
    options = v.options.map((o: unknown) => (typeof o === "string" ? o.trim() : ""));
    if (options.length === 0) options = null;
    else if (options.length < 2 || options.length > 10 || options.some((o) => !o || o.length > 200)) {
      throw new SyncError("invalid_decision", "options : de 2 à 10, de 1 à 200 caractères", 422);
    }
  }
  return {
    p_title: titre, p_description: description || null, p_options: options,
    p_closes_at: v.echeance == null ? null : date(v.echeance, "echeance"), p_multi_select: v.choix_multiple === true,
  };
}

/** Appelle la fonction de la base au nom de la personne ; ses refus deviennent des réponses lisibles par le site. */
export async function writeAsPerson(personne: any, fn: "site_quest_meeting" | "site_quest_decision", questId: string, ref: string, args: Row) {
  const { data, error } = await personne.rpc(fn, { p_quest_id: questId, p_source: SOURCE, p_ref: ref, ...args });
  if (!error) return data as Row;
  const detail = String(error.message ?? "");
  if (error.code === "42501") throw new SyncError("pas_autorise", detail, 403);
  if (error.code === "28000" || String(error.code ?? "").startsWith("PGRST30")) throw new SyncError("Not authenticated", detail, 401);
  if (error.code === "P0002") throw new SyncError("gone", detail, 410);
  if (error.code === "22023" || error.code === "22007" || error.code === "22008") throw new SyncError("invalid", detail, 422);
  throw new SyncError("db", detail || "write failed", 500);
}
