-- Annule 20270115130000_quest_resources.sql : efface toutes les ressources des quêtes.
DROP FUNCTION IF EXISTS public.quest_join_form(uuid);
DROP FUNCTION IF EXISTS public.offer_quest_resources(uuid, jsonb);
DROP TABLE IF EXISTS public.quest_resources;
