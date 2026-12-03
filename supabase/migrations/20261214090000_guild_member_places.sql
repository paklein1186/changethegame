-- Lieux adhérents d'une guilde, en lecture publique (Handbook Trois-Tiers du 3/12, décision de PA du 3/12 : option A).
-- « Lieux à soutenir » du site de la guilde ne montre que les lieux adhérents : une fiche de nature « lieu »
-- (guilde marquée lieu physique) dont au moins une personne porte le badge d'appartenance confirmé et est en règle
-- dans la guilde (niveau 2 ou plus : adhésion personnelle ou par un siège, ou rôle de la guilde).
-- Ne renvoie que la fiche (identifiant, nom, territoire, catégorie) : ni personne, ni nombre de membres, ni siège.
-- Retour en arrière : supabase/rollbacks/20261214090000_guild_member_places.sql
CREATE OR REPLACE FUNCTION public.guild_member_places(p_guild_id uuid)
RETURNS TABLE (entity_type text, entity_id uuid, nom text, territoire jsonb, categorie jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.entity_type, a.entity_id, g.name,
    (SELECT jsonb_build_object('id', t.id, 'nom', t.name) FROM guild_territories gt JOIN territories t ON t.id = gt.territory_id
      WHERE gt.guild_id = g.id ORDER BY gt.is_primary DESC LIMIT 1),
    public.affiliation_category(p_guild_id, a.entity_type, a.entity_id)
  FROM (SELECT DISTINCT x.entity_type, x.entity_id FROM guild_affiliations x
        WHERE x.guild_id = p_guild_id AND x.role = 'membre' AND x.status = 'validated' AND x.entity_type = 'GUILD'
          AND (x.ends_at IS NULL OR x.ends_at > now())
          AND public.guild_member_level(p_guild_id, x.user_id) >= 2) a
  JOIN guilds g ON g.id = a.entity_id AND g.is_physical_place
  ORDER BY g.name
$$;
REVOKE ALL ON FUNCTION public.guild_member_places(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_member_places(uuid) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
