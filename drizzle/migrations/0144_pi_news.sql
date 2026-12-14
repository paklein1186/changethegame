-- Pi prend la parole (décisions de PA, 2026-12-13) : une pastille sur le bouton de Pi quand il a du nouveau, et à
-- l'ouverture « depuis ta dernière visite » : les pistes dont la personne a été prévenue, ce que son assistant
-- (connecteur MCP) a publié ou propose, une veille passée ou en retard, une analyse de compétences qui attend, des
-- compétences repérées à confirmer, des besoins supposés à valider, un dossier d'intégration à reprendre.
-- Pi ne s'ouvre jamais tout seul.
--
-- pi_news() ne lit que ce qui appartient à la personne (et, pour les besoins supposés, les quêtes qu'elle gère) ;
-- SECURITY DEFINER parce que capability_runs n'est pas lisible par les comptes. pi_news_seen retient la dernière
-- ouverture de Pi : un élément postérieur est « nouveau » et compte dans la pastille.

CREATE TABLE IF NOT EXISTS public.pi_news_seen (
  user_id uuid PRIMARY KEY,
  seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pi_news_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pi_news_seen FROM anon;
GRANT SELECT ON public.pi_news_seen TO authenticated;
GRANT ALL ON public.pi_news_seen TO service_role;
DROP POLICY IF EXISTS "Pi news seen: own" ON public.pi_news_seen;
CREATE POLICY "Pi news seen: own" ON public.pi_news_seen FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.pi_news_mark_seen()
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO pi_news_seen (user_id, seen_at) SELECT auth.uid(), now() WHERE auth.uid() IS NOT NULL
  ON CONFLICT (user_id) DO UPDATE SET seen_at = now();
$$;
REVOKE ALL ON FUNCTION public.pi_news_mark_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pi_news_mark_seen() TO authenticated;

-- { seen_at, has_assistant, items: [{ kind, n, label, detail, ref_id, at, fresh }] }
CREATE OR REPLACE FUNCTION public.pi_news()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_seen timestamptz;
  v_has_assistant boolean;
  v_items jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;
  SELECT s.seen_at INTO v_seen FROM pi_news_seen s WHERE s.user_id = v_uid;
  v_seen := coalesce(v_seen, now() - interval '7 days');

  -- « Son assistant » : la personne s'en sert déjà par le connecteur (veille, propositions, dossiers, compétences).
  v_has_assistant := EXISTS (SELECT 1 FROM assistant_watches w WHERE w.user_id = v_uid)
    OR EXISTS (SELECT 1 FROM assistant_proposals p WHERE p.user_id = v_uid)
    OR EXISTS (SELECT 1 FROM integration_drafts d WHERE d.user_id = v_uid)
    OR EXISTS (SELECT 1 FROM capabilities c WHERE c.owner_type = 'profile' AND c.owner_id = v_uid AND c.source = 'assistant');

  WITH items AS (
    -- Pistes dont la personne a été prévenue (pings du moteur), de chaque côté.
    SELECT CASE p.side WHEN 'lead' THEN 'matches_lead' ELSE 'matches_helper' END AS kind, count(*)::int AS n,
      (array_agg(q.title ORDER BY p.created_at DESC))[1] AS label, NULL::text AS detail,
      (array_agg(q.id ORDER BY p.created_at DESC))[1] AS ref_id, max(p.created_at) AS at
    FROM opportunity_match_pings p
    JOIN opportunity_matches m ON m.id = p.match_id
    JOIN quests q ON q.id = m.quest_id
    WHERE p.user_id = v_uid AND p.created_at > v_seen
    GROUP BY p.side

    -- Ce que l'assistant a publié tout seul (réglages de la personne), et ce qu'il propose.
    UNION ALL
    SELECT 'assistant_applied', count(*)::int, (array_agg(a.payload->>'title' ORDER BY a.decided_at DESC))[1], NULL,
      NULL, max(a.decided_at)
    FROM assistant_proposals a
    WHERE a.user_id = v_uid AND a.status = 'auto_applied' AND a.decided_at > v_seen
    HAVING count(*) > 0
    UNION ALL
    SELECT 'assistant_pending', count(*)::int, (array_agg(a.payload->>'title' ORDER BY a.created_at DESC))[1], NULL,
      NULL, max(a.created_at)
    FROM assistant_proposals a
    WHERE a.user_id = v_uid AND a.status = 'pending' AND a.expires_at > now()
    HAVING count(*) > 0

    -- Veilles : passée depuis la dernière visite (avec sa note), ou en retard sur son rythme.
    UNION ALL
    SELECT 'watch_ran', 1, w.label, left(w.last_run_note, 200), w.id, w.last_run_at
    FROM assistant_watches w
    WHERE w.user_id = v_uid AND w.active AND w.last_run_at > v_seen
    UNION ALL
    SELECT 'watch_late', 1, w.label, NULL, w.id,
      coalesce(w.last_run_at, w.created_at) + CASE w.cadence WHEN 'quotidienne' THEN interval '1 day'
        WHEN 'hebdomadaire' THEN interval '7 days' ELSE interval '31 days' END
    FROM assistant_watches w
    WHERE w.user_id = v_uid AND w.active
      AND coalesce(w.last_run_at, w.created_at) + CASE w.cadence WHEN 'quotidienne' THEN interval '2 days'
        WHEN 'hebdomadaire' THEN interval '9 days' ELSE interval '35 days' END < now()

    -- Analyse de compétences en attente : un CV ou une bio collés après le dernier passage du moteur.
    UNION ALL
    SELECT 'analysis_pending', 1, NULL, NULL, NULL, ci.updated_at
    FROM capability_inputs ci
    WHERE ci.user_id = v_uid AND nullif(btrim(coalesce(ci.cv_text, '')), '') IS NOT NULL
      AND ci.updated_at > coalesce((SELECT r.inferred_at FROM capability_runs r
                                     WHERE r.owner_type = 'profile' AND r.owner_id = v_uid), '-infinity'::timestamptz)

    -- Compétences repérées, pas encore confirmées.
    UNION ALL
    SELECT 'skills_to_confirm', count(*)::int, (array_agg(coalesce(c.label_i18n->>'fr', c.label) ORDER BY c.confidence DESC NULLS LAST))[1],
      NULL, NULL, max(c.updated_at)
    FROM capabilities c
    WHERE c.owner_type = 'profile' AND c.owner_id = v_uid AND c.status = 'inferred' AND c.merged_into IS NULL
      AND coalesce(c.is_domain, false) = false
    HAVING count(*) > 0

    -- Besoins supposés à valider, dans les quêtes que la personne gère.
    UNION ALL
    SELECT 'needs_to_validate', count(*)::int, (array_agg(q.title ORDER BY s.created_at DESC))[1], NULL,
      (array_agg(q.id ORDER BY s.created_at DESC))[1], max(s.created_at)
    FROM need_suggestions s
    JOIN quests q ON q.id = s.quest_id
    WHERE s.status = 'suggested' AND coalesce(q.is_deleted, false) = false AND public.is_quest_admin(q.id, v_uid)
    HAVING count(*) > 0

    -- Dossier d'intégration commencé, à reprendre (le plus récent, s'il n'est pas mis en attente).
    UNION ALL
    SELECT 'draft_to_resume', count(*) OVER ()::int, nullif(btrim(coalesce(d.payload #>> '{organisation,nom}', '')), ''),
      NULL, d.id, d.updated_at
    FROM integration_drafts d
    WHERE d.user_id = v_uid AND d.expires_at > now() AND d.held_at IS NULL
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'n', i.n, 'label', i.label, 'detail', i.detail,
      'ref_id', i.ref_id, 'at', i.at, 'fresh', i.at > v_seen) ORDER BY (i.at > v_seen) DESC, i.at DESC), '[]'::jsonb)
  INTO v_items
  FROM (SELECT DISTINCT ON (it.kind, CASE WHEN it.kind LIKE 'watch_%' THEN it.ref_id END) it.*
        FROM items it ORDER BY it.kind, CASE WHEN it.kind LIKE 'watch_%' THEN it.ref_id END, it.at DESC) i;

  RETURN jsonb_build_object('seen_at', v_seen, 'has_assistant', v_has_assistant, 'items', v_items);
END $$;
REVOKE ALL ON FUNCTION public.pi_news() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pi_news() TO authenticated;

NOTIFY pgrst, 'reload schema';
