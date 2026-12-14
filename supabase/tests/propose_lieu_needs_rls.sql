-- Besoins remontés par les entretiens d'un lieu (20270117220000_propose_lieu_needs.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/propose_lieu_needs_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9a10000-0000-4000-8000-000000000001', 'admin@lieu.test', 'authenticated', 'authenticated'),
  ('f9a10000-0000-4000-8000-000000000002', 'membre@lieu.test', 'authenticated', 'authenticated'),
  ('f9a10000-0000-4000-8000-000000000003', 'passant@lieu.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9a10000-0000-4000-8000-000000000001', 'admin'), ('f9a10000-0000-4000-8000-000000000002', 'membre'),
  ('f9a10000-0000-4000-8000-000000000003', 'passant')
ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('f9a10000-0000-4000-8000-0000000000b1', 'Tiers-lieu test', 'f9a10000-0000-4000-8000-000000000001'),
  ('f9a10000-0000-4000-8000-0000000000b2', 'Lieu supprimé', 'f9a10000-0000-4000-8000-000000000001');
UPDATE public.guilds SET is_deleted = true WHERE id = 'f9a10000-0000-4000-8000-0000000000b2';
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9a10000-0000-4000-8000-0000000000b1', 'f9a10000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9a10000-0000-4000-8000-0000000000b1', 'f9a10000-0000-4000-8000-000000000002', 'MEMBER'),
  ('f9a10000-0000-4000-8000-0000000000b2', 'f9a10000-0000-4000-8000-000000000001', 'ADMIN') ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, description, created_by_user_id, guild_id, access_mode, entry_mode) VALUES
  ('f9a10000-0000-4000-8000-0000000000a1', 'Jardin partagé', 'Potager et compost du lieu', 'f9a10000-0000-4000-8000-000000000001', 'f9a10000-0000-4000-8000-0000000000b1', 'public', 'ouvert'),
  ('f9a10000-0000-4000-8000-0000000000a2', 'Atelier vélo', 'Réparer les vélos du quartier', 'f9a10000-0000-4000-8000-000000000001', 'f9a10000-0000-4000-8000-0000000000b1', 'public', 'ouvert');
INSERT INTO public.quest_needs (quest_id, title, category, status, created_by_user_id) VALUES
  ('f9a10000-0000-4000-8000-0000000000a1', 'Trouver des bénévoles', 'VOLUNTEER', 'OPEN', 'f9a10000-0000-4000-8000-000000000001');

CREATE FUNCTION pg_temp.ask(p_user text, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN p_user IS NULL THEN json_build_object('role', p_role)::text
    ELSE json_build_object('sub', p_user, 'role', p_role)::text END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

-- Qui peut appeler
SELECT pg_temp.expect('un visiteur sans compte est refusé',
  pg_temp.ask(NULL, $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "X"}]'::jsonb, 'space2')::text$q$, 'anon'), '42501');
SELECT pg_temp.expect('quelqu''un qui n''est pas du lieu est refusé',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000003', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "X"}]'::jsonb, 'space2')::text$q$), '42501');
SELECT pg_temp.expect('un lieu supprimé est refusé',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b2', '[{"kind": "besoin", "title": "X"}]'::jsonb, 'space2')::text$q$), '42501');
SELECT pg_temp.expect('une origine inconnue est refusée',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "X"}]'::jsonb, 'autre')::text$q$), '22023');
SELECT pg_temp.expect('plus de 20 besoins sont refusés',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1',
    (SELECT jsonb_agg(jsonb_build_object('kind', 'besoin', 'title', 'Besoin ' || i)) FROM generate_series(1, 21) i), 'space2')::text$q$), '22023');
