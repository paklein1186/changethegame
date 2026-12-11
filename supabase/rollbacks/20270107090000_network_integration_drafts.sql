-- Annule 20270107090000_network_integration_drafts.sql : supprime les brouillons et traces d'intégration.
DO $$
BEGIN
  PERFORM cron.unschedule('integration-drafts-purge-daily');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
DROP FUNCTION IF EXISTS public.purge_integration_drafts();
DROP FUNCTION IF EXISTS public.finish_integration(uuid, uuid, jsonb);
DROP FUNCTION IF EXISTS public.find_integration_matches(text, text);
DROP FUNCTION IF EXISTS public.save_integration_draft(jsonb, text);
DROP TABLE IF EXISTS public.integration_records;
DROP TABLE IF EXISTS public.integration_drafts;
