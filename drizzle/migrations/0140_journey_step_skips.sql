-- « Mes parcours » : passer une étape (PA, 2026-12-13 : une quête ou une guilde sans image à proposer, « passer mais
-- aussi pour les étapes ultérieures »). Une étape passée n'est pas faite : elle n'est jamais cochée ni récompensée,
-- elle cesse seulement d'être demandée à cette personne, et elle se reprend d'un clic. La table ne garde que le choix
-- de la personne, lisible et modifiable par elle seule. my_journeys() marque chaque étape « skipped » ; le reste est
-- celui de 20270116110000_network_journey_first_quest.sql.
-- Annulation : supabase/rollbacks/20270116190000_journey_step_skips.sql.

CREATE TABLE IF NOT EXISTS public.journey_step_skips (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  journey text NOT NULL CHECK (char_length(journey) <= 40),
  -- L'entité du parcours (guilde, quête, organisation…), '' pour un parcours sans entité.
  context_key text NOT NULL DEFAULT '' CHECK (char_length(context_key) <= 64),
  step_key text NOT NULL CHECK (char_length(step_key) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, journey, context_key, step_key)
);

ALTER TABLE public.journey_step_skips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.journey_step_skips FROM anon;
GRANT SELECT, INSERT, DELETE ON public.journey_step_skips TO authenticated;

