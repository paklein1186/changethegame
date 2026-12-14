-- Annule 20270117200000_college_seats.sql : retire les sièges de collège, leurs lignes 'part' dans topic_stewards
-- (les nominations restent), les désignations d'organisations et les colonnes d'agrément des parts.
-- Attention : les dates d'agrément et de remboursement des parts sont perdues ; les relever avant si besoin.
DROP TRIGGER IF EXISTS college_seats_follow_holding ON public.shareholdings;
DROP TRIGGER IF EXISTS guard_shareholding_admission ON public.shareholdings;
DROP TRIGGER IF EXISTS college_seats_mirror ON public.college_seats;
DROP TRIGGER IF EXISTS topic_steward_nomination_removed ON public.topic_stewards;
DROP TRIGGER IF EXISTS guard_topic_steward_source ON public.topic_stewards;

DELETE FROM public.topic_stewards WHERE source = 'part';

DROP FUNCTION IF EXISTS public.cooperative_vote_weight(uuid);
DROP FUNCTION IF EXISTS public.college_holder_votes(uuid, uuid);
DROP FUNCTION IF EXISTS public.my_college_seats();
DROP FUNCTION IF EXISTS public.designate_college_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.choose_colleges(uuid[], uuid);
DROP FUNCTION IF EXISTS public.college_next_change_at(uuid, uuid);
DROP FUNCTION IF EXISTS public.college_seats_follow_holding();
DROP FUNCTION IF EXISTS public.topic_steward_nomination_removed();
DROP FUNCTION IF EXISTS public.guard_topic_steward_source();
DROP FUNCTION IF EXISTS public.college_seats_mirror();
DROP FUNCTION IF EXISTS public.college_sync_steward(uuid, uuid);
DROP FUNCTION IF EXISTS public.college_holder_shares(uuid, uuid);
DROP FUNCTION IF EXISTS public.guard_shareholding_admission();

DROP TABLE IF EXISTS public.college_seats;
DROP TABLE IF EXISTS public.cooperative_designations;

-- Politiques de topic_features telles qu'avant (20260210120437).
DROP POLICY IF EXISTS "Stewards and admins can create features" ON public.topic_features;
CREATE POLICY "Stewards and admins can create features"
  ON public.topic_features FOR INSERT
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (SELECT 1 FROM public.topic_stewards WHERE topic_id = topic_features.topic_id AND user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Stewards and admins can delete features" ON public.topic_features;
CREATE POLICY "Stewards and admins can delete features"
  ON public.topic_features FOR DELETE
  USING (
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (SELECT 1 FROM public.topic_stewards WHERE topic_id = topic_features.topic_id AND user_id = auth.uid())
  );

ALTER TABLE public.topic_stewards DROP CONSTRAINT IF EXISTS topic_stewards_source_check;
ALTER TABLE public.topic_stewards DROP COLUMN IF EXISTS ends_at, DROP COLUMN IF EXISTS source;

DROP INDEX IF EXISTS public.shareholdings_company_idx;
ALTER TABLE public.shareholdings
  DROP COLUMN IF EXISTS refunded_at, DROP COLUMN IF EXISTS admitted_at, DROP COLUMN IF EXISTS company_id;

NOTIFY pgrst, 'reload schema';
