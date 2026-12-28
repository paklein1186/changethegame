-- Retours d'une reprise vers la quête d'origine (20270119510000_quest_returns.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_returns_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9d00000-0000-4000-8000-000000000001', 'lead@retour.test', 'authenticated', 'authenticated'),
  ('f9d00000-0000-4000-8000-000000000002', 'repreneur@retour.test', 'authenticated', 'authenticated'),
  ('f9d00000-0000-4000-8000-000000000003', 'autre@retour.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9d00000-0000-4000-8000-000000000001', 'lead'), ('f9d00000-0000-4000-8000-000000000002', 'repreneur'),
  ('f9d00000-0000-4000-8000-000000000003', 'autre') ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, status, is_draft) VALUES
  ('f9d00000-0000-4000-8000-0000000000a1', 'Originale', 'f9d00000-0000-4000-8000-000000000001', 'public', 'OPEN', false),
  ('f9d00000-0000-4000-8000-0000000000a2', 'Reprise', 'f9d00000-0000-4000-8000-000000000002', 'public', 'OPEN', false),
  ('f9d00000-0000-4000-8000-0000000000a3', 'Reprise en brouillon', 'f9d00000-0000-4000-8000-000000000002', 'public', 'DRAFT', true),
  ('f9d00000-0000-4000-8000-0000000000a4', 'Sans lien', 'f9d00000-0000-4000-8000-000000000002', 'public', 'OPEN', false);
INSERT INTO public.quest_reprises (quest_id, source_quest_id, what_changes, created_by) VALUES
  ('f9d00000-0000-4000-8000-0000000000a2', 'f9d00000-0000-4000-8000-0000000000a1', 'En ville', 'f9d00000-0000-4000-8000-000000000002'),
  ('f9d00000-0000-4000-8000-0000000000a3', 'f9d00000-0000-4000-8000-0000000000a1', 'Au bord de l''eau', 'f9d00000-0000-4000-8000-000000000002');
INSERT INTO public.quest_subtasks (id, quest_id, title, description, status, order_index, visibility, ctg_reward) VALUES
  ('f9d00000-0000-4000-8000-0000000000e1', 'f9d00000-0000-4000-8000-0000000000a1', 'Trouver un terrain', 'En périphérie', 'DONE', 4, NULL, 5),
  ('f9d00000-0000-4000-8000-0000000000e2', 'f9d00000-0000-4000-8000-0000000000a1', 'Tâche interne', NULL, 'TODO', 5, 'interne', 1),
  ('f9d00000-0000-4000-8000-0000000000e4', 'f9d00000-0000-4000-8000-0000000000a4', 'Tâche d''une autre quête', NULL, 'TODO', 0, NULL, 1);

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLERRM LIKE 'quest_return.%' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
-- Envoyer depuis la quête a<n>.
CREATE FUNCTION pg_temp.send(p_kind text, p_worked text DEFAULT NULL, p_title text DEFAULT NULL, p_task text DEFAULT NULL, p_from text DEFAULT 'a2', p_description text DEFAULT NULL)
RETURNS text LANGUAGE sql AS $$
  SELECT format($q$SELECT (public.send_quest_return('f9d00000-0000-4000-8000-0000000000%s', %L, %L, NULL, %L, %L, %L) IS NOT NULL)::text$q$,
    p_from, p_kind, p_worked, CASE WHEN p_task IS NOT NULL THEN 'f9d00000-0000-4000-8000-0000000000' || p_task END, p_title, p_description)