SELECT pg_temp.expect('un tableau vide est refusé',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[]'::jsonb, 'space2')::text$q$), '22023');

-- Création, catégorie inconnue, type refusé, quête suggérée
SELECT pg_temp.expect('l''admin du lieu remonte deux besoins, un type inconnu est ignoré',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT r->>'received' || '/' || (r->>'created') || '/' || (r->>'skipped') FROM (SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[
      {"kind": "besoin", "title": "Financer le compost du jardin", "category": "FUNDING", "source": "Entretien Space2 du 2026-12-14", "source_visibility": "interne"},
      {"kind": "besoin", "title": "Un mécanicien pour les vélos", "category": "INCONNUE", "description": "Deux après-midi par mois"},
      {"kind": "ressource", "title": "Une remorque"}]'::jsonb, 'space2') AS r) x$q$), '3/2/1');
SELECT pg_temp.expect('une catégorie inconnue devient GENERAL',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT payload->>'category' FROM public.assistant_proposals WHERE payload->>'title' = 'Un mécanicien pour les vélos'$q$), 'GENERAL');
SELECT pg_temp.expect('la proposition vise le lieu, pas une quête, et garde sa provenance',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT (quest_id IS NULL)::text || '/' || guild_id || '/' || origin || '/' || source_visibility || '/' || source || '/' || status FROM public.assistant_proposals WHERE payload->>'title' = 'Financer le compost du jardin'$q$),
  'true/f9a10000-0000-4000-8000-0000000000b1/space2/interne/Entretien Space2 du 2026-12-14/pending');
SELECT pg_temp.expect('la quête suggérée est celle qui partage des mots (jardin, compost)',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT payload->>'suggested_quest_id' FROM public.assistant_proposals WHERE payload->>'title' = 'Financer le compost du jardin'$q$), 'f9a10000-0000-4000-8000-0000000000a1');
SELECT pg_temp.expect('… et vélos pour l''atelier',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT payload->>'suggested_quest_id' FROM public.assistant_proposals WHERE payload->>'title' = 'Un mécanicien pour les vélos'$q$), 'f9a10000-0000-4000-8000-0000000000a2');
SELECT pg_temp.expect('le membre remonte un besoin (origine space2 par défaut)',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000002', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "Des outils de jardin", "category": "TOOLS"}]'::jsonb)->>'created'$q$), '1');
SELECT pg_temp.expect('… il ne gère aucune quête du lieu : rien n''est suggéré',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000002', $q$SELECT coalesce(payload->>'suggested_quest_id', 'aucune') || '/' || origin FROM public.assistant_proposals WHERE payload->>'title' = 'Des outils de jardin'$q$), 'aucune/space2');
SELECT pg_temp.expect('le membre ne choisit que parmi les quêtes qu''il gère',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.lieu_need_quests('f9a10000-0000-4000-8000-0000000000b1')$q$), '0');
SELECT pg_temp.expect('l''admin choisit parmi les deux quêtes du lieu',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.lieu_need_quests('f9a10000-0000-4000-8000-0000000000b1')$q$), '2');
SELECT pg_temp.expect('chacun ne lit que ses propositions',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.assistant_proposals$q$), '1');

-- Doublons
SELECT pg_temp.expect('un besoin déjà proposé (casse et accents près) est ignoré',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT (r->>'created') || '/' || (r->'skipped_items'->0->>'reason') FROM (SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "financer le COMPOST du jardin"}]'::jsonb) AS r) x$q$), '0/déjà proposé');
SELECT pg_temp.expect('un besoin déjà ouvert dans une quête du lieu est ignoré',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT (r->>'created') || '/' || (r->'skipped_items'->0->>'reason') FROM (SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "Trouver des benevoles"}]'::jsonb) AS r) x$q$), '0/déjà ouvert dans une quête du lieu');

-- « À traiter » et publication dans la quête choisie
SELECT pg_temp.expect('« À traiter » compte les besoins du lieu',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT total::text FROM public.home_pending_actions() WHERE kind = 'assistant_proposal' AND context_id = 'f9a10000-0000-4000-8000-0000000000b1'$q$), '2');
SELECT pg_temp.expect('l''admin publie le besoin dans la quête choisie',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$INSERT INTO public.quest_needs (quest_id, title, category, status, created_by_user_id) VALUES ('f9a10000-0000-4000-8000-0000000000a1', 'Financer le compost du jardin', 'FUNDING', 'OPEN', 'f9a10000-0000-4000-8000-000000000001') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('… et marque la proposition publiée',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'applied' WHERE payload->>'title' = 'Financer le compost du jardin' RETURNING decided_at IS NOT NULL$q$), 'true');
SELECT pg_temp.expect('le même besoin ne revient plus : il est ouvert dans la quête',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "Financer le compost du jardin"}]'::jsonb)->>'created'$q$), '0');

-- Plafond : 60 besoins par personne et par jour
INSERT INTO public.assistant_proposals (user_id, guild_id, kind, payload, origin, source_visibility)
SELECT 'f9a10000-0000-4000-8000-000000000001', 'f9a10000-0000-4000-8000-0000000000b1', 'besoin',
  jsonb_build_object('title', 'Remplissage ' || i, 'category', 'GENERAL'), 'space2', 'interne'
FROM generate_series(1, 56) i;
SELECT pg_temp.expect('au-delà de 60 dans la journée, le reste est ignoré',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT (r->>'created') || '/' || (r->>'skipped') FROM (SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1',
    (SELECT jsonb_agg(jsonb_build_object('kind', 'besoin', 'title', 'Plafond ' || i)) FROM generate_series(1, 5) i)) AS r) x$q$), '2/3');
SELECT pg_temp.expect('une fois le plafond atteint, l''appel est refusé',
  pg_temp.ask('f9a10000-0000-4000-8000-000000000001', $q$SELECT public.propose_lieu_needs('f9a10000-0000-4000-8000-0000000000b1', '[{"kind": "besoin", "title": "Encore un"}]'::jsonb)::text$q$), '54000');

ROLLBACK;
