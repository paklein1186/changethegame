-- Services par format (20270115170000_service_formats.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/service_formats.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 'titulaire@formats.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000002', 'demandeur@formats.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000003', 'autre@formats.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 'titulaire'), ('f9a00000-0000-4000-8000-000000000002', 'demandeur'),
  ('f9a00000-0000-4000-8000-000000000003', 'autre')
ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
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

SELECT pg_temp.expect('confirmer une compétence crée les formats, pas un service par compétence',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$WITH c AS (INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, source, status)
      VALUES ('f9a00000-0000-4000-8000-0000000000c1', 'profile', 'f9a00000-0000-4000-8000-000000000001', 'Facilitation', 'SKILLS', 'manual', 'confirmed') RETURNING id)
      SELECT count(*)::text FROM c$q$), '1');
SELECT pg_temp.expect('l''échange découverte est publié : 30 min, gratuit',
  (SELECT duration_minutes || '/' || price_amount || '/' || is_active FROM public.services WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte'), '30/0/true');
SELECT pg_temp.expect('l''accompagnement est préparé, éteint et sans prix',
  (SELECT duration_minutes || '/' || coalesce(price_amount::text, 'aucun') || '/' || is_active || '/' || is_draft FROM public.services WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'accompagnement'), '120/aucun/false/true');
SELECT pg_temp.expect('aucun service propre à la compétence',
  (SELECT count(*)::text FROM public.services WHERE source_capability_id = 'f9a00000-0000-4000-8000-0000000000c1'), '0');
SELECT pg_temp.expect('la compétence se réserve par l''échange découverte, avec elle pour sujet',
  (SELECT (evidence->0->>'url') LIKE '/services/%?sujet=f9a00000-0000-4000-8000-0000000000c1' FROM public.capabilities WHERE id = 'f9a00000-0000-4000-8000-0000000000c1')::text, 'true');

SELECT pg_temp.expect('publier l''accompagnement sans prix est refusé',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$UPDATE public.services SET is_draft = false, is_active = true WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'accompagnement' RETURNING 'ok'$q$), '22023');
SELECT pg_temp.expect('avec son prix, la personne le publie',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$UPDATE public.services SET is_draft = false, is_active = true, price_amount = 90 WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'accompagnement' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('personne ne crée un format soi-même',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000003', $q$INSERT INTO public.services (title, provider_user_id, owner_type, owner_id, format) VALUES ('X', 'f9a00000-0000-4000-8000-000000000003', 'USER', 'f9a00000-0000-4000-8000-000000000003', 'decouverte') RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('un format ne change pas de nature',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$UPDATE public.services SET format = NULL WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte' RETURNING 'ok'$q$), '42501');

SELECT pg_temp.expect('la personne coche « offre à part »',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$UPDATE public.capabilities SET own_service = true WHERE id = 'f9a00000-0000-4000-8000-0000000000c1' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('« offre à part » crée son propre service',
  (SELECT count(*)::text FROM public.services WHERE source_capability_id = 'f9a00000-0000-4000-8000-0000000000c1' AND is_active), '1');
SELECT pg_temp.expect('elle mène alors à son service',
  (SELECT (evidence->0->>'url') NOT LIKE '%sujet=%' AND jsonb_array_length(evidence) = 1 FROM public.capabilities WHERE id = 'f9a00000-0000-4000-8000-0000000000c1')::text, 'true');
SELECT pg_temp.expect('la personne décoche « offre à part »',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$UPDATE public.capabilities SET own_service = false WHERE id = 'f9a00000-0000-4000-8000-0000000000c1' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('décocher met ce service en pause et la ramène à l''échange découverte',
  (SELECT bool_and(NOT s.is_active) AND bool_and((c.evidence->0->>'url') LIKE '%?sujet=%') FROM public.services s
     JOIN public.capabilities c ON c.id = s.source_capability_id WHERE c.id = 'f9a00000-0000-4000-8000-0000000000c1')::text, 'true');

-- Demandes
SELECT pg_temp.expect('une demande sur l''échange découverte attend la personne et garde son sujet',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$INSERT INTO public.bookings (service_id, requester_id, start_date_time, status, topic_capability_id)
      SELECT id, 'f9a00000-0000-4000-8000-000000000002', now() + interval '2 days', 'CONFIRMED', 'f9a00000-0000-4000-8000-0000000000c1'
      FROM public.services WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte'
      RETURNING status || '/' || coalesce(topic_capability_id::text, 'aucun')$q$), 'PENDING/f9a00000-0000-4000-8000-0000000000c1');
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, source, status)
VALUES ('f9a00000-0000-4000-8000-0000000000c3', 'profile', 'f9a00000-0000-4000-8000-000000000003', 'Comptabilité', 'SKILLS', 'manual', 'confirmed');
SELECT pg_temp.expect('le sujet d''une autre personne est ignoré',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$INSERT INTO public.bookings (service_id, requester_id, start_date_time, topic_capability_id)
      SELECT id, 'f9a00000-0000-4000-8000-000000000002', now() + interval '3 days', 'f9a00000-0000-4000-8000-0000000000c3'
      FROM public.services WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte'
      RETURNING coalesce(topic_capability_id::text, 'aucun')$q$), 'aucun');
