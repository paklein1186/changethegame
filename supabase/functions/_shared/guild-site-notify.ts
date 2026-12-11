// Notifications ChangeTheGame demandées par le site (décision de PA du 8/12, 3A + B) : le site n'a pas de service
// d'e-mail ; chaque lundi, il demande à CTG de rappeler aux référent·es ce que le Pilote a repéré à valider.
// Garde-fous : membres de la guilde du site seulement, lien vers le site seulement, une clé ne notifie qu'une fois.

import { siteOrigin, SyncError } from "./guild-quest-sync.ts";

type Row = Record<string, any>;
export const SITE_NOTIFICATION_TYPE = "GUILD_SITE_TO_VALIDATE";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 200;

const text = (v: unknown, max: number, champ: string, requis = true): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) {
    if (requis) throw new SyncError("invalid_notification", `${champ} requis`, 400);
    return null;
  }
  if (s.length > max) throw new SyncError("invalid_notification", `${champ} : ${max} caractères au plus`, 400);
  return s;
};

/** Vérifie tout l'envoi avant d'écrire quoi que ce soit : une notification mal formée refuse l'appel. */
export function parseSiteNotifications(list: unknown, origins: string[]) {
  if (!Array.isArray(list) || list.length === 0) throw new SyncError("invalid_notification", "notifications : une liste non vide", 400);
  if (list.length > MAX) throw new SyncError("invalid_notification", `${MAX} notifications au plus par appel`, 400);
  return list.map((n: Row) => {
    const profil = String(n?.profil_id ?? "");
    if (!UUID.test(profil)) throw new SyncError("invalid_notification", "profil_id invalide", 400);
    const lien = text(n?.lien, 500, "lien")!;
    let origine = "";
    try { const u = new URL(lien); origine = u.protocol === "https:" ? u.origin : ""; } catch { origine = ""; }
    if (!siteOrigin(origine, origins)) throw new SyncError("invalid_notification", "lien : une adresse du site seulement", 400);
    return { profil, titre: text(n?.titre, 140, "titre")!, texte: text(n?.texte, 1000, "texte", false), lien, cle: text(n?.cle, 200, "cle")! };
  });
}

export async function pushSiteNotifications(admin: any, guildId: string, origins: string[], list: unknown) {
  const items = parseSiteNotifications(list, origins);
  const out: { cle: string; etat: "envoyee" | "deja_envoyee" | "hors_guilde" }[] = [];
  for (const n of items) {
    const { data: lien } = await admin.rpc("guild_member_level", { _guild_id: guildId, _user_id: n.profil });
    if (Number(lien ?? 0) < 1) { out.push({ cle: n.cle, etat: "hors_guilde" }); continue; }
    // La clé d'abord : une seconde demande avec la même clé (ou un appel rejoué) bute sur elle.
    const { error: dup } = await admin.from("site_sync_notifications").insert({ guild_id: guildId, cle: n.cle, user_id: n.profil });
    if (dup?.code === "23505") { out.push({ cle: n.cle, etat: "deja_envoyee" }); continue; }
    if (dup) throw new SyncError("db", dup.message ?? "key insert failed", 500);
    const { error } = await admin.from("notifications").insert({
      user_id: n.profil, type: SITE_NOTIFICATION_TYPE, title: n.titre, body: n.texte, deep_link_url: n.lien,
      related_entity_type: "GUILD", related_entity_id: guildId,
    });
    if (error) {
      await admin.from("site_sync_notifications").delete().eq("guild_id", guildId).eq("cle", n.cle);
      throw new SyncError("db", error.message ?? "notification insert failed", 500);
    }
    out.push({ cle: n.cle, etat: "envoyee" });
  }
  return { notifications: out };
}
