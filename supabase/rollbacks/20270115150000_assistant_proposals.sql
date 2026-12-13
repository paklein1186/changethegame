-- Annule 20270115150000_assistant_proposals.sql : efface les propositions et les réglages de l'assistant.
-- Remettre d'abord home_pending_actions() de 20270112130000_guild_quest_proposals.sql (sans la branche assistant_proposal).
DROP FUNCTION IF EXISTS public.save_assistant_proposals(uuid, jsonb, text, text);
DROP FUNCTION IF EXISTS public.assistant_can_propose(uuid, text, uuid);
DROP TABLE IF EXISTS public.assistant_proposals;
DROP FUNCTION IF EXISTS public.guard_assistant_proposal();
DROP TABLE IF EXISTS public.assistant_settings;
