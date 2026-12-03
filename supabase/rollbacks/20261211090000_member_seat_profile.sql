-- Annule 20261211090000_member_seat_profile.sql. À lancer à la main, avant le retour en arrière de 20261210090000.
-- Rien n'est perdu : la fonction ne fait que lire. guild-member-profile renvoie alors ces champs à null.
BEGIN;
DROP FUNCTION IF EXISTS public.member_seat_profile(uuid, uuid);
NOTIFY pgrst, 'reload schema';
COMMIT;
