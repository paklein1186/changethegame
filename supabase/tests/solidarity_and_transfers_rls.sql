-- Sécurité des codes solidaires et des virements (20261207090000_solidarity_codes_and_transfers.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/solidarity_and_transfers_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001"}', true);
-- 1 admin de la guilde · 2 a demandé un virement · 3 autre membre · 4 troisième personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('e0000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@virements.test', 'authenticated', 'authenticated' FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@virements.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('e0000000-0000-4000-8000-0000000000a1', 'Guilde de test (virements)', 'e0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.companies (id, name) VALUES ('e0000000-0000-4000-8000-0000000000c1', 'Commune de test');
INSERT INTO public.guild_transfer_settings (guild_id, instructions) VALUES ('e0000000-0000-4000-8000-0000000000a1', 'Compte de test');
INSERT INTO public.guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, unit_amount_cents, payment_method, amount_due_cents, reference, billing)
VALUES ('e0000000-0000-4000-8000-0000000000e1', 'e0000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'e0000000-0000-4000-8000-0000000000c1',
        'e0000000-0000-4000-8000-000000000002', 2, 10000, 'transfer', 20000, 'ADH-TEST0001', '{"name":"Commune de test"}');

CREATE FUNCTION pg_temp.try_as(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_rows int; v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"e0000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_out := 'ok:' || v_rows;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
-- Ce que répond la base au serveur pour un code : « réduction:raison ».
CREATE FUNCTION pg_temp.code(n int, c text, r boolean) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(amount_off_cents::text, '') || ':' || coalesce(reason, '')
  FROM public.use_solidarity_code('e0000000-0000-4000-8000-0000000000a1', c, ('e0000000-0000-4000-8000-00000000000' || n)::uuid, 'adhesion', r)
$$;

DO $$
DECLARE
  g text := 'e0000000-0000-4000-8000-0000000000a1'; o text := 'e0000000-0000-4000-8000-0000000000e1';
  ins text := 'INSERT INTO guild_solidarity_codes (guild_id, code, amount_off_cents, max_uses) VALUES (''e0000000-0000-4000-8000-0000000000a1'', ''SOLIDAIRE1'', 4000, 1)';
  codes text := 'SELECT id FROM guild_solidarity_codes'; ord text := 'SELECT id, billing FROM guild_seat_orders'; txt text := 'SELECT instructions FROM guild_transfer_settings';
BEGIN
  PERFORM pg_temp.expect('un membre ne crée pas de code', pg_temp.try_as(3, ins), '42501');
  PERFORM pg_temp.expect('l''admin crée un code', pg_temp.try_as(1, ins), 'ok:1');
  PERFORM pg_temp.expect('code trop court', pg_temp.try_as(1, replace(ins, 'SOLIDAIRE1', 'ABC')), '23514');
  PERFORM pg_temp.expect('un membre ne lit pas les codes', pg_temp.try_as(3, codes), 'ok:0');
  PERFORM pg_temp.expect('l''admin les lit', pg_temp.try_as(1, codes), 'ok:1');
  PERFORM pg_temp.expect('le montant d''un code ne change plus', pg_temp.try_as(1, 'UPDATE guild_solidarity_codes SET amount_off_cents = 9000'), '42501');
  PERFORM pg_temp.expect('un membre ne teste pas de code dans la base', pg_temp.try_as(3, 'SELECT * FROM use_solidarity_code(''' || g || ''', ''SOLIDAIRE1'', auth.uid(), ''adhesion'', false)'), '42501');
  PERFORM pg_temp.expect('personne ne se fabrique une utilisation', pg_temp.try_as(1, 'DELETE FROM guild_solidarity_code_uses'), '42501');

  PERFORM pg_temp.expect('code recopié avec espaces et minuscules', pg_temp.code(3, ' solidaire-1 ', false), '4000:');
  PERFORM pg_temp.expect('code inconnu', pg_temp.code(3, 'INCONNU99', false), ':invalid');
  PERFORM pg_temp.expect('réservation', pg_temp.code(3, 'SOLIDAIRE1', true), '4000:');
  PERFORM pg_temp.expect('dernière utilisation déjà réservée', pg_temp.code(4, 'SOLIDAIRE1', true), ':exhausted');
  UPDATE guild_solidarity_code_uses SET stripe_session_id = 'cs_test';
  PERFORM pg_temp.code(3, 'SOLIDAIRE1', true);
  PERFORM pg_temp.expect('page de paiement encore ouverte : gardée', (SELECT stripe_session_id FROM guild_solidarity_code_uses), 'cs_test');
  UPDATE guild_solidarity_code_uses SET reserved_until = now() - interval '1 minute';
  PERFORM pg_temp.code(3, 'SOLIDAIRE1', true);
  PERFORM pg_temp.expect('page expirée : oubliée', (SELECT stripe_session_id FROM guild_solidarity_code_uses), NULL);
  UPDATE guild_solidarity_code_uses SET reserved_until = now() - interval '1 minute';
  PERFORM pg_temp.expect('réservation abandonnée : le code est libre', pg_temp.code(4, 'SOLIDAIRE1', true), '4000:');
  UPDATE guild_solidarity_code_uses SET status = 'used' WHERE user_id = 'e0000000-0000-4000-8000-000000000004';
  PERFORM pg_temp.expect('une seule fois par personne', pg_temp.code(4, 'SOLIDAIRE1', true), ':already_used');
  PERFORM pg_temp.expect('l''admin suspend le code', pg_temp.try_as(1, 'UPDATE guild_solidarity_codes SET active = false'), 'ok:1');
  PERFORM pg_temp.expect('code suspendu', pg_temp.code(2, 'SOLIDAIRE1', false), ':invalid');

  PERFORM pg_temp.expect('qui a demandé le virement lit sa demande', pg_temp.try_as(2, ord), 'ok:1');
  PERFORM pg_temp.expect('et le compte bancaire', pg_temp.try_as(2, txt), 'ok:1');
  PERFORM pg_temp.expect('un autre membre ne lit pas la demande', pg_temp.try_as(3, ord), 'ok:0');
  PERFORM pg_temp.expect('ni le compte bancaire', pg_temp.try_as(3, txt), 'ok:0');
  PERFORM pg_temp.expect('l''admin lit la demande', pg_temp.try_as(1, ord), 'ok:1');
  PERFORM pg_temp.expect('confirmer son propre virement dans la base', pg_temp.try_as(2, 'UPDATE guild_seat_orders SET status = ''active'', received_at = now()'), '42501');
  PERFORM pg_temp.expect('changer le compte bancaire', pg_temp.try_as(2, 'UPDATE guild_transfer_settings SET instructions = ''autre compte'''), 'ok:0');
  PERFORM pg_temp.expect('l''admin le change', pg_temp.try_as(1, 'UPDATE guild_transfer_settings SET instructions = ''nouveau'''), 'ok:1');
  PERFORM pg_temp.expect('les rappels envoyés ne se lisent pas', pg_temp.try_as(1, 'SELECT * FROM guild_expiry_reminders'), '42501');
  BEGIN
    INSERT INTO guild_seat_orders (guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, unit_amount_cents, payment_method)
    VALUES (g::uuid, 'adhesion', 'COMPANY', 'e0000000-0000-4000-8000-0000000000c1', 'e0000000-0000-4000-8000-000000000003', 1, 10000, 'transfer');
    RAISE EXCEPTION 'ÉCHEC : deux virements attendus pour la même entité';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK : un seul virement attendu par entité';
  END;
  UPDATE guild_seat_orders SET status = 'canceled' WHERE id = o::uuid;
  PERFORM pg_temp.expect('demande annulée : plus d''accès pour qui n''est pas référent', pg_temp.try_as(2, ord), 'ok:0');
  PERFORM pg_temp.expect('ni au compte bancaire', pg_temp.try_as(2, txt), 'ok:0');
END $$;
SELECT 'Tous les contrôles sont passés' AS resultat;
ROLLBACK;
