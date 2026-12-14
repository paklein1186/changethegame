-- Retour en arrière de supabase/migrations/20270117220000_propose_lieu_needs.sql.
-- Les propositions venues de Space2 disparaissent : la contrainte d'origine d'avant ne les accepte pas.
DROP FUNCTION IF EXISTS public.propose_lieu_needs(uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.lieu_need_quests(uuid, text);
DELETE FROM public.assistant_proposals WHERE origin = 'space2';
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_origin_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_origin_check
  CHECK (origin IN ('conversation', 'veille'));
NOTIFY pgrst, 'reload schema';
