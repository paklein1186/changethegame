ALTER TABLE public.profiles ALTER COLUMN preferred_language DROP NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN preferred_language DROP DEFAULT;
NOTIFY pgrst, 'reload schema';