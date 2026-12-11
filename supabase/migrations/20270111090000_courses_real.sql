-- Formations branchées sur la base (audit du site, décision de PA du 2026-12-11).
-- La création, les leçons et « Mes formations » tournaient sur des données fictives ; la fiche lisait déjà la base.
-- En les branchant, les règles d'accès doivent suivre le paiement que la fiche affiche :
--   * une leçon n'est lisible que par l'auteur, ou si la formation est publiée et que la leçon est un aperçu,
--     que la formation est gratuite ou que la personne y est inscrite (avant : toute leçon lisible par tous) ;
--   * on ne s'inscrit soi-même qu'à une formation publiée et gratuite : l'inscription payante vient du webhook
--     Stripe après paiement (avant : n'importe qui s'inscrivait à une formation payante et ouvrait ses leçons) ;
--   * une formation ne se rattache qu'à une guilde ou une organisation que l'on administre ;
--   * l'avancement se calcule depuis les leçons terminées, jamais écrit par le navigateur.

-- 1. Formations : rattachement à une guilde ou une organisation administrée seulement.
DROP POLICY IF EXISTS "Users can create courses" ON public.courses;
CREATE POLICY "Users can create courses" ON public.courses FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = owner_user_id
    AND (owner_guild_id IS NULL OR public.is_guild_admin(owner_guild_id, auth.uid()))
    AND (owner_company_id IS NULL OR public.is_company_admin(owner_company_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Owners can update courses" ON public.courses;
CREATE POLICY "Owners can update courses" ON public.courses FOR UPDATE TO authenticated
  USING (auth.uid() = owner_user_id)
  WITH CHECK (
    auth.uid() = owner_user_id
    AND (owner_guild_id IS NULL OR public.is_guild_admin(owner_guild_id, auth.uid()))
    AND (owner_company_id IS NULL OR public.is_company_admin(owner_company_id, auth.uid()))
  );

-- 2. Leçons : le contenu suit l'accès à la formation.
DROP POLICY IF EXISTS "Lessons viewable by everyone" ON public.lessons;
CREATE POLICY "Lessons readable by those the course opens to" ON public.lessons FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = lessons.course_id AND c.is_deleted = false
        AND (
          c.owner_user_id = auth.uid()
          OR (c.is_published AND (
                lessons.is_preview
                OR c.is_free
                OR EXISTS (SELECT 1 FROM public.course_enrollments e WHERE e.course_id = c.id AND e.user_id = auth.uid())
          ))
        )
    )
  );

-- Le sommaire (titres, ordre, aperçu) reste visible de quiconque voit la formation, sans le contenu.
CREATE OR REPLACE FUNCTION public.course_outline(p_course_id uuid)
RETURNS TABLE (id uuid, title text, "position" integer, is_preview boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id, l.title, l.position, l.is_preview
  FROM public.lessons l
  WHERE l.course_id = p_course_id
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = p_course_id AND c.is_deleted = false
        AND (c.is_published OR c.owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role))
    )
  ORDER BY l.position, l.created_at
$$;
REVOKE ALL ON FUNCTION public.course_outline(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.course_outline(uuid) TO anon, authenticated, service_role;

-- 3. Inscriptions : soi-même, à une formation publiée et gratuite. L'avancement n'est plus écrit à la main.
DROP POLICY IF EXISTS "Users can enroll" ON public.course_enrollments;
CREATE POLICY "Users can enroll in free courses" ON public.course_enrollments FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id AND c.is_published AND c.is_free AND c.is_deleted = false
    )
  );
DROP POLICY IF EXISTS "Users can update own enrollment" ON public.course_enrollments;

-- 4. Achats : écrits seulement par la fonction de paiement et le webhook (clé de service).
DROP POLICY IF EXISTS "Users can create purchases" ON public.course_purchases;
DROP POLICY IF EXISTS "Users can update own purchases" ON public.course_purchases;

-- 5. Leçons terminées : la personne inscrite les coche, la base en déduit l'avancement.
CREATE TABLE IF NOT EXISTS public.lesson_completions (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS lesson_completions_course_user ON public.lesson_completions (course_id, user_id);
ALTER TABLE public.lesson_completions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Learners read their completions" ON public.lesson_completions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Enrolled learners complete lessons" ON public.lesson_completions FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.id = lesson_id AND l.course_id = lesson_completions.course_id)
    AND EXISTS (SELECT 1 FROM public.course_enrollments e WHERE e.course_id = lesson_completions.course_id AND e.user_id = auth.uid())
  );
CREATE POLICY "Learners undo their completions" ON public.lesson_completions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- Avancement d'une inscription (ou de toutes celles d'une formation) : part des leçons terminées.
-- Appelée par les déclencheurs seulement, jamais par le navigateur.
CREATE OR REPLACE FUNCTION public.recompute_course_progress(p_course uuid, p_user uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE course_enrollments e
     SET progress_percent = p.pct,
         completed_at = CASE WHEN p.pct >= 100 THEN coalesce(e.completed_at, now()) ELSE NULL END
    FROM (
      SELECT e2.id,
             CASE WHEN t.n = 0 THEN 0
                  ELSE least(100, round(100.0 * (SELECT count(*) FROM lesson_completions c
                                                 WHERE c.course_id = p_course AND c.user_id = e2.user_id) / t.n))
             END AS pct
        FROM course_enrollments e2
        CROSS JOIN (SELECT count(*) AS n FROM lessons WHERE course_id = p_course) t
       WHERE e2.course_id = p_course AND (p_user IS NULL OR e2.user_id = p_user)
    ) p
   WHERE e.id = p.id
$$;
REVOKE ALL ON FUNCTION public.recompute_course_progress(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_course_progress()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'lesson_completions' THEN
    PERFORM recompute_course_progress(coalesce(NEW.course_id, OLD.course_id), coalesce(NEW.user_id, OLD.user_id));
  ELSE
    -- Une leçon ajoutée ou retirée change l'avancement de tous les inscrits.
    PERFORM recompute_course_progress(coalesce(NEW.course_id, OLD.course_id));
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_sync_course_progress ON public.lesson_completions;
CREATE TRIGGER trg_sync_course_progress
  AFTER INSERT OR DELETE ON public.lesson_completions
  FOR EACH ROW EXECUTE FUNCTION public.sync_course_progress();

DROP TRIGGER IF EXISTS trg_sync_course_progress_lessons ON public.lessons;
CREATE TRIGGER trg_sync_course_progress_lessons
  AFTER INSERT OR DELETE ON public.lessons
  FOR EACH ROW EXECUTE FUNCTION public.sync_course_progress();
