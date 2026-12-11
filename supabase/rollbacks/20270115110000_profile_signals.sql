-- Annule 20270115110000_profile_signals.sql : efface tous les signaux transmis et les cas confirmés.
-- Rejouer ensuite 20270115100000_use_case_scores.sql pour retrouver use_case_scores() et use_case_coverage() du lot A.
DO $$ BEGIN PERFORM cron.unschedule('profile-signals-purge-daily'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
DROP FUNCTION IF EXISTS public.purge_expired_profile_signals();
DROP FUNCTION IF EXISTS public.share_profile_signals(jsonb);
DROP FUNCTION IF EXISTS public.confirm_use_cases(text[]);
DROP FUNCTION IF EXISTS public.use_case_scores();
DROP FUNCTION IF EXISTS public.use_case_assistant_signals(uuid);
DROP TABLE IF EXISTS public.profile_signals;
DROP TABLE IF EXISTS public.profile_signal_types;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_confirmed_use_cases_check;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS use_cases_confirmed_at;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS confirmed_use_cases;
