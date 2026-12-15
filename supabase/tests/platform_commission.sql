-- Commission de la plateforme calculée par le serveur (20270119210000_platform_commission.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/platform_commission.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 superadmin · 2 admin · 3 vendeuse avec plan à 20 % de remise et une part · 4 membre sans plan ni part
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fa100000-0000-4000-8000-00000000000' || n)::uuid, 'c' || n || '@commission.test', 'authenticated', 'authenticated'
FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE 'c_@commission.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('fa100000-0000-4000-8000-000000000001', 'superadmin'),
  ('fa100000-0000-4000-8000-000000000002', 'admin');

INSERT INTO public.subscription_plans (code, name, commission_discount_percentage)
VALUES ('TEST_COMMISSION', 'Test commission', 20);
UPDATE public.user_subscriptions SET is_current = false WHERE user_id = 'fa100000-0000-4000-8000-000000000003';
INSERT INTO public.user_subscriptions (user_id, plan_id, status, is_current)
SELECT 'fa100000-0000-4000-8000-000000000003', id, 'ACTIVE', true FROM public.subscription_plans WHERE code = 'TEST_COMMISSION';
INSERT INTO public.shareholdings (user_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES ('fa100000-0000-4000-8000-000000000003', 'B', 1, 10, 10);

-- Barème de référence (celui de 20260211003603), quel que soit l'état de la base.
UPDATE public.commission_rules SET is_active = false;
INSERT INTO public.commission_rules (min_amount, max_amount, commission_percentage, description, sort_order) VALUES
  (0, 500, 10, 'test', 101), (500, 2000, 7, 'test', 102), (2000, 10000, 5, 'test', 103), (10000, NULL, 3, 'test', 104);

-- Réglage remis aux valeurs par défaut de la table.
DELETE FROM public.platform_commission_settings;
INSERT INTO public.platform_commission_settings DEFAULT VALUES;

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"fa100000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
-- Le serveur (clé de service) ou l'éditeur SQL : aucun compte.
CREATE FUNCTION pg_temp.srv(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.can(p_role text, p_sig text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN has_function_privilege(p_role, p_sig, 'EXECUTE') THEN 'oui' ELSE 'non' END
$$;
-- Commission (centimes) d'un vendeur selon le réglage enregistré, comme l'appellent les fonctions de paiement.
CREATE FUNCTION pg_temp.fee(n int, cents bigint) RETURNS text LANGUAGE sql AS $$
  SELECT (public.platform_commission(('fa100000-0000-4000-8000-00000000000' || n)::uuid, cents, 'EUR')->>'fee_cents')
$$;
CREATE FUNCTION pg_temp.rate(n int, cents bigint) RETURNS text LANGUAGE sql AS $$
  SELECT (public.platform_commission(('fa100000-0000-4000-8000-00000000000' || n)::uuid, cents, 'EUR')->>'rate')::numeric::text
$$;
-- Simulation par le superadmin avec un brouillon de réglage (les montants sont en centimes).
CREATE FUNCTION pg_temp.sim(cents bigint, draft text, plan numeric DEFAULT 0, member boolean DEFAULT false) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(1, format('SELECT (public.simulate_platform_commission(%s, %s, %s, %L::jsonb)->>''fee_cents'')',
                               cents, plan, member, draft))
$$;
CREATE FUNCTION pg_temp.set_settings(n int, mode text, flat numeric, plan boolean, member numeric, stacking text, floor numeric)
RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT commission_mode FROM public.set_platform_commission_settings(%L, %s, %s, %s, %L, %s)',
                               mode, flat, plan, member, stacking, floor))
$$;

-- ─── Valeurs par défaut : les 10 % d'avant, au centime près ──────────────────────────────────────────────────
SELECT pg_temp.expect('défaut : mode, taux, remises, plancher',
  (SELECT commission_mode || ' ' || flat_percent::numeric::text || ' ' || apply_plan_discount || ' '
          || member_discount_percent::numeric::text || ' ' || discount_stacking || ' ' || floor_percent::numeric::text
   FROM public.platform_commission_settings),
  'flat 10.0000 false 0.0000 cumul 1.0000');
SELECT pg_temp.expect('défaut : 10 % de 1 234,56 €', pg_temp.fee(4, 123456), '12346');
SELECT pg_temp.expect('défaut : la moitié s''arrondit vers le haut (Math.round)', pg_temp.fee(4, 1005), '101');
SELECT pg_temp.expect('défaut : 4 centimes → 0', pg_temp.fee(4, 4), '0');
SELECT pg_temp.expect('défaut : taux 10', pg_temp.rate(4, 50000), '10.0000');
SELECT pg_temp.expect('défaut : ni plan ni part ne changent rien', pg_temp.fee(3, 123456), '12346');
SELECT pg_temp.expect('défaut : 20 000 € à 10 %', pg_temp.fee(3, 2000000), '200000');
SELECT pg_temp.expect('montant nul', pg_temp.fee(3, 0), '0');

-- ─── Tranches et palier (300 / 1 500 / 5 000 / 20 000 €) ────────────────────────────────────────────────────
SELECT pg_temp.expect('tranches 300 €', pg_temp.sim(30000, '{"commission_mode":"tranches"}'), '3000');
SELECT pg_temp.expect('tranches 1 500 €', pg_temp.sim(150000, '{"commission_mode":"tranches"}'), '12000');
SELECT pg_temp.expect('tranches 5 000 €', pg_temp.sim(500000, '{"commission_mode":"tranches"}'), '30500');
SELECT pg_temp.expect('tranches 20 000 €', pg_temp.sim(2000000, '{"commission_mode":"tranches"}'), '85500');
SELECT pg_temp.expect('palier 300 €', pg_temp.sim(30000, '{"commission_mode":"palier"}'), '3000');
SELECT pg_temp.expect('palier 1 500 €', pg_temp.sim(150000, '{"commission_mode":"palier"}'), '10500');
SELECT pg_temp.expect('palier 5 000 €', pg_temp.sim(500000, '{"commission_mode":"palier"}'), '25000');
SELECT pg_temp.expect('palier 20 000 €', pg_temp.sim(2000000, '{"commission_mode":"palier"}'), '60000');
SELECT pg_temp.expect('palier : 500 € tombe dans le palier à 7 %', pg_temp.sim(50000, '{"commission_mode":"palier"}'), '3500');
SELECT pg_temp.expect('la simulation n''a rien enregistré',
  (SELECT commission_mode FROM public.platform_commission_settings), 'flat');

-- Le réglage enregistré par un superadmin est celui qu'appliquent les paiements.
SELECT pg_temp.expect('superadmin : passe en tranches', pg_temp.set_settings(1, 'tranches', 10, false, 0, 'cumul', 1), 'tranches');
SELECT pg_temp.expect('paiement en tranches, 5 000 €', pg_temp.fee(4, 500000), '30500');
SELECT pg_temp.expect('taux moyen en tranches, 5 000 €', pg_temp.rate(4, 500000), '6.1000');
SELECT pg_temp.expect('auteur du réglage noté',
  (SELECT updated_by::text FROM public.platform_commission_settings), 'fa100000-0000-4000-8000-000000000001');
SELECT pg_temp.expect('superadmin : passe en palier', pg_temp.set_settings(1, 'palier', 10, false, 0, 'cumul', 1), 'palier');
SELECT pg_temp.expect('paiement par palier, 5 000 €', pg_temp.fee(4, 500000), '25000');

-- ─── Remises au taux et plancher ─────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.set_settings(1, 'flat', 10, true, 50, 'cumul', 1);
SELECT pg_temp.expect('cumul : 10 % × 0,8 (plan) × 0,5 (sociétaire) = 4 %', pg_temp.rate(3, 100000), '4.0000');
SELECT pg_temp.expect('cumul : 40 € sur 1 000 €', pg_temp.fee(3, 100000), '4000');
SELECT pg_temp.expect('sans plan ni part : 10 %', pg_temp.rate(4, 100000), '10.0000');
SELECT pg_temp.set_settings(1, 'flat', 10, true, 50, 'best', 1);
SELECT pg_temp.expect('meilleure des deux : 5 %', pg_temp.rate(3, 100000), '5.0000');
SELECT pg_temp.set_settings(1, 'flat', 10, false, 50, 'cumul', 1);
SELECT pg_temp.expect('remise de plan désactivée : sociétaire seule, 5 %', pg_temp.rate(3, 100000), '5.0000');
UPDATE public.shareholdings SET refunded_at = now() WHERE user_id = 'fa100000-0000-4000-8000-000000000003';
SELECT pg_temp.expect('part remboursée : plus sociétaire', pg_temp.rate(3, 100000), '10.0000');
UPDATE public.shareholdings SET refunded_at = NULL WHERE user_id = 'fa100000-0000-4000-8000-000000000003';

SELECT pg_temp.set_settings(1, 'flat', 10, true, 95, 'cumul', 1);
SELECT pg_temp.expect('plancher : 10 % × 0,8 × 0,05 = 0,4 % relevé à 1 %', pg_temp.rate(3, 100000), '1.0000');
SELECT pg_temp.expect('plancher : 10 € sur 1 000 €', pg_temp.fee(3, 100000), '1000');
SELECT pg_temp.expect('plancher signalé dans le détail',
  (SELECT public.platform_commission('fa100000-0000-4000-8000-000000000003', 100000, 'EUR')#>>'{details,floor_applied}'), 'true');
SELECT pg_temp.expect('simulation : plancher avec un brouillon',
  pg_temp.sim(100000, '{"commission_mode":"flat","flat_percent":10,"member_discount_percent":95,"floor_percent":1}', 0, true), '1000');
SELECT pg_temp.expect('le plancher ne relève jamais un taux de base plus bas',
  pg_temp.sim(100000, '{"commission_mode":"flat","flat_percent":0.5,"floor_percent":1}'), '500');

-- ─── Accès ───────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('calcul d''un vendeur : compte connecté', pg_temp.can('authenticated', 'public.platform_commission(uuid,bigint,text)'), 'non');
SELECT pg_temp.expect('calcul d''un vendeur : visiteur', pg_temp.can('anon', 'public.platform_commission(uuid,bigint,text)'), 'non');
SELECT pg_temp.expect('calcul d''un vendeur : serveur', pg_temp.can('service_role', 'public.platform_commission(uuid,bigint,text)'), 'oui');
SELECT pg_temp.expect('un membre ne lit pas le calcul d''un autre',
  pg_temp.ask(4, $q$SELECT public.platform_commission('fa100000-0000-4000-8000-000000000003', 100000, 'EUR')->>'fee_cents'$q$), '42501');
SELECT pg_temp.expect('ni le calcul nu', pg_temp.can('authenticated', 'public.platform_commission_compute(bigint,text,numeric,numeric,numeric,numeric,text)'), 'non');
SELECT pg_temp.expect('statut sociétaire : compte connecté', pg_temp.can('authenticated', 'public.is_cooperative_member(uuid)'), 'non');
SELECT pg_temp.expect('statut sociétaire : renvoie un booléen',
  (SELECT public.is_cooperative_member('fa100000-0000-4000-8000-000000000003')::text || '/' || public.is_cooperative_member('fa100000-0000-4000-8000-000000000004')::text),
  'true/false');
SELECT pg_temp.expect('son propre calcul : la vendeuse sociétaire',
  pg_temp.ask(3, $q$SELECT public.my_platform_commission(100000, 'EUR')->>'fee_cents'$q$), '1000');
SELECT pg_temp.expect('son propre calcul : le membre sans remise',
  pg_temp.ask(4, $q$SELECT public.my_platform_commission(100000, 'EUR')->>'fee_cents'$q$), '10000');
SELECT pg_temp.expect('estimation sans compte', pg_temp.can('anon', 'public.my_platform_commission(bigint,text)'), 'non');
SELECT pg_temp.expect('simulateur : refusé à un membre',
  pg_temp.ask(4, $q$SELECT public.simulate_platform_commission(100000, 0, false, NULL)->>'fee_cents'$q$), '42501');
SELECT pg_temp.expect('simulateur : permis à un admin',
  pg_temp.ask(2, $q$SELECT public.simulate_platform_commission(100000, 0, false, '{"floor_percent":1,"member_discount_percent":0}'::jsonb)->>'fee_cents'$q$), '10000');

SELECT pg_temp.expect('réglage : un membre ne le lit pas',
  pg_temp.ask(4, $q$SELECT commission_mode FROM public.platform_commission_settings$q$), NULL);
SELECT pg_temp.expect('réglage : un admin le lit',
  pg_temp.ask(2, $q$SELECT commission_mode FROM public.platform_commission_settings$q$), 'flat');
SELECT pg_temp.expect('réglage : un membre ne le modifie pas par la fonction',
  pg_temp.set_settings(4, 'flat', 0, false, 0, 'cumul', 0), '42501');
SELECT pg_temp.expect('réglage : un admin non plus',
  pg_temp.set_settings(2, 'flat', 0, false, 0, 'cumul', 0), '42501');
SELECT pg_temp.expect('réglage : un membre ne l''écrit pas directement',
  pg_temp.ask(4, $q$UPDATE public.platform_commission_settings SET flat_percent = 0 RETURNING 'fait'$q$), '42501');
SELECT pg_temp.expect('réglage : un admin non plus directement',
  pg_temp.ask(2, $q$UPDATE public.platform_commission_settings SET flat_percent = 0 RETURNING 'fait'$q$), '42501');
SELECT pg_temp.expect('réglage : pas d''insertion directe',
  pg_temp.ask(1, $q$INSERT INTO public.platform_commission_settings (id) VALUES (true) RETURNING 'fait'$q$), '42501');
SELECT pg_temp.expect('réglage : valeur hors bornes refusée',
  pg_temp.set_settings(1, 'flat', 150, false, 0, 'cumul', 1), '23514');
SELECT pg_temp.expect('réglage : mode inconnu refusé',
  pg_temp.set_settings(1, 'progressif', 10, false, 0, 'cumul', 1), '23514');
SELECT pg_temp.expect('aucune règle d''écriture sur le réglage',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'platform_commission_settings'
     AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')), '0');

-- Barème : superadmins seulement.
SELECT pg_temp.expect('barème : un admin ne le modifie pas',
  pg_temp.ask(2, $q$UPDATE public.commission_rules SET commission_percentage = 1 WHERE description = 'test' RETURNING 'fait'$q$), NULL);
SELECT pg_temp.expect('barème : un membre ne le modifie pas',
  pg_temp.ask(4, $q$UPDATE public.commission_rules SET commission_percentage = 1 WHERE description = 'test' RETURNING 'fait'$q$), NULL);
SELECT pg_temp.expect('barème : un superadmin le modifie',
  pg_temp.ask(1, $q$UPDATE public.commission_rules SET commission_percentage = 9 WHERE description = 'test' AND sort_order = 101 RETURNING 'fait'$q$), 'fait');
SELECT pg_temp.expect('barème : toujours lisible par tous',
  pg_temp.ask(4, $q$SELECT count(*)::text FROM public.commission_rules WHERE description = 'test'$q$), '4');

-- Remise de formule : superadmins seulement, cette colonne seule.
SELECT pg_temp.expect('remise de formule : un admin ne la modifie pas',
  pg_temp.ask(2, $q$SELECT public.set_plan_commission_discount((SELECT id FROM public.subscription_plans WHERE code = 'TEST_COMMISSION'), 90)::text$q$), '42501');
SELECT pg_temp.expect('remise de formule : un superadmin la modifie',
  pg_temp.ask(1, $q$SELECT public.set_plan_commission_discount((SELECT id FROM public.subscription_plans WHERE code = 'TEST_COMMISSION'), 25)::numeric::text$q$), '25');
SELECT pg_temp.expect('remise de formule : hors bornes refusée',
  pg_temp.ask(1, $q$SELECT public.set_plan_commission_discount((SELECT id FROM public.subscription_plans WHERE code = 'TEST_COMMISSION'), 120)::text$q$), '22023');

-- ─── Commission retenue : écrite par le serveur seulement ────────────────────────────────────────────────────
INSERT INTO public.courses (id, title, owner_user_id, is_free, price_amount)
VALUES ('fa100000-0000-4000-8000-0000000000c1', 'Formation test commission', 'fa100000-0000-4000-8000-000000000003', false, 50);
SELECT pg_temp.srv($q$INSERT INTO public.course_purchases (course_id, user_id, amount, status, platform_fee_cents, platform_fee_rate)
  VALUES ('fa100000-0000-4000-8000-0000000000c1', 'fa100000-0000-4000-8000-000000000004', 50, 'PENDING', 500, 10) RETURNING 'fait'$q$);
SELECT pg_temp.expect('le serveur écrit la commission retenue',
  (SELECT platform_fee_cents || ' ' || platform_fee_rate::numeric::text FROM public.course_purchases
   WHERE course_id = 'fa100000-0000-4000-8000-0000000000c1'), '500 10.0000');
-- Un compte connecté (ici sans passer par les règles d'accès, pour ne tester que le déclencheur) ne la change pas.
SELECT set_config('request.jwt.claims', '{"sub":"fa100000-0000-4000-8000-000000000004","role":"authenticated"}', true);
UPDATE public.course_purchases SET platform_fee_cents = 0, platform_fee_rate = 0, status = 'CANCELLED'
WHERE course_id = 'fa100000-0000-4000-8000-0000000000c1';
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.expect('un compte connecté ne réécrit pas la commission, le reste passe',
  (SELECT platform_fee_cents || ' ' || platform_fee_rate::numeric::text || ' ' || status FROM public.course_purchases
   WHERE course_id = 'fa100000-0000-4000-8000-0000000000c1'), '500 10.0000 CANCELLED');
SELECT set_config('request.jwt.claims', '{"sub":"fa100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.course_purchases (course_id, user_id, amount, status, platform_fee_cents, platform_fee_rate)
VALUES ('fa100000-0000-4000-8000-0000000000c1', 'fa100000-0000-4000-8000-000000000001', 50, 'PENDING', 1, 1);
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.expect('même un superadmin connecté ne pose pas la commission',
  (SELECT coalesce(platform_fee_cents::text, 'vide') FROM public.course_purchases
   WHERE course_id = 'fa100000-0000-4000-8000-0000000000c1' AND user_id = 'fa100000-0000-4000-8000-000000000001'), 'vide');
SELECT pg_temp.expect('déclencheur posé sur les trois tables',
  (SELECT string_agg(tgrelid::regclass::text, ',' ORDER BY tgrelid::regclass::text) FROM pg_trigger
   WHERE tgname = 'trg_guard_platform_fee' AND NOT tgisinternal), 'bookings,course_purchases,guild_event_attendees');

ROLLBACK;
