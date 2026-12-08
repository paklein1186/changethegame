// Territoires, lieux et organisations d'un chantier Trois-Tiers, reçus dès l'activation de sa quête.
//
// Le site les désigne par leurs identifiants ChangeTheGame (reliance faite à la main côté site) ; rien n'est créé à
// partir d'un nom, pour ne pas doubler un lieu ou une organisation. Une liste mal formée refuse tout l'appel, avant
// d'écrire ; un identifiant introuvable sur CTG est seulement signalé (« inconnu »), pour ne pas bloquer l'activation.
// - Fiches de guilde (lieux…) et organisations (companies) : guild_entity_links avec quest_id, rôle place_concerned,
//   partner, funder ou sponsor (ou lieu_concerne, partenaire, financeur, commanditaire). Mêmes règles que request_quest_link : l'entité donne son accord. Le lien est validé
//   d'emblée seulement si la personne qui active en est responsable ; sinon il attend et ses responsables sont
//   prévenus. Un lien validé se lit avec la quête (règles de guild_entity_links).
// - Territoires : quest_territories, qui suivent la face de la quête ; pas d'accord à demander.
// Ajout seul : un nouvel envoi ne retire ni ne change aucun lien.
import { isGuildAdmin } from "./guild-quests.ts";
import { SyncError } from "./guild-quest-sync.ts";

type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ROLES_LIEN = new Set(["place_concerned", "partner", "funder", "sponsor"]);
const ROLES_FR: Record<string, string> = { lieu_concerne: "place_concerned", partenaire: "partner", financeur: "funder", commanditaire: "sponsor" };
const TYPES = new Set(["GUILD", "COMPANY"]);
const MAX = 100;

export interface LienVerse { type: "GUILD" | "COMPANY"; id: string; role: string }
export interface LiensVerses { liens: LienVerse[]; territoires: string[] }

const refus = (detail: string) => new SyncError("invalid_liens", detail, 422);

/** { entites: [{ type: "GUILD" | "COMPANY", id, role }], territoires: [id] } ; null si le site n'envoie ni l'un ni l'autre. */
export function parseSiteLinks(entites: unknown, territoires: unknown, guildId: string): LiensVerses | null {
  if (entites === undefined && territoires === undefined) return null;
  const l = entites ?? [];
  const t = territoires ?? [];
  if (!Array.isArray(l) || l.length > MAX) throw refus(`entites : liste de ${MAX} au plus`);
  if (!Array.isArray(t) || t.length > MAX) throw refus(`territoires : liste de ${MAX} identifiants au plus`);
  const vus = new Set<string>();
  const out: LienVerse[] = [];
  for (const x of l as Row[]) {
    const type = String(x?.type ?? "").toUpperCase();
    if (!TYPES.has(type)) throw refus("entites.type : GUILD ou COMPANY");
    const id = String(x?.id ?? "");
    if (!UUID.test(id)) throw refus("entites.id : identifiant ChangeTheGame attendu");
    const brut = String(x?.role ?? "");
    const role = ROLES_FR[brut] ?? brut;
    if (!ROLES_LIEN.has(role)) throw refus("entites.role : lieu_concerne, partenaire, financeur ou commanditaire");
    if (type === "GUILD" && id === guildId) throw refus("entites : la guilde de la quête ne se relie pas à elle-même");
    const cle = `${type}:${id}:${role}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push({ type: type as LienVerse["type"], id, role });
  }
  const terr = [...new Set((t as unknown[]).map((x) => String(x ?? "")))];
  if (terr.some((x) => !UUID.test(x))) throw refus("territoires : identifiants ChangeTheGame attendus");
  return { liens: out, territoires: terr };
}

/** Identifiants introuvables sur ChangeTheGame (supprimés compris) ; lecture seule. */
async function introuvables(admin: any, v: LiensVerses): Promise<Set<string>> {
  const out = new Set<string>();
  const existe = async (table: string, ids: string[]) => {
    if (!ids.length) return;
    const { data } = await admin.from(table).select("id, is_deleted").in("id", ids);
    const ok = new Set((data ?? []).filter((r: Row) => !r.is_deleted).map((r: Row) => r.id));
    for (const id of ids) if (!ok.has(id)) out.add(`${table}:${id}`);
  };
  await existe("guilds", [...new Set(v.liens.filter((x) => x.type === "GUILD").map((x) => x.id))]);
  await existe("companies", [...new Set(v.liens.filter((x) => x.type === "COMPANY").map((x) => x.id))]);
  await existe("territories", v.territoires);
  return out;
}

async function responsable(admin: any, l: LienVerse, userId: string | null): Promise<boolean> {
  if (!userId) return false;
  if (l.type === "GUILD") return await isGuildAdmin(admin, l.id, userId);
  const { data } = await admin.rpc("is_company_admin", { _company_id: l.id, _user_id: userId });
  return data === true;
}

/** Ajoute les liens et territoires à une quête déjà vérifiée ; `userId` = la personne qui active, s'il y en a une. */
export async function pushLinks(admin: any, guildId: string, questId: string, v: LiensVerses, userId: string | null) {
  const { data: q } = await admin.from("quests").select("title").eq("id", questId).maybeSingle();
  const absents = await introuvables(admin, v);
  const liens: Row[] = [];
  for (const l of v.liens) {
    if (absents.has(`${l.type === "GUILD" ? "guilds" : "companies"}:${l.id}`)) {
      liens.push({ type: l.type, id: l.id, role: l.role, etat: "inconnu" });
      continue;
    }
    const status = (await responsable(admin, l, userId)) ? "validated" : "pending";
    const { error } = await admin.from("guild_entity_links").insert({
      guild_id: guildId, quest_id: questId, entity_type: l.type, entity_id: l.id, link_type: l.role,
      status, requested_by: "guild", created_by: userId,
    });
    if (error?.code === "23505") { liens.push({ type: l.type, id: l.id, role: l.role, etat: "deja_lie" }); continue; }
    if (error) throw new SyncError("db", error.message ?? "insert failed", 500);
    if (status === "pending") {
      const { error: e2 } = await admin.rpc("notify_entity_admins", {
        p_entity_type: l.type, p_entity_id: l.id, p_type: "QUEST_LINK_REQUESTED", p_title: "Demande de lien",
        p_body: `La quête « ${String(q?.title ?? "?")} » propose de vous y relier.`,
      });
      if (e2) console.log(`[GUILD-QUEST-SYNC] lien en attente sans notification : ${e2.message ?? ""}`);
    }
    liens.push({ type: l.type, id: l.id, role: l.role, etat: status === "validated" ? "valide" : "en_attente" });
  }
  const territoires: Row[] = [];
  for (const id of v.territoires) {
    if (absents.has(`territories:${id}`)) { territoires.push({ id, etat: "inconnu" }); continue; }
    const { error } = await admin.from("quest_territories").insert({ quest_id: questId, territory_id: id });
    if (error && error.code !== "23505") throw new SyncError("db", error.message ?? "insert failed", 500);
    territoires.push({ id, etat: error ? "deja_lie" : "ajoute" });
  }
  return { entites: liens, territoires };
}
