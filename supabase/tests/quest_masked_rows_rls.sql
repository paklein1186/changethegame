-- Lignes liées aux quêtes masquées (20270119520000_quest_masked_rows.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_masked_rows_rls.sql
--
-- Quatre quêtes portent chacune une ligne dans chaque table qui dépend d'une quête : un brouillon, une quête supprimée,
-- une quête publiée et une quête publiée mais cachée. Un visiteur et un membre sans lien ne lisent rien des deux
-- premières, dans AUCUNE table publique portant un quest_id ; l'auteur lit tout et la responsable garde ce qu'elle lisait ; la quête publiée
-- se lit comme avant. Une table ajoutée plus tard sans règle d'accès est vérifiée dès qu'une ligne y est écrite ici.
--
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9f00000-0000-4000-8000-000000000001', 'auteur@masquees.test', 'authenticated', 'authenticated'),
  ('f9f00000-0000-4000-8000-000000000002', 'responsable@masquees.test', 'authenticated', 'authenticated'),
  ('f9f00000-0000-4000-8000-000000000003', 'equipe@masquees.test', 'authenticated', 'authenticated'),
  ('f9f00000-0000-4000-8000-000000000004', 'passante@masquees.test', 'authenticated', 'authenticated'),
  ('f9f00000-0000-4000-8000-000000000005', 'coordination@masquees.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@masquees.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.topics (id, name, slug) VALUES ('f9f00000-0000-4000-8000-0000000000d1', 'Thème masquées', 'theme-masquees-test');
INSERT INTO public.territories (id, name, slug) VALUES ('f9f00000-0000-4000-8000-0000000000d2', 'Territoire masquées', 'territoire-masquees-test');
-- La guilde à qui les quêtes demandent un rattachement : sa coordination n'est pas responsable des quêtes.
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('f9f00000-0000-4000-8000-0000000000b1', 'Guilde masquées', 'f9f00000-0000-4000-8000-000000000005');
INSERT INTO public.companies (id, name) VALUES ('f9f00000-0000-4000-8000-0000000000b2', 'Porteuse masquées');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('f9f00000-0000-4000-8000-0000000000b2', 'f9f00000-0000-4000-8000-000000000001', 'admin');

SELECT set_config('request.jwt.claims', '{"sub":"f9f00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
-- a1 brouillon, a2 supprimée (marquée après l'écriture de ses lignes), a3 publiée, a4 publiée et cachée.
INSERT INTO public.quests (id, title, created_by_user_id, is_draft, access_mode) VALUES
  ('f9f00000-0000-4000-8000-0000000000a1', 'Brouillon', 'f9f00000-0000-4000-8000-000000000001', true, 'public'),
  ('f9f00000-0000-4000-8000-0000000000a2', 'Supprimée', 'f9f00000-0000-4000-8000-000000000001', false, 'public'),
  ('f9f00000-0000-4000-8000-0000000000a3', 'Publiée', 'f9f00000-0000-4000-8000-000000000001', false, 'public'),
  ('f9f00000-0000-4000-8000-0000000000a4', 'Cachée', 'f9f00000-0000-4000-8000-000000000001', false, 'hidden');

DO $$
DECLARE
  q uuid;
  auteur constant uuid := 'f9f00000-0000-4000-8000-000000000001';
  equipe constant uuid := 'f9f00000-0000-4000-8000-000000000003';
  guilde constant uuid := 'f9f00000-0000-4000-8000-0000000000b1';
  v_id uuid;
BEGIN
  FOR q IN SELECT id FROM public.quests WHERE id::text LIKE 'f9f00000-%' LOOP
    PERFORM public.set_quest_register_entry(q, 'f9f00000-0000-4000-8000-000000000002', 'lead');
    PERFORM public.set_quest_register_entry(q, equipe, 'equipe');
    INSERT INTO public.quest_topics (quest_id, topic_id) VALUES (q, 'f9f00000-0000-4000-8000-0000000000d1');
    INSERT INTO public.quest_territories (quest_id, territory_id) VALUES (q, 'f9f00000-0000-4000-8000-0000000000d2');
    INSERT INTO public.quest_needs (quest_id, title, created_by_user_id, is_public) VALUES (q, 'Besoin', auteur, true);
    INSERT INTO public.quest_subtasks (quest_id, title, status, visibility) VALUES (q, 'Tâche', 'TODO', 'ouverte');
    INSERT INTO public.quest_updates (quest_id, author_id, title, visibility) VALUES (q, auteur, 'Nouvelle', 'PUBLIC');
    INSERT INTO public.quest_proposals (quest_id, proposer_id, title) VALUES (q, auteur::text, 'Proposition');
    INSERT INTO public.quest_resources (quest_id, kind, title, source) VALUES (q, 'lieu', 'Une grange', 'projet');
    INSERT INTO public.quest_cadres (quest_id, version, intention) VALUES (q, 1, 'Cadre');
    INSERT INTO public.quest_contracts (quest_id, title, created_by) VALUES (q, 'Contrat', auteur);
    INSERT INTO public.rituals (guild_id, quest_id, title, created_by_user_id) VALUES (guilde, q, 'Réunion', auteur) RETURNING id INTO v_id;
    INSERT INTO public.contribution_logs (user_id, quest_id, title) VALUES (auteur, q, 'Contribution') RETURNING id INTO v_id;
    INSERT INTO public.contribution_compensations (contribution_id, quest_id, user_id, amount_coins, compensated_by) VALUES (v_id, q, auteur, 1, auteur);
    INSERT INTO public.quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
      VALUES (q, 'COMPANY', 'f9f00000-0000-4000-8000-0000000000b2', 'PRIMARY', auteur);
    INSERT INTO public.quest_affiliations (quest_id, entity_type, entity_id, created_by_user_id) VALUES (q, 'GUILD', guilde, auteur);
    INSERT INTO public.quest_campaigns (quest_id, created_by_user_id) VALUES (q, auteur);
    INSERT INTO public.quest_funding (quest_id, funder_user_id, amount, status) VALUES (q, equipe, 5, 'PENDING');
    INSERT INTO public.quest_funding_contributions (quest_id, funder_user_id, currency, amount) VALUES (q, auteur, 'coins', 5);
    INSERT INTO public.quest_distributions (quest_id, currency, total_amount, distribution_mode, recipient_snapshot, distributed_by)
      VALUES (q, 'coins', 5, 'manual', '[]', auteur);
    INSERT INTO public.quest_external_spendings (quest_id, description, amount, created_by) VALUES (q, 'Dépense', 5, auteur);
    INSERT INTO public.quest_value_pie_log (quest_id, contributor_id) VALUES (q, auteur);
    INSERT INTO public.contributor_exits (quest_id, user_id, exit_type, leaver_class)
      VALUES (q, auteur, (enum_range(NULL::public.exit_type))[1], (enum_range(NULL::public.leaver_class))[1]);
    INSERT INTO public.highlighted_quests (user_id, quest_id) VALUES (auteur, q);
    INSERT INTO public.achievements (user_id, quest_id, title) VALUES (auteur, q, 'Réussite');
    INSERT INTO public.eco_impact_rules (quest_id, target_indicator, created_by_user_id) VALUES (q, 'eau', auteur);
    INSERT INTO public.eco_impact_events (quest_id, indicator_name, reward_type, reward_amount) VALUES (q, 'eau', 'xp', 1);
    INSERT INTO public.eco_narratives (quest_id, narrative_text) VALUES (q, 'Récit');
    INSERT INTO public.territory_token_flows (territory_id, quest_id) VALUES ('f9f00000-0000-4000-8000-0000000000d2', q);
  END LOOP;
END $$;
UPDATE public.quests SET is_deleted = true, deleted_at = now() WHERE id = 'f9f00000-0000-4000-8000-0000000000a2';
SELECT set_config('request.jwt.claims', '', true);

CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
-- Tables publiques portant un quest_id où cette personne lit au moins une ligne de la quête (« table, table… »).
CREATE FUNCTION pg_temp.lues(p_user text, p_quest text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_tables text[];
  v_out text[] := '{}';
  t text;
  n int;
BEGIN
  SELECT array_agg(c.relname::text ORDER BY c.relname) INTO v_tables
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'quest_id' AND NOT a.attisdropped
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm');
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
  FOREACH t IN ARRAY v_tables LOOP
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I WHERE quest_id::text = $1', t) INTO n USING p_quest;
      IF n > 0 THEN v_out := v_out || t; END IF;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN array_to_string(v_out, ', ');
END $$;
-- Tables où cette personne ne lit PAS toutes les lignes que l'auteur a écrites ci-dessus.
CREATE FUNCTION pg_temp.manquent(p_user text, p_quest text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(t, ', ' ORDER BY t), '') FROM unnest(ARRAY[
    'achievements', 'contribution_compensations', 'contribution_logs', 'contributor_exits', 'eco_impact_events', 'eco_impact_rules',
    'eco_narratives', 'highlighted_quests', 'quest_affiliations', 'quest_cadres', 'quest_campaigns', 'quest_contracts',
    'quest_distributions', 'quest_external_spendings', 'quest_funding', 'quest_funding_contributions', 'quest_hosts', 'quest_needs',
    'quest_participants', 'quest_proposals', 'quest_resources', 'quest_subtasks', 'quest_territories', 'quest_topics',
    'quest_updates', 'quest_value_pie_log', 'rituals', 'territory_token_flows']) t
  WHERE NOT t = ANY (string_to_array(pg_temp.lues(p_user, p_quest), ', '))
$$;
\set auteur '''f9f00000-0000-4000-8000-000000000001'''
\set responsable '''f9f00000-0000-4000-8000-000000000002'''
\set equipe '''f9f00000-0000-4000-8000-000000000003'''
\set passante '''f9f00000-0000-4000-8000-000000000004'''
\set coordination '''f9f00000-0000-4000-8000-000000000005'''
\set brouillon '''f9f00000-0000-4000-8000-0000000000a1'''
\set supprimee '''f9f00000-0000-4000-8000-0000000000a2'''
\set publiee '''f9f00000-0000-4000-8000-0000000000a3'''
\set cachee '''f9f00000-0000-4000-8000-0000000000a4'''

-- Sans lien avec la quête : rien, nulle part
SELECT pg_temp.expect('sans compte, rien d''un brouillon', pg_temp.lues(NULL, :brouillon), '');
SELECT pg_temp.expect('sans compte, rien d''une quête supprimée', pg_temp.lues(NULL, :supprimee), '');
SELECT pg_temp.expect('sans compte, rien d''une quête cachée', pg_temp.lues(NULL, :cachee), '');
SELECT pg_temp.expect('un membre sans lien, rien d''un brouillon', pg_temp.lues(:passante, :brouillon), '');
SELECT pg_temp.expect('un membre sans lien, rien d''une quête supprimée', pg_temp.lues(:passante, :supprimee), '');

-- L'auteur et la responsable : tout
SELECT pg_temp.expect('l''auteur lit tout de son brouillon', pg_temp.manquent(:auteur, :brouillon), '');
SELECT pg_temp.expect('l''auteur lit tout de sa quête supprimée', pg_temp.manquent(:auteur, :supprimee), '');
-- Les tâches passent en plus par la fiche de la quête, que quests ne montre qu'à l'auteur et à la plateforme : inchangé ici.
SELECT pg_temp.expect('la responsable lit le brouillon, sauf les tâches', pg_temp.manquent(:responsable, :brouillon), 'quest_subtasks');
SELECT pg_temp.expect('la responsable lit la quête supprimée, sauf les tâches', pg_temp.manquent(:responsable, :supprimee), 'quest_subtasks');

-- Chacun garde ce qui le concerne, et rien d'autre
SELECT pg_temp.expect('une personne de l''équipe garde sa place et son financement', pg_temp.lues(:equipe, :brouillon), 'quest_funding, quest_participants');
SELECT pg_temp.expect('la guilde sollicitée garde la demande de rattachement', pg_temp.lues(:coordination, :brouillon), 'quest_affiliations');

-- Une quête publiée se lit comme avant
SELECT pg_temp.expect('un membre lit la quête publiée',
  (SELECT string_agg(t, ', ' ORDER BY t) FROM unnest(ARRAY['quest_affiliations', 'quest_campaigns', 'quest_funding', 'quest_hosts', 'quest_needs',
     'quest_participants', 'quest_proposals', 'quest_subtasks', 'quest_territories', 'quest_topics', 'quest_updates', 'rituals', 'achievements',
     'eco_narratives', 'highlighted_quests', 'contribution_logs']) t
   WHERE NOT t = ANY (string_to_array(pg_temp.lues(:passante, :publiee), ', '))), NULL);
SELECT pg_temp.expect('sans compte, la quête publiée se lit',
  (SELECT string_agg(t, ', ' ORDER BY t) FROM unnest(ARRAY['quest_affiliations', 'quest_hosts', 'quest_needs', 'quest_participants', 'quest_subtasks',
     'quest_territories', 'quest_topics', 'quest_updates', 'rituals', 'highlighted_quests']) t
   WHERE NOT t = ANY (string_to_array(pg_temp.lues(NULL, :publiee), ', '))), NULL);
SELECT pg_temp.expect('une personne de l''équipe lit la quête cachée', (pg_temp.lues(:equipe, :cachee) LIKE '%quest_topics%')::text, 'true');

-- Publier rouvre tout de suite, repasser en brouillon referme
UPDATE public.quests SET is_draft = false WHERE id = :brouillon;
SELECT pg_temp.expect('une fois publié, le brouillon se lit', (pg_temp.lues(NULL, :brouillon) LIKE '%quest_topics%')::text, 'true');

-- Créer un brouillon et ses lignes en les relisant (insert … returning), comme les écrans
SELECT set_config('request.jwt.claims', '{"sub":"f9f00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
INSERT INTO public.quests (id, title, created_by_user_id, is_draft) VALUES
  ('f9f00000-0000-4000-8000-0000000000a5', 'Nouveau brouillon', 'f9f00000-0000-4000-8000-000000000001', true) RETURNING id;
INSERT INTO public.quest_topics (quest_id, topic_id) VALUES ('f9f00000-0000-4000-8000-0000000000a5', 'f9f00000-0000-4000-8000-0000000000d1') RETURNING id;
INSERT INTO public.quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id) VALUES
  ('f9f00000-0000-4000-8000-0000000000a5', 'COMPANY', 'f9f00000-0000-4000-8000-0000000000b2', 'PRIMARY', 'f9f00000-0000-4000-8000-000000000001') RETURNING id;
INSERT INTO public.quest_needs (quest_id, title, created_by_user_id) VALUES
  ('f9f00000-0000-4000-8000-0000000000a5', 'Besoin', 'f9f00000-0000-4000-8000-000000000001') RETURNING id;
RESET ROLE;
SELECT pg_temp.expect('l''auteur crée un brouillon et ses lignes', 'ok', 'ok');
ROLLBACK;