DROP POLICY IF EXISTS journey_step_skips_own_read ON public.journey_step_skips;
CREATE POLICY journey_step_skips_own_read ON public.journey_step_skips
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS journey_step_skips_own_insert ON public.journey_step_skips;
CREATE POLICY journey_step_skips_own_insert ON public.journey_step_skips
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS journey_step_skips_own_delete ON public.journey_step_skips;
CREATE POLICY journey_step_skips_own_delete ON public.journey_step_skips
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.my_journeys()
RETURNS TABLE (journey text, context_type text, context_id uuid, context_name text, ref_id uuid, ref_name text,
  steps jsonb, started_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  filled AS NOT MATERIALIZED (
    -- Une fiche « complète » a un logo et une présentation (jamais de texte de remplissage, cf. AGENTS.md).
    SELECT 'GUILD'::text AS t, g.id, g.name, coalesce(g.logo_url, '') <> '' AND coalesce(btrim(g.description), '') <> '' AS ok
    FROM guilds g WHERE NOT coalesce(g.is_deleted, false)
    UNION ALL
    SELECT 'COMPANY', c.id, c.name, coalesce(c.logo_url, '') <> '' AND coalesce(btrim(c.description), '') <> ''
    FROM companies c WHERE NOT coalesce(c.is_deleted, false)
  ),
  all_journeys AS (
    -- 1. Adhérent·e d'une guilde (adhésion depuis son site ou /rejoindre).
    SELECT 'member'::text AS journey, 'GUILD'::text AS ctype, p.guild_id AS cid, g.name AS cname,
      NULL::uuid AS ref_id, NULL::text AS ref_name, min(p.created_at) AS started,
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'introduce', 'done', EXISTS (SELECT 1 FROM feed_posts f
          WHERE f.context_type = 'GUILD' AND f.context_id = p.guild_id AND f.author_user_id = me.uid AND NOT coalesce(f.is_deleted, false))),
        jsonb_build_object('key', 'follow_quest', 'done', EXISTS (SELECT 1 FROM quest_participants qp JOIN quests q ON q.id = qp.quest_id
          WHERE qp.user_id = me.uid AND q.guild_id = p.guild_id))
      ) AS steps
    FROM user_guild_plans p JOIN guilds g ON g.id = p.guild_id, me
    WHERE p.user_id = me.uid AND p.status = 'active' AND NOT coalesce(g.is_deleted, false)
    GROUP BY p.guild_id, g.name, me.uid

    -- 2. Sièges d'une structure : seulement pour qui les gère (manages_seat), jamais pour un simple admin de la guilde.
    UNION ALL
    SELECT 'seats', coalesce(s.payer_entity_type, 'PROFILE'), s.payer_entity_id, e.name, s.guild_id, g.name, min(s.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'assign', 'done', NOT bool_or(s.redeemed_by_user_id IS NULL)),
        jsonb_build_object('key', 'confirm', 'done', NOT EXISTS (SELECT 1 FROM guild_affiliations f
          WHERE f.guild_id = s.guild_id AND f.entity_type = s.payer_entity_type AND f.entity_id = s.payer_entity_id AND f.status = 'pending'))
      ) || CASE WHEN s.payer_entity_id IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('key', 'entity_profile', 'done', coalesce(bool_and(e.ok), false))) END
    FROM guild_membership_codes s
    JOIN guilds g ON g.id = s.guild_id
    LEFT JOIN filled e ON e.t = s.payer_entity_type AND e.id = s.payer_entity_id
    WHERE s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)
    GROUP BY s.guild_id, g.name, s.payer_entity_type, s.payer_entity_id, e.name

    -- 3. Revendication d'une fiche importée (la dernière demande non refusée par guilde).
    UNION ALL
    SELECT 'claim', 'GUILD', r.guild_id, e.name, NULL, NULL, r.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'requested', 'done', true),
        jsonb_build_object('key', 'accepted', 'done', r.status = 'accepted'),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        jsonb_build_object('key', 'first_quest', 'done', EXISTS (SELECT 1 FROM quests q
          WHERE q.guild_id = r.guild_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)))
      )
    FROM (SELECT DISTINCT ON (c.guild_id) c.* FROM guild_claim_requests c, me
          WHERE c.user_id = me.uid AND c.status IN ('pending', 'accepted') ORDER BY c.guild_id, c.created_at DESC) r
    JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id

    -- 4. Réseau intégré par son assistant, une fois le dossier validé : la guilde existe, il reste à la compléter.
    --    Un dossier pas encore validé n'est que dans « À traiter » (home_pending_actions), pas ici.
    UNION ALL
    SELECT 'network', 'GUILD', r.guild_id, e.name, NULL, NULL, r.validated_at,
      jsonb_build_array(
        jsonb_build_object('key', 'deposited', 'done', true),
        jsonb_build_object('key', 'validated', 'done', true),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        -- Pas de besoin sans quête : tant que la guilde n'a aucune quête publiée, la dernière étape est d'en créer une.
        CASE WHEN EXISTS (SELECT 1 FROM quests q WHERE q.guild_id = r.guild_id
                          AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false))
          THEN jsonb_build_object('key', 'first_needs', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
            WHERE q.guild_id = r.guild_id AND n.status = 'OPEN'))
          ELSE jsonb_build_object('key', 'first_quest', 'done', false) END)
    FROM integration_records r JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id, me
    WHERE r.validated_by = me.uid

    -- 5. Quête dont on est responsable et qui a un cadre (activée depuis le site d'une guilde ou publiée ici).
    UNION ALL
    SELECT 'quest', 'QUEST', q.id, q.title, NULL, NULL, min(c.published_at),
      jsonb_build_array(
        jsonb_build_object('key', 'cadre', 'done', true),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1),
        jsonb_build_object('key', 'needs_reviewed', 'done', NOT EXISTS (SELECT 1 FROM need_suggestions s
          WHERE s.quest_id = q.id AND s.kind = 'implied' AND s.status = 'suggested')),
        jsonb_build_object('key', 'needs', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')))
    FROM quests q JOIN quest_cadres c ON c.quest_id = q.id, me
    WHERE q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(q.id, me.uid)
    GROUP BY q.id, q.title

    -- 6. Compétences → services réservables.
    UNION ALL
    SELECT 'skills', 'PROFILE', me.uid, NULL, NULL, NULL, min(k.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'confirm', 'done', bool_or(k.status = 'confirmed')),
        jsonb_build_object('key', 'service', 'done', EXISTS (SELECT 1 FROM services v
          WHERE v.provider_user_id = me.uid AND coalesce(v.is_active, true) AND NOT coalesce(v.is_deleted, false))),
        jsonb_build_object('key', 'availability', 'done', EXISTS (SELECT 1 FROM availability_rules a
          WHERE a.provider_user_id = me.uid AND coalesce(a.is_active, true))),
        jsonb_build_object('key', 'first_booking', 'done', EXISTS (SELECT 1 FROM bookings b
          WHERE b.provider_user_id = me.uid AND b.status IN ('ACCEPTED', 'CONFIRMED', 'COMPLETED'))))
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.category IN ('SKILLS', 'MENTORSHIP') AND k.status <> 'dismissed'
    GROUP BY me.uid

    -- 7. Votre profil, pour un compte de moins de 90 jours (décision de PA du 11/12 : le compte s'ouvre sans rien
    -- demander, le prénom et le nom viennent juste après, le reste ici, à son rythme).
    UNION ALL
    SELECT 'profile', 'PROFILE', me.uid, NULL, NULL, NULL, p.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'name', 'done', coalesce(btrim(p.name), '') <> ''),
        jsonb_build_object('key', 'photo', 'done', coalesce(p.avatar_url, '') <> ''),
        jsonb_build_object('key', 'linkedin', 'done', coalesce(p.linkedin_url, '') <> ''),
        jsonb_build_object('key', 'territory', 'done', EXISTS (SELECT 1 FROM user_territories ut WHERE ut.user_id = me.uid)),
        jsonb_build_object('key', 'interests', 'done', EXISTS (SELECT 1 FROM user_topics tp WHERE tp.user_id = me.uid)))
    FROM profiles p, me
    WHERE p.user_id = me.uid AND p.created_at > now() - interval '90 days'

    -- 8. Votre initiative, créée depuis moins de 90 jours (« Faire connaître mon initiative », ou à la main) :
    -- guilde ou lieu qu'on a créé (hors fiches importées et réseaux intégrés, qui ont leur parcours)…
    UNION ALL
    SELECT 'initiative', 'GUILD', g.id, g.name, NULL, NULL, g.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(g.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(g.logo_url, '') <> ''),
        jsonb_build_object('key', 'members', 'done', (SELECT count(*) FROM guild_members m WHERE m.guild_id = g.id) > 1),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
          WHERE q.guild_id = g.id AND n.status = 'OPEN')))
    FROM guilds g, me
    WHERE g.created_by_user_id = me.uid AND NOT coalesce(g.is_deleted, false) AND g.auto_created_by_agent_id IS NULL
      AND g.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM integration_records r WHERE r.guild_id = g.id)

    -- … quête hors guilde qu'on a lancée (une quête à cadre a déjà le parcours « quest »)…
    UNION ALL
    SELECT 'initiative', 'QUEST', q.id, q.title, NULL, NULL, q.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(q.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(q.cover_image_url, '') <> ''),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1))
    FROM quests q, me
    WHERE q.created_by_user_id = me.uid AND q.guild_id IS NULL AND q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false)
      AND q.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM quest_cadres c WHERE c.quest_id = q.id)

    -- … ou organisation dont on est le contact.
    UNION ALL
    SELECT 'initiative', 'COMPANY', c.id, c.name, NULL, NULL, c.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(c.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(c.logo_url, '') <> ''))
    FROM companies c, me
    WHERE c.contact_user_id = me.uid AND NOT coalesce(c.is_deleted, false) AND c.created_at > now() - interval '90 days'
  )
  ,
  -- Chaque étape porte « skipped » quand la personne l'a passée ; un parcours dont il ne reste que des étapes
  -- passées n'est plus en cours.
  marked AS (
    SELECT j.*, (
      SELECT jsonb_agg(e || jsonb_build_object('skipped', EXISTS (
          SELECT 1 FROM journey_step_skips s
          WHERE s.user_id = (SELECT uid FROM me) AND s.journey = j.journey
            AND s.context_key = coalesce(j.cid::text, '') AND s.step_key = e ->> 'key'))
        ORDER BY o)
      FROM jsonb_array_elements(j.steps) WITH ORDINALITY AS x(e, o)
    ) AS marked_steps
    FROM all_journeys j
  )
  SELECT j.journey, j.ctype, j.cid, j.cname, j.ref_id, j.ref_name, j.marked_steps, j.started
  FROM marked j
  WHERE (SELECT uid FROM me) IS NOT NULL
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(j.marked_steps) e
                WHERE NOT (e ->> 'done')::boolean AND NOT (e ->> 'skipped')::boolean)
$$;

REVOKE ALL ON FUNCTION public.my_journeys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_journeys() TO authenticated;
