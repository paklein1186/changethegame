-- Quêtes « Méthodologie » (décision de PA, 9/12) : une nature de quête de plus, à côté d'Idée, Projet et Mission.
-- Ses quêtes publiques ou réservées aux membres (accès effectif, après classe et guilde) apparaissent aussi dans
-- l'onglet Formations ; les quêtes cachées ou réservées à une sélection n'y apparaissent jamais, même pour leur équipe.
-- Retour arrière : supabase/rollbacks/20270104090000_quest_nature_methodology.sql

ALTER TABLE public.quests DROP CONSTRAINT IF EXISTS quest_nature_valid;
-- NOT VALID : la règle s'applique à toute écriture, sans revalider d'anciennes lignes écrites avant elle.
ALTER TABLE public.quests ADD CONSTRAINT quest_nature_valid CHECK (quest_nature IN (
  'IDEA', 'PROJECT', 'MISSION', 'METHODOLOGY', 'ACTION', 'EVENT', 'LEARNING',
  'SERVICE', 'RESOURCE', 'FUNDING', 'PARTNERSHIP', 'CONTACT', 'PLACE'
)) NOT VALID;

-- SECURITY INVOKER : la lecture de quests garde ses règles (« Quest access: visible to its audience »),
-- donc une quête réservée aux membres n'apparaît qu'à qui peut la voir.
CREATE OR REPLACE FUNCTION public.methodology_quests(p_limit integer DEFAULT 60)
RETURNS TABLE (
  id uuid, title text, description text, cover_image_url text, status text,
  guild_id uuid, guild_name text, access_mode text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT q.id, q.title, q.description, q.cover_image_url, q.status::text,
         q.guild_id, g.name, a.mode, q.created_at
  FROM quests q
  CROSS JOIN LATERAL (SELECT public.quest_effective_access(q.id)->>'mode' AS mode) a
  LEFT JOIN guilds g ON g.id = q.guild_id
  WHERE q.quest_nature = 'METHODOLOGY'
    AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND q.status::text <> 'CANCELLED'
    AND a.mode IN ('public', 'members')
  ORDER BY q.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 60), 1), 200)
$$;
REVOKE ALL ON FUNCTION public.methodology_quests(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.methodology_quests(integer) TO anon, authenticated, service_role;
