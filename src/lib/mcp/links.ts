/**
 * Liens du connecteur vers changethegame (demande de PA du 2026-12-12) : chaque outil renvoie l'adresse de ce qu'il
 * a lu ou écrit, et une suite d'action possible sur la plateforme (`next_steps`), pour que l'assistant mène la
 * personne là où elle agit plutôt que de s'arrêter à la réponse.
 *
 * esbuild efface les annotations au regroupement : chaque paramètre a une valeur par défaut.
 */
export const SITE = "https://changethegame.xyz";
const ANY = (): any => JSON.parse("null");

const withTab = (path = "", tab = "") => SITE + path + (tab ? `?tab=${tab}` : "");

export const questUrl = (id = "", tab = "") => withTab(`/quests/${id}`, tab);
export const guildUrl = (id = "", tab = "") => withTab(`/guilds/${id}`, tab);
export const userUrl = (id = "") => `${SITE}/users/${id}`;

export const PAGES = {
  home: `${SITE}/`,
  space: `${SITE}/work`,
  tasks: `${SITE}/work?tab=tasks`,
  assistant: `${SITE}/work?tab=assistant`,
  profileSettings: `${SITE}/me?tab=profile`,
  visibility: `${SITE}/me?tab=privacy`,
  integrate: `${SITE}/integrer`,
  explore: `${SITE}/explore`,
};

/** Ajoute l'adresse de chaque ligne (quête, guilde…), sans rien retirer de ce que la base a renvoyé. */
export function withUrls(rows = ANY(), url = (_id = "") => "", idKey = "id") {
  return Array.from(Object(Array.isArray(rows) ? rows : []), (r) => {
    const row = Object(r);
    return { ...row, url: url(String(row[idKey] ?? "")) };
  });
}
