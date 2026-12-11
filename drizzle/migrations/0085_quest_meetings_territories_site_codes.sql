-- Trois fuites constatées en production le 2026-12-08 (lectures anonymes), à fermer avant que les quêtes de
-- Trois-Tiers portent des réunions ou des contenus non publics (process des chantiers du 8/12) :
--   1. Réunions : « Anyone can view rituals » (et occurrences, participants) laissait lire à un anonyme la réunion
--      d'une quête qu'il ne voit pas, avec ses notes, ses décisions et son lien de visio. Une réunion de quête se
--      lit désormais avec le contenu de sa quête. Les réunions de guilde (sans quête) ne changent pas.
--   2. Territoires des quêtes : sans règle, un anonyme voyait à quel territoire est reliée une quête cachée, donc
--      qu'elle existe. Ils se lisent désormais avec la face de leur quête.
--   3. Codes de site : « Anyone can read non-revoked site codes » laissait lister tous les codes. Les flux de site
--      (site-feed, website-feed, public-website) les lisent avec la clé de service ; seuls leurs propriétaires
--      (et les admins) les lisent encore.
-- Politiques restrictives : elles s'ajoutent aux règles existantes sans rien ouvrir.
-- Retour en arrière : supabase/rollbacks/20261228090000_quest_meetings_territories_site_codes.sql.

-- Quête d'une réunion, d'une occurrence : lues sans passer par les politiques (pas de récursion).
CREATE OR REPLACE FUNCTION public.ritual_quest_id(_ritual_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT quest_id FROM rituals WHERE id = _ritual_id
$$;

CREATE OR REPLACE FUNCTION public.ritual_occurrence_quest_id(_occurrence_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.quest_id FROM ritual_occurrences o JOIN rituals r ON r.id = o.ritual_id WHERE o.id = _occurrence_id
$$;

REVOKE ALL ON FUNCTION public.ritual_quest_id(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ritual_occurrence_quest_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ritual_quest_id(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ritual_occurrence_quest_id(uuid) TO anon, authenticated, service_role;

-- 1. Réunions de quête : le contenu de la quête (can_access_quest(NULL) est vrai : réunions de guilde inchangées).
DROP POLICY IF EXISTS "Quest access: meetings" ON public.rituals;
CREATE POLICY "Quest access: meetings" ON public.rituals AS RESTRICTIVE FOR SELECT
  USING (quest_id IS NULL OR public.can_access_quest(quest_id));

DROP POLICY IF EXISTS "Quest access: meeting occurrences" ON public.ritual_occurrences;
CREATE POLICY "Quest access: meeting occurrences" ON public.ritual_occurrences AS RESTRICTIVE FOR SELECT
  USING (public.can_access_quest(public.ritual_quest_id(ritual_id)));

DROP POLICY IF EXISTS "Quest access: meeting attendees" ON public.ritual_attendees;
CREATE POLICY "Quest access: meeting attendees" ON public.ritual_attendees AS RESTRICTIVE FOR SELECT
  USING (user_id = auth.uid() OR public.can_access_quest(public.ritual_occurrence_quest_id(occurrence_id)));

-- 2. Territoires d'une quête : la face de la quête.
DROP POLICY IF EXISTS "Quest access: territories" ON public.quest_territories;
CREATE POLICY "Quest access: territories" ON public.quest_territories AS RESTRICTIVE FOR SELECT
  USING (public.can_view_quest(quest_id));

-- 3. Codes de site : plus de lecture publique.
DROP POLICY IF EXISTS "Anyone can read non-revoked site codes" ON public.site_codes;

NOTIFY pgrst, 'reload schema';
