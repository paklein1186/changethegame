-- Langue du profil : vide tant que la personne ne l'a pas choisie.
-- Avant : NOT NULL DEFAULT 'en'. Chaque nouveau compte recevait l'anglais, et l'application passe à la langue du profil
-- dès la connexion : une personne arrivée en français d'un site sœur (Trois-Tiers) basculait en anglais à la création
-- de son compte. Désormais, à la première connexion, l'application enregistre la langue de l'écran (navigateur, ou
-- choisie sur la page) dans le profil (src/lib/language.ts).
-- Les profils existants gardent leur valeur : on ne sait pas lesquels avaient choisi l'anglais.
-- Les fonctions serveur qui lisent la langue ont déjà une valeur de repli pour NULL.
-- Retour en arrière : supabase/rollbacks/20261215090000_profile_language_unset.sql.
ALTER TABLE public.profiles ALTER COLUMN preferred_language DROP NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN preferred_language DROP DEFAULT;
NOTIFY pgrst, 'reload schema';
