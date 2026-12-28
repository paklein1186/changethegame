/**
 * Chargement étalé de l'accueil (mesure du 28/12 sur un compte actif : 21 requêtes lancées dans la même
 * seconde, les plus simples attendant 4 à 14 s derrière les lourdes, my_guilds_activity passant de 15 ms seule
 * à 12 s). Les widgets montent dans l'ordre de la personne : les premiers tout de suite, les suivants un par un
 * quand la file des requêtes redescend, ou au plus tard après un court délai.
 */

/** Widgets montés tout de suite : le haut de la page. */
export const HOME_FIRST_WIDGETS = 2;
/** Le suivant monte quand il reste au plus ce nombre de requêtes en cours… */
export const HOME_QUEUE_LIMIT = 2;
/** … ou au plus tard après ce délai, pour qu'une requête lente ne bloque pas le bas de la page. */
export const HOME_STEP_MAX_MS = 1500;
/** Intervalle entre deux regards sur la file : laisse au widget qui vient de monter le temps de lancer ses requêtes. */
export const HOME_STEP_CHECK_MS = 150;
/** Les nouvelles de Pi (pastille de son bouton) attendent que la page ait chargé l'essentiel. */
export const PI_NEWS_DELAY_MS = 6000;

/** Le widget suivant peut-il monter ? */
export function nextWidgetReady(fetching: number, waitedMs: number): boolean {
  return fetching <= HOME_QUEUE_LIMIT || waitedMs >= HOME_STEP_MAX_MS;
}

/**
 * L'arrangement est-il connu ? Celui enregistré sur le compte, sinon l'ordre selon le profil : monter l'ordre par
 * défaut en attendant lançait aussi les requêtes de widgets que la personne avait retirés.
 */
export function homeLayoutKnown(widgetsLoading: boolean, saved: unknown, profileLoading: boolean): boolean {
  if (widgetsLoading) return false;
  return saved !== null || !profileLoading;
}
