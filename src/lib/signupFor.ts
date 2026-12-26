/**
 * Lien « s'inscrire puis revenir ici » : un visiteur qui veut agir (s'inscrire à une formation, réserver, suivre)
 * passe par l'inscription et revient sur la page, au lieu d'un refus ou d'un toast d'erreur.
 */
export function signupFor(path: string): string {
  return `/signup?redirect=${encodeURIComponent(path)}`;
}

export function loginFor(path: string): string {
  return `/login?redirect=${encodeURIComponent(path)}`;
}
