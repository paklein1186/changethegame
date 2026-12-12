-- Créer une quête depuis l'app échouait : « new row violates row-level security policy
-- "Quest access: visible to its audience" for table "quests" ».
-- Les écrans créent par insert(...).select("id") ; Postgres vérifie alors la règle de lecture sur la
-- nouvelle ligne avant qu'elle soit lisible, et can_view_quest(id) relit la quête par son id :
-- il ne la trouve pas et refuse. La règle lit désormais d'abord le créateur sur la ligne elle-même.
-- Rien ne change pour les lecteurs : le créateur est déjà responsable de sa quête (is_quest_admin).
DROP POLICY IF EXISTS "Quest access: visible to its audience" ON public.quests;
CREATE POLICY "Quest access: visible to its audience" ON public.quests AS RESTRICTIVE FOR SELECT
  USING ((auth.uid() IS NOT NULL AND created_by_user_id = auth.uid()) OR public.can_view_quest(id));