$$;
CREATE FUNCTION pg_temp.rid(p_text text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.quest_returns WHERE worked = p_text OR title = p_text $$;
CREATE FUNCTION pg_temp.decide(p_text text, p_accept boolean, p_seen text DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.decide_quest_return(%L, %L, %L)::text', pg_temp.rid(p_text), p_accept, p_seen) $$;
CREATE FUNCTION pg_temp.view(p_expr text, p_quest text DEFAULT 'a1') RETURNS text LANGUAGE sql AS $$
  SELECT format($q$SELECT (%s)::text FROM public.quest_returns_view('f9d00000-0000-4000-8000-0000000000%s') v$q$, p_expr, p_quest) $$;
\set lead '''f9d00000-0000-4000-8000-000000000001'''
\set moi '''f9d00000-0000-4000-8000-000000000002'''
\set autre '''f9d00000-0000-4000-8000-000000000003'''

-- Qui envoie
SELECT pg_temp.expect('sans compte : refusé', pg_temp.ask(NULL, pg_temp.send('learning', 'x')), '42501');
SELECT pg_temp.expect('sans être responsable de la reprise : refusé', pg_temp.ask(:autre, pg_temp.send('learning', 'x')), 'quest_return.not_lead');
SELECT pg_temp.expect('le responsable de l''originale n''écrit pas au nom de la reprise', pg_temp.ask(:lead, pg_temp.send('learning', 'x')), 'quest_return.not_lead');
SELECT pg_temp.expect('une reprise en brouillon n''envoie rien', pg_temp.ask(:moi, pg_temp.send('learning', 'x', p_from => 'a3')), 'quest_return.not_public');
SELECT pg_temp.expect('une quête sans originale n''envoie rien', pg_temp.ask(:moi, pg_temp.send('learning', 'x', p_from => 'a4')), 'quest_return.not_public');
SELECT pg_temp.expect('un retour vide : refusé', pg_temp.ask(:moi, pg_temp.send('learning', '  ')), 'quest_return.content');
SELECT pg_temp.expect('un genre inconnu : refusé', pg_temp.ask(:moi, pg_temp.send('autre', 'x')), 'quest_return.content');
SELECT pg_temp.expect('une tâche interne : refusée', pg_temp.ask(:moi, pg_temp.send('task_edit', p_title => 'Un titre', p_task => 'e2')), 'quest_return.task_gone');
SELECT pg_temp.expect('la tâche d''une autre quête : refusée', pg_temp.ask(:moi, pg_temp.send('task_edit', p_title => 'Un titre', p_task => 'e4')), 'quest_return.task_gone');
SELECT pg_temp.expect('les tâches proposées à l''écran, sans l''interne', pg_temp.ask(:moi, pg_temp.view($q$(v->>'can_send') || '/' || jsonb_array_length(v->'tasks')$q$, 'a2')), 'true/1');

-- Apprentissage
SELECT pg_temp.expect('envoyer un apprentissage', pg_temp.ask(:moi, pg_temp.send('learning', 'Le compost, voir anne@jardin.fr')), 'true');
SELECT pg_temp.expect('l''adresse e-mail est retirée', (SELECT worked FROM public.quest_returns), 'Le compost, voir');
SELECT pg_temp.expect('invisible du public avant accord', pg_temp.ask(NULL, pg_temp.view($q$jsonb_array_length(v->'learnings') || '/' || jsonb_array_length(v->'pending') || '/' || jsonb_array_length(v->'sent')$q$)), '0/0/0');
SELECT pg_temp.expect('invisible d''un autre compte', pg_temp.ask(:autre, pg_temp.view($q$jsonb_array_length(v->'learnings') || '/' || jsonb_array_length(v->'pending')$q$)), '0/0');
SELECT pg_temp.expect('la table non plus', pg_temp.ask(:autre, 'SELECT count(*)::text FROM public.quest_returns'), '0');
SELECT pg_temp.expect('en attente pour le responsable', pg_temp.ask(:lead, pg_temp.view($q$jsonb_array_length(v->'pending')$q$)), '1');
SELECT pg_temp.expect('dans son « À traiter »', pg_temp.ask(:lead, $q$SELECT total || '/' || context_name FROM public.home_pending_actions() WHERE kind = 'quest_return'$q$), '1/Originale');
SELECT pg_temp.expect('pas dans celui de l''auteur', pg_temp.ask(:moi, $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'quest_return'$q$), '0');
SELECT pg_temp.expect('le responsable est prévenu', (SELECT string_agg(user_id::text || '/' || body, ',') FROM public.notifications WHERE data->'i18n'->>'key' = 'questReturnReceived'),
  :lead || '/« Reprise » partage un retour sur « Originale »');
SELECT pg_temp.expect('l''auteur ne s''accepte pas lui-même', pg_temp.ask(:moi, pg_temp.decide('Le compost, voir', true)), 'quest_return.not_lead');
SELECT pg_temp.expect('écrire dans la table : refusé', pg_temp.ask(:moi, $q$UPDATE public.quest_returns SET status = 'accepted' RETURNING status$q$), '42501');
SELECT pg_temp.expect('accepter', pg_temp.ask(:lead, pg_temp.decide('Le compost, voir', true)), '');
SELECT pg_temp.expect('affiché à tous, avec la reprise', pg_temp.ask(NULL, pg_temp.view($q$v->'learnings'->0->'from'->>'title'$q$)), 'Reprise');
SELECT pg_temp.expect('l''auteur est prévenu', (SELECT count(*)::text FROM public.notifications WHERE user_id = :moi AND data->'i18n'->>'key' = 'questReturnAccepted'), '1');
UPDATE public.quests SET access_mode = 'members' WHERE id = 'f9d00000-0000-4000-8000-0000000000a2';
SELECT pg_temp.expect('reprise devenue réservée : plus nommée', pg_temp.ask(NULL, pg_temp.view($q$v->'learnings'->0->'from' = 'null'::jsonb$q$)), 'true');
UPDATE public.quests SET access_mode = 'public' WHERE id = 'f9d00000-0000-4000-8000-0000000000a2';
SELECT pg_temp.expect('le responsable retire l''affichage', pg_temp.ask(:lead, pg_temp.decide('Le compost, voir', false)), '');
SELECT pg_temp.expect('il n''est plus affiché', pg_temp.ask(NULL, pg_temp.view($q$jsonb_array_length(v->'learnings')$q$)), '0');

-- Nouvelle tâche
SELECT pg_temp.expect('proposer une tâche', pg_temp.ask(:moi, pg_temp.send('task_new', p_title => 'Prévenir les voisins')), 'true');
SELECT pg_temp.expect('rien ne change avant l''accord', (SELECT count(*)::text FROM public.quest_subtasks WHERE quest_id = 'f9d00000-0000-4000-8000-0000000000a1'), '2');
SELECT pg_temp.expect('accepter la tâche', pg_temp.ask(:lead, pg_temp.decide('Prévenir les voisins', true)), '');
SELECT pg_temp.expect('à faire, en dernier, sans personne ni récompense',
  (SELECT concat_ws('/', status, order_index, assignee_user_id IS NULL, ctg_reward::int, coalesce(credit_reward, 0)::int) FROM public.quest_subtasks WHERE title = 'Prévenir les voisins'), 'TODO/6/t/0/0');
SELECT pg_temp.expect('pas deux fois', pg_temp.ask(:lead, pg_temp.decide('Prévenir les voisins', true)), 'quest_return.decided');
SELECT pg_temp.expect('une tâche acceptée ne se retire plus', pg_temp.ask(:moi, format('SELECT public.withdraw_quest_return(%L)::text', pg_temp.rid('Prévenir les voisins'))), 'quest_return.decided');

-- Nouveau texte pour une tâche
SELECT pg_temp.expect('proposer un texte', pg_temp.ask(:moi, pg_temp.send('task_edit', p_title => 'Trouver un terrain ou un toit', p_task => 'e1', p_description => 'Demander à la mairie')), 'true');
SELECT pg_temp.expect('sans avoir vu le texte actuel : refusé', pg_temp.ask(:lead, pg_temp.decide('Trouver un terrain ou un toit', true)), 'quest_return.changed');
CREATE TEMP TABLE vu AS SELECT pg_temp.ask(:lead, pg_temp.view($q$v->'pending'->0->'current'->>'seen'$q$)) AS seen;
UPDATE public.quest_subtasks SET description = 'Près de la gare' WHERE id = 'f9d00000-0000-4000-8000-0000000000e1';
SELECT pg_temp.expect('texte changé entre-temps : refusé', pg_temp.ask(:lead, pg_temp.decide('Trouver un terrain ou un toit', true, (SELECT seen FROM vu))), 'quest_return.changed');
UPDATE vu SET seen = pg_temp.ask(:lead, pg_temp.view($q$v->'pending'->0->'current'->>'seen'$q$));
SELECT pg_temp.expect('accepter le texte', pg_temp.ask(:lead, pg_temp.decide('Trouver un terrain ou un toit', true, (SELECT seen FROM vu))), '');
SELECT pg_temp.expect('texte changé, statut et récompense gardés',
  (SELECT concat_ws('/', title, description, status, ctg_reward::int) FROM public.quest_subtasks WHERE id = 'f9d00000-0000-4000-8000-0000000000e1'), 'Trouver un terrain ou un toit/Demander à la mairie/DONE/5');

-- Retirer, tâche supprimée, quête close, limite
SELECT pg_temp.expect('envoyer puis retirer', pg_temp.ask(:moi, pg_temp.send('learning', 'À retirer')), 'true');
SELECT pg_temp.expect('un autre ne retire pas', pg_temp.ask(:lead, format('SELECT public.withdraw_quest_return(%L)::text', pg_temp.rid('À retirer'))), 'quest_return.not_lead');
SELECT pg_temp.expect('retirer le sien', pg_temp.ask(:moi, format('SELECT public.withdraw_quest_return(%L)::text', pg_temp.rid('À retirer'))), '');
SELECT pg_temp.expect('un retour retiré ne s''accepte plus', pg_temp.ask(:lead, pg_temp.decide('À retirer', true)), 'quest_return.decided');
SELECT pg_temp.ask(:moi, pg_temp.send('task_edit', p_title => 'Tâche bientôt supprimée', p_task => 'e1'));
SELECT pg_temp.ask(:moi, pg_temp.send('task_new', p_title => 'Trop tard'));
SELECT set_config('request.jwt.claims', '{"sub":"f9d00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DELETE FROM public.quest_subtasks WHERE id = 'f9d00000-0000-4000-8000-0000000000e1';
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.expect('tâche supprimée : on ne peut que refuser', pg_temp.ask(:lead, pg_temp.decide('Tâche bientôt supprimée', true)), 'quest_return.task_gone');
SELECT pg_temp.expect('refuser', pg_temp.ask(:lead, pg_temp.decide('Tâche bientôt supprimée', false)), '');
UPDATE public.quests SET closed_at = now() WHERE id = 'f9d00000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('quête close : pas de nouvelle tâche', pg_temp.ask(:moi, pg_temp.send('task_new', p_title => 'Encore une')), 'quest_return.closed');
SELECT pg_temp.expect('ni acceptée', pg_temp.ask(:lead, pg_temp.decide('Trop tard', true)), 'quest_return.closed');
SELECT pg_temp.expect('mais un apprentissage, oui', pg_temp.ask(:moi, pg_temp.send('learning', 'Après coup')), 'true');
SELECT pg_temp.ask(:moi, pg_temp.send('learning', 'n' || g)) FROM generate_series(1, 12) g;
SELECT pg_temp.expect('dix par jour au plus', (SELECT count(*)::text FROM public.quest_returns), '10');
SELECT pg_temp.expect('la limite est dite', pg_temp.ask(:moi, pg_temp.send('learning', 'de trop')), 'quest_return.daily_limit');

-- Quête d'origine qui se ferme aux autres
UPDATE public.quests SET access_mode = 'hidden' WHERE id = 'f9d00000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('originale cachée : rien à lire', pg_temp.ask(:autre, pg_temp.view($q$v IS NULL$q$)), 'true');
SELECT pg_temp.expect('ni à envoyer, ni ses tâches', pg_temp.ask(:moi, pg_temp.view($q$(v->>'can_send') || '/' || jsonb_array_length(v->'tasks')$q$, 'a2')), 'false/0');
SELECT pg_temp.expect('fonctions internes fermées', pg_temp.ask(:moi, $q$SELECT public.quest_return_target('f9d00000-0000-4000-8000-0000000000a2')::text$q$), '42501');
ROLLBACK;
