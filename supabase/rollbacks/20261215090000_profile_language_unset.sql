-- Retour en arrière de 20261215090000_profile_language_unset.sql, à lancer à la main.
-- Les profils sans langue reçoivent l'anglais, comme avant.
UPDATE public.profiles SET preferred_language = 'en' WHERE preferred_language IS NULL;
ALTER TABLE public.profiles ALTER COLUMN preferred_language SET DEFAULT 'en';
ALTER TABLE public.profiles ALTER COLUMN preferred_language SET NOT NULL;
NOTIFY pgrst, 'reload schema';
