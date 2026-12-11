-- Annule 20270111090000_courses_real.sql : rétablit les règles d'origine des formations.
DROP TRIGGER IF EXISTS trg_sync_course_progress_lessons ON public.lessons;
DROP TRIGGER IF EXISTS trg_sync_course_progress ON public.lesson_completions;
DROP FUNCTION IF EXISTS public.sync_course_progress();
DROP FUNCTION IF EXISTS public.recompute_course_progress(uuid, uuid);
DROP TABLE IF EXISTS public.lesson_completions;
DROP FUNCTION IF EXISTS public.course_outline(uuid);

DROP POLICY IF EXISTS "Users can create courses" ON public.courses;
CREATE POLICY "Users can create courses" ON public.courses FOR INSERT WITH CHECK (auth.uid() = owner_user_id);
DROP POLICY IF EXISTS "Owners can update courses" ON public.courses;
CREATE POLICY "Owners can update courses" ON public.courses FOR UPDATE
  USING (auth.uid() = owner_user_id OR has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Lessons readable by those the course opens to" ON public.lessons;
CREATE POLICY "Lessons viewable by everyone" ON public.lessons FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users can enroll in free courses" ON public.course_enrollments;
CREATE POLICY "Users can enroll" ON public.course_enrollments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own enrollment" ON public.course_enrollments FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can create purchases" ON public.course_purchases FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own purchases" ON public.course_purchases FOR UPDATE USING (auth.uid() = user_id);
