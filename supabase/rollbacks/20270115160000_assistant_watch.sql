-- Annule 20270115160000_assistant_watch.sql : efface les veilles et les propositions de projets et d'acteurs.
-- Remettre ensuite save_assistant_proposals, assistant_can_propose, guard_assistant_proposal et
-- home_pending_actions() de 20270115150000_assistant_proposals.sql.
DROP TABLE IF EXISTS public.assistant_watches;
DROP FUNCTION IF EXISTS public.guard_assistant_watch();
DROP FUNCTION IF EXISTS public.save_assistant_proposals(uuid, jsonb, text, text, uuid);
DROP FUNCTION IF EXISTS public.assistant_can_propose(uuid, uuid, text, uuid);
DELETE FROM public.assistant_proposals WHERE kind IN ('projet', 'acteur') OR quest_id IS NULL OR status = 'a_inviter';
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_target_check;
ALTER TABLE public.assistant_proposals DROP COLUMN IF EXISTS guild_id;
ALTER TABLE public.assistant_proposals DROP COLUMN IF EXISTS source_visibility;
ALTER TABLE public.assistant_proposals ALTER COLUMN quest_id SET NOT NULL;
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_kind_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_kind_check CHECK (kind IN ('besoin', 'ressource', 'nouvelle', 'tache'));
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_status_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_status_check CHECK (status IN ('pending', 'applied', 'auto_applied', 'dismissed'));
ALTER TABLE public.assistant_settings DROP COLUMN IF EXISTS auto_internal;
