-- Annule 20270119120000_account_deletion.sql.
--
-- Les fonctions disparaissent : « Supprimer mon compte » et admin-delete-user répondent alors une erreur (la
-- fonction edge ne trouve plus perform_account_deletion), sans rien effacer. Redéployer l'ancienne version
-- d'admin-delete-user si l'on veut retrouver l'ancien comportement (profil seul, puis compte de connexion).
--
-- Les clés étrangères retrouvent leur ancienne règle (NO ACTION, ou CASCADE pour les registres monétaires). Une
-- colonne ne redevient obligatoire que si aucune ligne n'a été vidée entre-temps ; sinon elle reste facultative,
-- et la clé est recréée NOT VALID pour ne pas échouer sur ces lignes.
--
-- Ce qui a déjà été effacé ou anonymisé par une suppression de compte ne revient pas.

DROP FUNCTION IF EXISTS public.perform_account_deletion(uuid);
DROP FUNCTION IF EXISTS public.account_deletion_blockers(uuid);
DROP FUNCTION IF EXISTS public.account_deletion_apply(text, text, text, uuid);
DROP FUNCTION IF EXISTS public.account_deletion_plan();

DO $$
DECLARE
  r record;
  c record;
  v_found boolean;
  v_nulls boolean;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('biopoints_budgets', 'allocated_by_user_id', 'auth.users', 'id', 'NO ACTION', false),
    ('biopoints_transactions', 'user_id', 'auth.users', 'id', 'NO ACTION', true),
    ('gratitude_donations', 'from_user_id', 'auth.users', 'id', 'NO ACTION', true),
    ('natural_systems', 'created_by_user_id', 'auth.users', 'id', 'NO ACTION', false),
    ('quests', 'payout_user_id', 'auth.users', 'id', 'NO ACTION', false),
    ('stewardship_requests', 'reviewed_by_user_id', 'auth.users', 'id', 'NO ACTION', false),
    ('quest_campaigns', 'dispatched_by', 'public.profiles', 'user_id', 'NO ACTION', false),
    ('agent_transactions', 'user_id', 'auth.users', 'id', 'CASCADE', true),
    ('guild_credit_purchases', 'user_id', 'auth.users', 'id', 'CASCADE', true),
    ('guild_credit_uses', 'user_id', 'auth.users', 'id', 'CASCADE', true)
  ) AS v(tbl, col, ref, ref_col, on_delete, was_not_null)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NULL OR to_regclass(r.ref) IS NULL THEN CONTINUE; END IF;
    v_found := false;
    FOR c IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
      WHERE con.contype = 'f' AND con.conrelid = ('public.' || r.tbl)::regclass
        AND con.confrelid = r.ref::regclass AND array_length(con.conkey, 1) = 1 AND a.attname = r.col
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.tbl, c.conname);
      v_found := true;
    END LOOP;
    CONTINUE WHEN NOT v_found;
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s (%I) ON DELETE %s NOT VALID',
      r.tbl, r.tbl || '_' || r.col || '_fkey', r.col, r.ref, r.ref_col, r.on_delete);
    IF r.was_not_null THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE %I IS NULL)', r.tbl, r.col) INTO v_nulls;
      IF v_nulls THEN
        RAISE NOTICE 'rollback account_deletion : %.% garde des lignes vides, la colonne reste facultative', r.tbl, r.col;
      ELSE
        EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I SET NOT NULL', r.tbl, r.col);
      END IF;
    END IF;
  END LOOP;
END $$;
