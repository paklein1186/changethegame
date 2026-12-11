-- Retour en arrière de 20270102090000_site_quest_meetings_decisions.sql. Les réunions et décisions déjà créées
-- depuis le site restent ; seuls leur identifiant du site et les fonctions disparaissent.
DROP FUNCTION IF EXISTS public.site_quest_decision(uuid, text, text, text, text, text[], timestamptz, boolean);
DROP FUNCTION IF EXISTS public.site_quest_meeting(uuid, text, text, text, text, timestamptz, integer, text);
DROP FUNCTION IF EXISTS public.site_quest_write_check(uuid, text, text);
DROP INDEX IF EXISTS public.uq_decision_polls_external;
DROP INDEX IF EXISTS public.uq_rituals_quest_external;
ALTER TABLE public.decision_polls DROP COLUMN IF EXISTS external_ref, DROP COLUMN IF EXISTS external_source;
ALTER TABLE public.rituals DROP COLUMN IF EXISTS external_ref, DROP COLUMN IF EXISTS external_source;
