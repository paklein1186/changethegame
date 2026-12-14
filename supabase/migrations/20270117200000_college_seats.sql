-- Collèges de la coopérative (décisions PA, 2026-12-14). Une part de 2 500 € fait d'une personne ou d'une
-- organisation un·e sociétaire de la coopérative changethegame (l'émettrice : rien de plus à stocker).
--
--   1. Trois sièges de collège par sociétaire, pas par part : une seconde part n'ajoute aucun siège.
--   2. Voix en assemblée générale selon la classe de la part (PA, 2026-12-14) : part A = 2 voix, part B = 1 voix,
--      part par part. Seule la lecture existe ici (cooperative_vote_weight), le vote lui-même viendra plus tard.
--   3. Une organisation (companies) peut souscrire et désigne une personne qui siège pour elle, une à la fois,
--      choisie par ses admins (is_company_admin) parmi ses membres.
--   4. Une part ne compte qu'une fois agréée (admitted_at) et tant qu'elle n'est pas remboursée (refunded_at).
--      L'agrément (cercle restreint, espace super-admin d'une guilde changethegame) est un lot à venir : en
--      attendant, ces colonnes ne s'écrivent que par un admin plateforme ou la clé de service.
--   6. Les 37 maisons (topics non supprimés, impact et créatives, celles d'Explorer › Maisons) sont des collèges.
--   7. Ce que décident les collèges : lot suivant.
--   8. Les stewards déjà nommés gardent leur siège sans part : topic_stewards.source = 'nomination' (lignes
--      existantes) ou 'part' (miroir d'un siège de collège). Un siège de part n'écrase jamais une nomination.
--   9. Un changement de collège par an (le premier choix est libre) ; le siège tombe quand la part est remboursée
--      ou n'est plus agréée (les décisions déjà prises ne bougent pas).
--
-- Visibilité : college_seats (qui est sociétaire, par quelle part, pour quelle organisation) n'est lu que par le
-- ou la sociétaire, la personne qui siège, les admins de l'organisation et les admins plateforme. Ce qui est public,
-- c'est le siège lui-même (personne + maison), comme pour les stewards : par le miroir dans topic_stewards, déjà
-- lisible par tous. Rien de nouveau ne devient public.

-- ─── 1. Parts : organisation sociétaire, agrément, remboursement ─────────────────────────────────────────────
ALTER TABLE public.shareholdings
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id),
  ADD COLUMN IF NOT EXISTS admitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

COMMENT ON COLUMN public.shareholdings.company_id IS
  'Organisation sociétaire (sinon, la part est celle de user_id). Écrit par un admin plateforme ou la clé de service.';
COMMENT ON COLUMN public.shareholdings.admitted_at IS
  'Agrément de la part : elle ne compte (sièges, voix) qu''une fois agréée et tant que refunded_at est vide.';

CREATE INDEX IF NOT EXISTS shareholdings_company_idx ON public.shareholdings (company_id) WHERE company_id IS NOT NULL;

-- Ni le navigateur ni un membre n'agréent une part : agrément, remboursement et organisation sont réservés aux
-- admins plateforme et au serveur (clé de service, auth.uid() vide).
CREATE OR REPLACE FUNCTION public.guard_shareholding_admission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL
     OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.company_id IS NOT NULL OR NEW.admitted_at IS NOT NULL OR NEW.refunded_at IS NOT NULL THEN
      RAISE EXCEPTION 'Only platform admins admit, refund or assign shares' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.admitted_at IS DISTINCT FROM OLD.admitted_at
     OR NEW.refunded_at IS DISTINCT FROM OLD.refunded_at
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.share_class IS DISTINCT FROM OLD.share_class
     OR NEW.number_of_shares IS DISTINCT FROM OLD.number_of_shares THEN
    RAISE EXCEPTION 'Only platform admins admit, refund or assign shares' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_shareholding_admission ON public.shareholdings;
CREATE TRIGGER guard_shareholding_admission
  BEFORE INSERT OR UPDATE ON public.shareholdings
  FOR EACH ROW EXECUTE FUNCTION public.guard_shareholding_admission();

-- Parts qui comptent d'un·e sociétaire : la personne (parts sans organisation) ou l'organisation.
CREATE OR REPLACE FUNCTION public.college_holder_shares(p_user uuid, p_company uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(sum(sh.number_of_shares), 0)::int
  FROM public.shareholdings sh
  WHERE sh.admitted_at IS NOT NULL AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
    AND ((p_company IS NULL AND sh.company_id IS NULL AND sh.user_id = p_user)
      OR (p_company IS NOT NULL AND sh.company_id = p_company))
$$;
REVOKE ALL ON FUNCTION public.college_holder_shares(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ─── 2. Stewards : nomination ou part ─────────────────────────────────────────────────────────────────────────
ALTER TABLE public.topic_stewards
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'nomination',
  ADD COLUMN IF NOT EXISTS ends_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.topic_stewards
    ADD CONSTRAINT topic_stewards_source_check CHECK (source IN ('nomination', 'part'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.topic_stewards.source IS
  '''nomination'' : steward nommé (garde son siège sans part). ''part'' : miroir d''un siège de collège, écrit seulement par college_sync_steward.';
COMMENT ON COLUMN public.topic_stewards.ends_at IS
  'Fin facultative d''une nomination ; passé cette date, le steward ne met plus rien en avant.';

-- Les droits d'un steward (mettre en avant dans sa maison) tiennent compte de la fin de sa nomination.
DROP POLICY IF EXISTS "Stewards and admins can create features" ON public.topic_features;
CREATE POLICY "Stewards and admins can create features"
  ON public.topic_features FOR INSERT
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (SELECT 1 FROM public.topic_stewards ts
            WHERE ts.topic_id = topic_features.topic_id AND ts.user_id = auth.uid()
              AND (ts.ends_at IS NULL OR ts.ends_at > now()))
  );
DROP POLICY IF EXISTS "Stewards and admins can delete features" ON public.topic_features;
CREATE POLICY "Stewards and admins can delete features"
  ON public.topic_features FOR DELETE
  USING (
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (SELECT 1 FROM public.topic_stewards ts
            WHERE ts.topic_id = topic_features.topic_id AND ts.user_id = auth.uid()
              AND (ts.ends_at IS NULL OR ts.ends_at > now()))
  );

-- ─── 3. Organisations sociétaires : la personne qui siège ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cooperative_designations (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  designated_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  designated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  designated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cooperative_designations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cooperative_designations FROM anon, authenticated;
GRANT SELECT ON public.cooperative_designations TO authenticated;
GRANT ALL ON public.cooperative_designations TO service_role;

-- Lecture : admins de l'organisation, la personne désignée, admins plateforme. Écriture : designate_college_member.
DROP POLICY IF EXISTS "Cooperative designations readable by company admins and designee" ON public.cooperative_designations;
CREATE POLICY "Cooperative designations readable by company admins and designee"
  ON public.cooperative_designations FOR SELECT TO authenticated
  USING (
    designated_user_id = auth.uid()
    OR public.is_company_admin(company_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')
  );

-- ─── 4. Sièges de collège ─────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.college_seats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  holder_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  holder_company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  seat_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id),
  holding_id uuid REFERENCES public.shareholdings(id) ON DELETE SET NULL,
  chosen_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  end_reason text,
  CONSTRAINT college_seats_one_holder CHECK ((holder_user_id IS NULL) <> (holder_company_id IS NULL)),
  CONSTRAINT college_seats_end_reason CHECK (
    (ended_at IS NULL AND end_reason IS NULL) OR (ended_at IS NOT NULL AND end_reason IN ('change', 'part')))
);

CREATE UNIQUE INDEX IF NOT EXISTS college_seats_active_person_topic
  ON public.college_seats (holder_user_id, topic_id) WHERE ended_at IS NULL AND holder_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS college_seats_active_company_topic
  ON public.college_seats (holder_company_id, topic_id) WHERE ended_at IS NULL AND holder_company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS college_seats_seat_user_active ON public.college_seats (seat_user_id, topic_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS college_seats_holding_idx ON public.college_seats (holding_id);

ALTER TABLE public.college_seats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.college_seats FROM anon, authenticated;
GRANT SELECT ON public.college_seats TO authenticated;
GRANT ALL ON public.college_seats TO service_role;

-- Aucune politique d'écriture : seuls choose_colleges, designate_college_member et les déclencheurs écrivent.
DROP POLICY IF EXISTS "College seats readable by holder, seat and admins" ON public.college_seats;
CREATE POLICY "College seats readable by holder, seat and admins"
  ON public.college_seats FOR SELECT TO authenticated
  USING (
    holder_user_id = auth.uid()
    OR seat_user_id = auth.uid()
    OR (holder_company_id IS NOT NULL AND public.is_company_admin(holder_company_id, auth.uid()))
    OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')
  );

-- ─── 5. Miroir dans topic_stewards ────────────────────────────────────────────────────────────────────────────
-- Recalcule la ligne 'part' d'une personne dans une maison : présente tant qu'elle y a au moins un siège actif,
-- jamais à la place d'une nomination (une nomination existante suffit, on n'ajoute rien).
CREATE OR REPLACE FUNCTION public.college_sync_steward(p_topic uuid, p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prev text := coalesce(current_setting('ctg.college_sync', true), '');
BEGIN
  IF p_topic IS NULL OR p_user IS NULL THEN RETURN; END IF;
  PERFORM set_config('ctg.college_sync', 'on', true);
  IF EXISTS (SELECT 1 FROM public.college_seats cs
             WHERE cs.topic_id = p_topic AND cs.seat_user_id = p_user AND cs.ended_at IS NULL) THEN
    IF NOT EXISTS (SELECT 1 FROM public.topic_stewards ts WHERE ts.topic_id = p_topic AND ts.user_id = p_user) THEN
      INSERT INTO public.topic_stewards (topic_id, user_id, role, source) VALUES (p_topic, p_user, 'STEWARD', 'part');
    END IF;
  ELSE
    DELETE FROM public.topic_stewards ts WHERE ts.topic_id = p_topic AND ts.user_id = p_user AND ts.source = 'part';
  END IF;
  PERFORM set_config('ctg.college_sync', v_prev, true);
END $$;
REVOKE ALL ON FUNCTION public.college_sync_steward(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.college_seats_mirror()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN PERFORM public.college_sync_steward(OLD.topic_id, OLD.seat_user_id); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN PERFORM public.college_sync_steward(NEW.topic_id, NEW.seat_user_id); END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS college_seats_mirror ON public.college_seats;
CREATE TRIGGER college_seats_mirror
  AFTER INSERT OR UPDATE OR DELETE ON public.college_seats
  FOR EACH ROW EXECUTE FUNCTION public.college_seats_mirror();

-- Les lignes 'part' ne s'écrivent que par le miroir (ni un admin à la main, ni le navigateur). Une nomination
-- prend la place d'une ligne 'part' existante ; quand une nomination disparaît, le miroir reprend la main.
CREATE OR REPLACE FUNCTION public.guard_topic_steward_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sync boolean := coalesce(current_setting('ctg.college_sync', true), '') = 'on' OR auth.uid() IS NULL;
  v_prev text := coalesce(current_setting('ctg.college_sync', true), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.source = 'part' AND NOT v_sync THEN
      RAISE EXCEPTION 'College seats are changed through choose_colleges' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NOT v_sync AND (NEW.source IS DISTINCT FROM OLD.source OR (OLD.source = 'part'
        AND (NEW.topic_id IS DISTINCT FROM OLD.topic_id OR NEW.user_id IS DISTINCT FROM OLD.user_id))) THEN
      RAISE EXCEPTION 'College seats are changed through choose_colleges' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.source = 'part' AND NOT v_sync THEN
      RAISE EXCEPTION 'College seats are changed through choose_colleges' USING ERRCODE = '42501';
    END IF;
    IF NEW.source = 'nomination' THEN
      PERFORM set_config('ctg.college_sync', 'on', true);
      DELETE FROM public.topic_stewards ts
      WHERE ts.topic_id = NEW.topic_id AND ts.user_id = NEW.user_id AND ts.source = 'part';
      PERFORM set_config('ctg.college_sync', v_prev, true);
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_topic_steward_source ON public.topic_stewards;
CREATE TRIGGER guard_topic_steward_source
  BEFORE INSERT OR UPDATE OR DELETE ON public.topic_stewards
  FOR EACH ROW EXECUTE FUNCTION public.guard_topic_steward_source();

CREATE OR REPLACE FUNCTION public.topic_steward_nomination_removed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.source = 'nomination' THEN PERFORM public.college_sync_steward(OLD.topic_id, OLD.user_id); END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS topic_steward_nomination_removed ON public.topic_stewards;
CREATE TRIGGER topic_steward_nomination_removed
  AFTER DELETE ON public.topic_stewards
  FOR EACH ROW EXECUTE FUNCTION public.topic_steward_nomination_removed();

-- ─── 6. Le siège tombe avec la part ───────────────────────────────────────────────────────────────────────────
-- Quand une part cesse de compter (remboursée, agrément retiré, part supprimée ou rattachée à une autre
-- organisation), ses sièges passent sur une autre part agréée du ou de la même sociétaire ; s'il n'en reste
-- aucune, tous ses sièges actifs prennent fin (end_reason 'part').
CREATE OR REPLACE FUNCTION public.college_seats_follow_holding()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_was boolean := OLD.admitted_at IS NOT NULL AND OLD.refunded_at IS NULL AND OLD.number_of_shares > 0;
  v_is boolean := false;
  v_other uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_is := NEW.admitted_at IS NOT NULL AND NEW.refunded_at IS NULL AND NEW.number_of_shares > 0
      AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id AND NEW.user_id = OLD.user_id;
  END IF;
  IF NOT v_was OR v_is THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT sh.id INTO v_other
  FROM public.shareholdings sh
  WHERE sh.id <> OLD.id AND sh.admitted_at IS NOT NULL AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
    AND ((OLD.company_id IS NULL AND sh.company_id IS NULL AND sh.user_id = OLD.user_id)
      OR (OLD.company_id IS NOT NULL AND sh.company_id = OLD.company_id))
  ORDER BY sh.admitted_at, sh.created_at
  LIMIT 1;

  IF v_other IS NOT NULL THEN
    UPDATE public.college_seats SET holding_id = v_other WHERE holding_id = OLD.id AND ended_at IS NULL;
  ELSE
    UPDATE public.college_seats cs SET ended_at = now(), end_reason = 'part'
    WHERE cs.ended_at IS NULL
      AND ((OLD.company_id IS NULL AND cs.holder_user_id = OLD.user_id)
        OR (OLD.company_id IS NOT NULL AND cs.holder_company_id = OLD.company_id));
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS college_seats_follow_holding ON public.shareholdings;
CREATE TRIGGER college_seats_follow_holding
  BEFORE UPDATE OR DELETE ON public.shareholdings
  FOR EACH ROW EXECUTE FUNCTION public.college_seats_follow_holding();

-- ─── 7. Un changement par an ──────────────────────────────────────────────────────────────────────────────────
-- Date à partir de laquelle le ou la sociétaire peut retirer un siège : un an après le dernier changement, ou
-- après son premier choix encore en place. NULL : aucun siège actif, le choix est libre. Ajouter un siège sur une
-- place libre n'est pas un changement (aucun siège ne tombe) et ne relance pas l'année.
CREATE OR REPLACE FUNCTION public.college_next_change_at(p_user uuid, p_company uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH mine AS (
    SELECT cs.* FROM public.college_seats cs
    WHERE (p_company IS NULL AND cs.holder_user_id = p_user)
       OR (p_company IS NOT NULL AND cs.holder_company_id = p_company)
  )
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM mine WHERE ended_at IS NULL) THEN NULL
    ELSE greatest(
      (SELECT max(ended_at) FROM mine WHERE end_reason = 'change'),
      (SELECT min(chosen_at) FROM mine WHERE ended_at IS NULL)
    ) + interval '365 days'
  END
$$;
REVOKE ALL ON FUNCTION public.college_next_change_at(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ─── 8. Choisir ses collèges ──────────────────────────────────────────────────────────────────────────────────
-- p_topic_ids : la composition voulue (trois maisons au plus). p_company_id : agir pour une organisation dont
-- l'appelant·e est admin ; son siège revient à la personne désignée. L'appelant·e vient de auth.uid(), jamais
-- d'un identifiant reçu. Erreurs (message) : college_no_share, college_too_many, college_unknown_house,
-- college_too_soon (DETAIL : date du prochain changement), college_no_designated_person, college_not_admin.
CREATE OR REPLACE FUNCTION public.choose_colleges(p_topic_ids uuid[], p_company_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_holder_user uuid;
  v_seat_user uuid;
  v_topics uuid[];
  v_holding uuid;
  v_next timestamptz;
  v_removed uuid[];
  v_added uuid[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;

  IF p_company_id IS NOT NULL THEN
    IF NOT public.is_company_admin(p_company_id, v_uid) THEN
      RAISE EXCEPTION 'college_not_admin' USING ERRCODE = '42501';
    END IF;
    SELECT d.designated_user_id INTO v_seat_user FROM public.cooperative_designations d WHERE d.company_id = p_company_id;
    IF v_seat_user IS NULL THEN RAISE EXCEPTION 'college_no_designated_person'; END IF;
  ELSE
    v_holder_user := v_uid;
    v_seat_user := v_uid;
  END IF;

  -- Un seul choix à la fois par sociétaire.
  PERFORM pg_advisory_xact_lock(hashtext('college_seats:' || coalesce(p_company_id, v_uid)::text));

  SELECT coalesce(array_agg(DISTINCT t), '{}') INTO v_topics FROM unnest(coalesce(p_topic_ids, '{}')) t WHERE t IS NOT NULL;
  IF cardinality(v_topics) > 3 THEN RAISE EXCEPTION 'college_too_many'; END IF;
  -- Une maison supprimée depuis peut rester (siège déjà actif), pas être choisie.
  IF EXISTS (SELECT 1 FROM unnest(v_topics) t
             WHERE NOT EXISTS (SELECT 1 FROM public.topics tp WHERE tp.id = t AND NOT tp.is_deleted)
               AND NOT EXISTS (SELECT 1 FROM public.college_seats cs
                               WHERE cs.ended_at IS NULL AND cs.topic_id = t
                                 AND ((p_company_id IS NULL AND cs.holder_user_id = v_uid) OR cs.holder_company_id = p_company_id))) THEN
    RAISE EXCEPTION 'college_unknown_house';
  END IF;

  SELECT sh.id INTO v_holding
  FROM public.shareholdings sh
  WHERE sh.admitted_at IS NOT NULL AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
    AND ((p_company_id IS NULL AND sh.company_id IS NULL AND sh.user_id = v_uid)
      OR (p_company_id IS NOT NULL AND sh.company_id = p_company_id))
  ORDER BY sh.admitted_at, sh.created_at
  LIMIT 1;
  IF v_holding IS NULL THEN RAISE EXCEPTION 'college_no_share'; END IF;

  SELECT coalesce(array_agg(cs.topic_id), '{}') INTO v_removed
  FROM public.college_seats cs
  WHERE cs.ended_at IS NULL AND NOT (cs.topic_id = ANY (v_topics))
    AND ((p_company_id IS NULL AND cs.holder_user_id = v_uid) OR cs.holder_company_id = p_company_id);

  SELECT coalesce(array_agg(t), '{}') INTO v_added
  FROM unnest(v_topics) t
  WHERE NOT EXISTS (SELECT 1 FROM public.college_seats cs
                    WHERE cs.ended_at IS NULL AND cs.topic_id = t
                      AND ((p_company_id IS NULL AND cs.holder_user_id = v_uid) OR cs.holder_company_id = p_company_id));

  IF cardinality(v_removed) > 0 THEN
    v_next := public.college_next_change_at(v_holder_user, p_company_id);
    IF v_next IS NOT NULL AND v_next > now() THEN
      RAISE EXCEPTION 'college_too_soon' USING DETAIL = to_char(v_next AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    END IF;
    UPDATE public.college_seats cs SET ended_at = now(), end_reason = 'change'
    WHERE cs.ended_at IS NULL AND cs.topic_id = ANY (v_removed)
      AND ((p_company_id IS NULL AND cs.holder_user_id = v_uid) OR cs.holder_company_id = p_company_id);
  END IF;

  INSERT INTO public.college_seats (holder_user_id, holder_company_id, seat_user_id, topic_id, holding_id)
  SELECT v_holder_user, p_company_id, v_seat_user, t, v_holding FROM unnest(v_added) t;

  RETURN jsonb_build_object(
    'added', to_jsonb(v_added),
    'removed', to_jsonb(v_removed),
    'next_change_at', public.college_next_change_at(v_holder_user, p_company_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.choose_colleges(uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choose_colleges(uuid[], uuid) TO authenticated;

-- ─── 9. Désigner la personne qui siège pour une organisation ─────────────────────────────────────────────────
-- Admins de l'organisation seulement ; la personne désignée en est membre. Une personne à la fois : ses sièges
-- actifs passent à la nouvelle personne sans changer de maison (ce n'est pas un changement de collège).
CREATE OR REPLACE FUNCTION public.designate_college_member(p_company_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_company_id IS NULL OR NOT public.is_company_admin(p_company_id, v_uid) THEN
    RAISE EXCEPTION 'college_not_admin' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.company_members cm
                                      WHERE cm.company_id = p_company_id AND cm.user_id = p_user_id) THEN
    RAISE EXCEPTION 'college_not_member';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('college_seats:' || p_company_id::text));

  INSERT INTO public.cooperative_designations (company_id, designated_user_id, designated_by, designated_at)
  VALUES (p_company_id, p_user_id, v_uid, now())
  ON CONFLICT (company_id) DO UPDATE
    SET designated_user_id = EXCLUDED.designated_user_id, designated_by = EXCLUDED.designated_by,
        designated_at = EXCLUDED.designated_at
    WHERE cooperative_designations.designated_user_id IS DISTINCT FROM EXCLUDED.designated_user_id;

  UPDATE public.college_seats cs SET seat_user_id = p_user_id
  WHERE cs.holder_company_id = p_company_id AND cs.ended_at IS NULL AND cs.seat_user_id <> p_user_id;
END $$;
REVOKE ALL ON FUNCTION public.designate_college_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.designate_college_member(uuid, uuid) TO authenticated;

-- ─── 10. Lecture : mes collèges ───────────────────────────────────────────────────────────────────────────────
-- Un élément par sociétaire pour qui l'appelant·e agit ou siège : soi (si une part agréée ou un siège actif),
-- chaque organisation dont il ou elle est admin (part agréée, désignation ou siège), chaque organisation pour
-- laquelle il ou elle siège. can_manage : peut choisir les maisons (soi, ou admin de l'organisation).
CREATE OR REPLACE FUNCTION public.my_college_seats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  holders AS (
    SELECT 'person'::text AS kind, NULL::uuid AS company_id
    FROM me
    WHERE me.uid IS NOT NULL AND (
      public.college_holder_shares(me.uid, NULL) > 0
      OR EXISTS (SELECT 1 FROM public.college_seats cs WHERE cs.holder_user_id = me.uid AND cs.ended_at IS NULL))
    UNION
    SELECT 'company', x.company_id
    FROM (
      SELECT cm.company_id FROM public.company_members cm, me
      WHERE cm.user_id = me.uid AND public.is_company_admin(cm.company_id, me.uid)
      UNION SELECT d.company_id FROM public.cooperative_designations d, me WHERE d.designated_user_id = me.uid
      UNION SELECT cs.holder_company_id FROM public.college_seats cs, me
      WHERE cs.seat_user_id = me.uid AND cs.ended_at IS NULL AND cs.holder_company_id IS NOT NULL
    ) x
    WHERE public.college_holder_shares(NULL, x.company_id) > 0
       OR EXISTS (SELECT 1 FROM public.cooperative_designations d WHERE d.company_id = x.company_id)
       OR EXISTS (SELECT 1 FROM public.college_seats cs WHERE cs.holder_company_id = x.company_id AND cs.ended_at IS NULL)
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'kind', h.kind,
    'company_id', h.company_id,
    'company_name', (SELECT c.name FROM public.companies c WHERE c.id = h.company_id),
    'shares', public.college_holder_shares(CASE WHEN h.company_id IS NULL THEN me.uid END, h.company_id),
    'can_manage', h.company_id IS NULL OR public.is_company_admin(h.company_id, me.uid),
    'designated_user_id', d.designated_user_id,
    'designated_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = d.designated_user_id),
    'next_change_at', public.college_next_change_at(CASE WHEN h.company_id IS NULL THEN me.uid END, h.company_id),
    'members', CASE WHEN h.company_id IS NOT NULL AND public.is_company_admin(h.company_id, me.uid) THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', cm.user_id, 'name', p.name) ORDER BY p.name), '[]'::jsonb)
      FROM public.company_members cm LEFT JOIN public.profiles p ON p.user_id = cm.user_id
      WHERE cm.company_id = h.company_id) END,
    'seats', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', cs.id, 'topic_id', cs.topic_id, 'topic_name', tp.name, 'topic_slug', tp.slug,
        'seat_user_id', cs.seat_user_id, 'chosen_at', cs.chosen_at) ORDER BY cs.chosen_at), '[]'::jsonb)
      FROM public.college_seats cs JOIN public.topics tp ON tp.id = cs.topic_id
      WHERE cs.ended_at IS NULL
        AND ((h.company_id IS NULL AND cs.holder_user_id = me.uid) OR cs.holder_company_id = h.company_id))
  ) ORDER BY h.kind DESC, h.company_id), '[]'::jsonb)
  FROM holders h CROSS JOIN me
  LEFT JOIN public.cooperative_designations d ON d.company_id = h.company_id
$$;
REVOKE ALL ON FUNCTION public.my_college_seats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_college_seats() TO authenticated;

-- ─── 11. Poids en assemblée générale ──────────────────────────────────────────────────────────────────────────
-- Réponse de PA (2026-12-14) : le poids dépend de la classe de la part (shareholdings.share_class) : une part A
-- donne 2 voix, une part B 1 voix. Plusieurs parts s'additionnent, part par part (number_of_shares × voix de la
-- classe). Seules les parts agréées et non remboursées comptent : celles de la personne, plus celles des
-- organisations pour lesquelles elle est la personne désignée. Pas de voix de base en plus.
-- Lisible par la personne elle-même, un admin plateforme ou le serveur : le nombre de parts n'est pas public.
CREATE OR REPLACE FUNCTION public.college_holder_votes(p_user uuid, p_company uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(sum(sh.number_of_shares * CASE sh.share_class WHEN 'A' THEN 2 WHEN 'B' THEN 1 ELSE 0 END), 0)::int
  FROM public.shareholdings sh
  WHERE sh.admitted_at IS NOT NULL AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
    AND ((p_company IS NULL AND sh.company_id IS NULL AND sh.user_id = p_user)
      OR (p_company IS NOT NULL AND sh.company_id = p_company))
$$;
REVOKE ALL ON FUNCTION public.college_holder_votes(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cooperative_vote_weight(p_user uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user
     AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Only the person or a platform admin reads a vote weight' USING ERRCODE = '42501';
  END IF;
  RETURN public.college_holder_votes(p_user, NULL)
    + coalesce((SELECT sum(public.college_holder_votes(NULL, d.company_id))
                FROM public.cooperative_designations d WHERE d.designated_user_id = p_user), 0)::int;
END $$;
REVOKE ALL ON FUNCTION public.cooperative_vote_weight(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cooperative_vote_weight(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
