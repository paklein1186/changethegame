-- Coordonnées bancaires des virements d'adhésion, en champs séparés.
-- Avant : un seul texte libre (instructions). La personne qui choisit le virement ne voyait souvent rien d'autre que
-- « la guilde vous envoie une facture », et aucune app bancaire ne pouvait lire ce texte. Avec le bénéficiaire et
-- l'IBAN, la page affiche un code QR de virement (norme EPC) que l'app de la banque remplit seule (src/lib/sepaTransfer.ts).
-- Lecture inchangée : les admins de la guilde, et les personnes qui ont un virement en attente auprès d'elle.
-- La clé de l'IBAN est vérifiée à l'écran ; la base n'en vérifie que la forme.
-- Retour en arrière : supabase/rollbacks/20261216090000_transfer_bank_details.sql.
ALTER TABLE public.guild_transfer_settings
  ADD COLUMN IF NOT EXISTS beneficiary text CHECK (char_length(beneficiary) BETWEEN 1 AND 70),
  ADD COLUMN IF NOT EXISTS iban text CHECK (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  ADD COLUMN IF NOT EXISTS bic text CHECK (bic ~ '^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$');
NOTIFY pgrst, 'reload schema';
