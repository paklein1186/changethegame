-- Vérification en lecture seule de 20270119210000_platform_commission.sql (commission calculée par le serveur).
-- Aucune écriture, aucun e-mail, aucun identifiant de personne. À lancer dans l'éditeur SQL après la migration.

-- 1. Barème actif (doit être 10 % < 500 €, 7 % < 2 000 €, 5 % < 10 000 €, 3 % au-delà avant la bascule « tranches »).
SELECT min_amount, max_amount, commission_percentage, sort_order
FROM public.commission_rules WHERE is_active ORDER BY min_amount;

-- 2. Réglage : une ligne, attendu juste après la migration : flat 10, false, 0, cumul, 1.
SELECT commission_mode, flat_percent, apply_plan_discount, member_discount_percent, discount_stacking, floor_percent, updated_at
FROM public.platform_commission_settings;

-- 3. Calcul pour un vendeur sans formule ni part : 10 % au centime près juste après la migration.
--    Attendu : 12,34 € → 123 ; 10,05 € → 101 (la moitié s'arrondit vers le haut) ; 5 000 € → 50 000.
SELECT cents, public.platform_commission(NULL, cents, 'EUR')->>'fee_cents' AS fee_cents,
       public.platform_commission(NULL, cents, 'EUR')->>'rate' AS rate
FROM unnest(ARRAY[1234, 1005, 500000]::bigint[]) cents;

-- 4. Accès : le calcul d'un vendeur et le statut sociétaire réservés au serveur ; estimation et simulateur pour les comptes.
SELECT p.proname,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('platform_commission', 'platform_commission_compute', 'is_cooperative_member', 'my_platform_commission',
                    'simulate_platform_commission', 'set_platform_commission_settings', 'set_plan_commission_discount')
ORDER BY p.proname;
-- Attendu : platform_commission, platform_commission_compute, is_cooperative_member → false, false, true ;
--           les quatre autres → false, true, true (elles vérifient elles-mêmes l'appelant).

-- 5. Règles : lecture du réglage par les admins seulement, aucune écriture directe ; barème écrit par les superadmins.
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('platform_commission_settings', 'commission_rules')
ORDER BY tablename, cmd;

-- 6. Colonnes de la commission retenue et leur garde.
SELECT table_name, column_name, data_type FROM information_schema.columns
WHERE table_schema = 'public' AND column_name IN ('platform_fee_cents', 'platform_fee_rate')
ORDER BY table_name, column_name;
SELECT tgrelid::regclass AS table_name, tgname FROM pg_trigger
WHERE tgname = 'trg_guard_platform_fee' AND NOT tgisinternal ORDER BY 1;

-- 7. Après redéploiement des fonctions : commissions inscrites sur les derniers paiements (montants seulement).
SELECT 'bookings' AS source, amount, currency, platform_fee_cents, platform_fee_rate, payment_status, updated_at AS at
FROM public.bookings WHERE platform_fee_cents IS NOT NULL ORDER BY updated_at DESC LIMIT 5;
