/**
 * Un compte supprimé n'a plus de profil : ses publications, commentaires, messages et contributions restent, avec
 * un identifiant qui ne mène plus à personne (décision de PA du 2026-12-15). Aucun champ de contenu ne reçoit
 * « Compte supprimé » ; c'est l'écran qui l'affiche quand l'auteur n'a pas de profil.
 *
 * Les profils sont lisibles par tous : un auteur cherché et pas trouvé est un compte supprimé.
 */
import type { TFunction } from "i18next";

export interface NamedPerson {
  name?: string | null;
}

/** Le texte affiché à la place du nom d'un compte supprimé. */
export function deletedAccountLabel(t: TFunction): string {
  return t("deletedAccount.name");
}

/**
 * Le nom d'une personne, ou « Compte supprimé » quand elle n'a plus de profil. Une personne qui a un profil sans nom
 * reçoit `unnamed` (par défaut le même texte que le reste de l'écran donnait déjà : « ? »).
 */
export function personName(person: NamedPerson | null | undefined, t: TFunction, unnamed = "?"): string {
  if (!person) return deletedAccountLabel(t);
  const name = person.name?.trim();
  return name ? name : unnamed;
}

/** L'initiale à mettre dans l'avatar : celle du nom, ou « ? ». */
export function personInitial(person: NamedPerson | null | undefined): string {
  const name = person?.name?.trim();
  return name ? name[0] : "?";
}

/** Vrai quand la personne cherchée n'a pas (ou plus) de profil. */
export function isDeletedAccount(person: NamedPerson | null | undefined): boolean {
  return !person;
}
