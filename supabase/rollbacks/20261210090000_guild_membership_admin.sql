-- Annule 20261210090000_guild_membership_admin.sql. À lancer à la main, avant le retour en arrière de 20261209090000.
-- Rien n'est perdu : la fonction ne fait que lire.
BEGIN;
DROP FUNCTION IF EXISTS public.guild_membership_overview(uuid);
NOTIFY pgrst, 'reload schema';
COMMIT;
