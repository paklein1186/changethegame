-- Retour arrière de 20270115190000_assistant_skills.sql. Les compétences proposées par l'assistant et encore à
-- confirmer sont supprimées (elles n'existaient que pour la personne) ; celles qu'elle a confirmées deviennent
-- « manual », comme si elle les avait saisies.
DROP FUNCTION IF EXISTS public.propose_my_skills(jsonb, text);
DELETE FROM public.capabilities WHERE source = 'assistant' AND status <> 'confirmed';
UPDATE public.capabilities SET source = 'manual' WHERE source = 'assistant';
ALTER TABLE public.capabilities DROP CONSTRAINT IF EXISTS capabilities_source_check;
ALTER TABLE public.capabilities ADD CONSTRAINT capabilities_source_check CHECK (source IN ('inferred', 'manual'));
