-- Supprimer et restaurer une guilde ou une quête par une fonction, plus par une écriture directe (retour de PA, 11/12 :
-- « new row violates row-level security policy for table "guilds" »). La règle de lecture des guildes cache les
-- guildes supprimées : une fois is_deleted écrit, la ligne n'est plus visible et Postgres refuse la mise à jour qui la
-- relit. Même chose pour un responsable de quête qui n'en est pas le créateur. La fonction décide des droits :
-- - supprimer une guilde : ses admins, ou un admin de la plateforme ; une quête : ses responsables (is_quest_admin),
--   ou un admin de la plateforme ;
-- - restaurer : un admin de la plateforme seulement.
-- guard_guild_deletion refuse toujours de supprimer une guilde aux adhésions ou sièges payés en cours.

CREATE OR REPLACE FUNCTION public.set_entity_deleted(p_kind text, p_id uuid, p_deleted boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_platform boolean := public.is_platform_superadmin(auth.uid());
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF p_kind NOT IN ('guild', 'quest') OR p_deleted IS NULL THEN RAISE EXCEPTION 'Demande invalide' USING ERRCODE = '22023'; END IF;
  IF NOT p_deleted AND NOT v_platform THEN
    RAISE EXCEPTION 'Seul un admin de la plateforme restaure une guilde ou une quête' USING ERRCODE = '42501';
  END IF;

  IF p_kind = 'guild' THEN
    IF NOT EXISTS (SELECT 1 FROM guilds WHERE id = p_id) THEN RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002'; END IF;
    IF p_deleted AND NOT (v_platform OR public.is_guild_admin(p_id, v_uid)) THEN
      RAISE EXCEPTION 'Seuls les administrateurs de la guilde la suppriment' USING ERRCODE = '42501';
    END IF;
    UPDATE guilds SET is_deleted = p_deleted, deleted_at = CASE WHEN p_deleted THEN now() END WHERE id = p_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_id) THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
    IF p_deleted AND NOT (v_platform OR public.is_quest_admin(p_id, v_uid)) THEN
      RAISE EXCEPTION 'Seuls les responsables de la quête la suppriment' USING ERRCODE = '42501';
    END IF;
    UPDATE quests SET is_deleted = p_deleted, deleted_at = CASE WHEN p_deleted THEN now() END WHERE id = p_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_entity_deleted(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_entity_deleted(text, uuid, boolean) TO authenticated;

-- Ce qui a été supprimé, pour que les admins de la plateforme le retrouvent et le restaurent : une guilde supprimée
-- n'est plus lisible par personne, admins compris.
CREATE OR REPLACE FUNCTION public.deleted_entities()
RETURNS TABLE (kind text, id uuid, name text, deleted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_platform_superadmin(auth.uid()) THEN
    RAISE EXCEPTION 'Réservé aux admins de la plateforme' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT * FROM (
      SELECT 'guild'::text, g.id, g.name, g.deleted_at FROM guilds g WHERE g.is_deleted
      UNION ALL
      SELECT 'quest'::text, q.id, q.title, q.deleted_at FROM quests q WHERE q.is_deleted
    ) d
    ORDER BY d.deleted_at DESC NULLS LAST
    LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION public.deleted_entities() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deleted_entities() TO authenticated;
