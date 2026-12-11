-- Retour arrière de 20270114130000_quest_nature_methodology.sql.
-- Les quêtes « Méthodologie » redeviennent des projets : la règle d'avant ne connaît pas cette nature.
DROP FUNCTION IF EXISTS public.methodology_quests(integer);
UPDATE public.quests SET quest_nature = 'PROJECT' WHERE quest_nature = 'METHODOLOGY';
ALTER TABLE public.quests DROP CONSTRAINT IF EXISTS quest_nature_valid;
ALTER TABLE public.quests ADD CONSTRAINT quest_nature_valid CHECK (quest_nature IN (
  'IDEA', 'PROJECT', 'MISSION', 'ACTION', 'EVENT', 'LEARNING',
  'SERVICE', 'RESOURCE', 'FUNDING', 'PARTNERSHIP', 'CONTACT', 'PLACE'
)) NOT VALID;
