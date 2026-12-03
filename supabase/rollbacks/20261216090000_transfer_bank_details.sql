-- Retour en arrière de 20261216090000_transfer_bank_details.sql, à lancer à la main.
-- Les coordonnées saisies sont perdues : les recopier d'abord dans les instructions si besoin.
ALTER TABLE public.guild_transfer_settings DROP COLUMN IF EXISTS beneficiary, DROP COLUMN IF EXISTS iban, DROP COLUMN IF EXISTS bic;
NOTIFY pgrst, 'reload schema';