SELECT pg_temp.expect('le sujet d''une demande ne change pas',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$UPDATE public.bookings SET topic_capability_id = 'f9a00000-0000-4000-8000-0000000000c3' WHERE requester_id = 'f9a00000-0000-4000-8000-000000000002' RETURNING 'ok'$q$), '42501');

-- Plus aucune compétence : l'échange découverte se met en pause ; supprimé, il n'est jamais recréé.
SELECT pg_temp.expect('la personne retire sa dernière compétence',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$UPDATE public.capabilities SET status = 'dismissed' WHERE id = 'f9a00000-0000-4000-8000-0000000000c1' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('l''échange découverte se met alors en pause',
  (SELECT is_active::text FROM public.services WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte'), 'false');
UPDATE public.services SET is_deleted = true WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte';
UPDATE public.capabilities SET status = 'confirmed' WHERE id = 'f9a00000-0000-4000-8000-0000000000c1';
SELECT pg_temp.expect('un échange découverte supprimé n''est jamais recréé',
  (SELECT count(*)::text FROM public.services WHERE provider_user_id = 'f9a00000-0000-4000-8000-000000000001' AND format = 'decouverte' AND NOT is_deleted), '0');

-- Écrémage : compter d'abord
INSERT INTO public.services (title, provider_user_id, owner_type, owner_id, duration_minutes, price_amount, is_active, is_draft, source_capability_id)
VALUES ('Comptabilité', 'f9a00000-0000-4000-8000-000000000003', 'USER', 'f9a00000-0000-4000-8000-000000000003', 60, 0, true, false, 'f9a00000-0000-4000-8000-0000000000c3');
UPDATE public.capabilities SET own_service = true WHERE id = 'f9a00000-0000-4000-8000-0000000000c3';
SELECT pg_temp.expect('compter ne change rien',
  (SELECT (r->>'a_mettre_en_pause')::int >= 1 AND (SELECT is_active FROM public.services WHERE source_capability_id = 'f9a00000-0000-4000-8000-0000000000c3')
   FROM (SELECT public.skim_capability_services(false) AS r) x)::text, 'true');
SELECT public.skim_capability_services(true);
SELECT pg_temp.expect('écrémer met en pause un service jamais retouché et sans demande',
  (SELECT (NOT is_active)::text FROM public.services WHERE source_capability_id = 'f9a00000-0000-4000-8000-0000000000c3'), 'true');
SELECT pg_temp.expect('seule l''équipe de changethegame écrème',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$SELECT public.skim_capability_services(true)::text$q$), '42501');

ROLLBACK;
