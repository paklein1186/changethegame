-- Annule 20270112140000_entity_deletion_rpc.sql
DROP FUNCTION IF EXISTS public.deleted_entities();
DROP FUNCTION IF EXISTS public.set_entity_deleted(text, uuid, boolean);
