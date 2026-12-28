-- Validation unique des besoins supposés en attente sur les quêtes que PA gère (décision de PA du 28/12/2026) :
-- tous ceux que « Mon assistant » lui montre (même règle que my_need_suggestions : quête non supprimée, PA
-- administrateur de la quête), toutes guildes confondues. Les suggestions sont arrêtées pour ces quêtes, pour qu'il
-- n'en arrive plus jusqu'à leur reprise (« Proposer d'autres besoins » lève l'arrêt quête par quête).
--
-- Chaque besoin est écrit comme le fait accept_need_suggestion (statut OPEN, créé au nom de PA). Ses traductions
-- (label_i18n, reason_i18n) sont reprises.
-- À lancer seulement après la migration 20270119570000 (explore_needs allégée) : environ 60 % de besoins ouverts
-- en plus pour cette fonction.
--
-- Remplacer <ID_DU_COMPTE_DE_PA> par l'identifiant (auth.users.id) du compte de PA partout (quatre fois).

-- 1. Aperçu, en lecture seule : ce qui sera validé, par guilde.
SELECT coalesce(g.name, '(sans guilde)') AS guilde, count(DISTINCT s.quest_id) AS quetes, count(*) AS besoins
FROM public.need_suggestions s
JOIN public.quests q ON q.id = s.quest_id
LEFT JOIN public.guilds g ON g.id = q.guild_id
WHERE s.status = 'suggested' AND NOT coalesce(q.is_deleted, false)
  AND public.is_quest_admin(q.id, '<ID_DU_COMPTE_DE_PA>'::uuid)
GROUP BY 1 ORDER BY 3 DESC;

-- 2. Validation, en une transaction.
BEGIN;
DO $$
DECLARE
  v_user uuid := '<ID_DU_COMPTE_DE_PA>'::uuid;
  v_total int;
  v_done int := 0;
  v_quests int;
  r record;
  nid uuid;
BEGIN
  CREATE TEMP TABLE _a_valider ON COMMIT DROP AS
    SELECT s.id, s.quest_id, s.label, s.reason, s.category, s.label_i18n, s.reason_i18n
    FROM public.need_suggestions s
    JOIN public.quests q ON q.id = s.quest_id
    WHERE s.status = 'suggested' AND NOT coalesce(q.is_deleted, false)
      AND public.is_quest_admin(q.id, v_user);
  SELECT count(*), count(DISTINCT quest_id) INTO v_total, v_quests FROM _a_valider;
  -- Garde-fou : PA a parlé de 463 besoins ; au-delà de 600, on s'arrête sans rien écrire.
  IF v_total > 600 THEN
    RAISE EXCEPTION 'Trop de besoins à valider (%), rien n''est écrit', v_total;
  END IF;

  -- r et non s : une variable s masquait l'alias s de need_suggestions dans la requête ci-dessus (55000, 28/12).
  FOR r IN SELECT * FROM _a_valider LOOP
    INSERT INTO public.quest_needs (quest_id, title, description, category, status, created_by_user_id, title_i18n, description_i18n)
    VALUES (r.quest_id, r.label, r.reason, r.category, 'OPEN', v_user,
            coalesce(r.label_i18n, '{}'::jsonb), CASE WHEN r.reason IS NULL THEN '{}'::jsonb ELSE coalesce(r.reason_i18n, '{}'::jsonb) END)
    RETURNING id INTO nid;
    UPDATE public.need_suggestions SET status = 'accepted', quest_need_id = nid, updated_at = now() WHERE id = r.id;
    v_done := v_done + 1;
  END LOOP;

  -- Arrêt des suggestions pour ces quêtes, jusqu'à leur reprise.
  INSERT INTO public.need_suggestion_optouts (quest_id, decided_by)
  SELECT DISTINCT quest_id, v_user FROM _a_valider
  ON CONFLICT (quest_id) DO NOTHING;

  RAISE NOTICE 'Besoins validés : % sur % ; quêtes arrêtées : %', v_done, v_total, v_quests;
END $$;
COMMIT;

-- 3. Contrôle, en lecture seule : plus rien en attente sur ces quêtes, et l'arrêt est en place.
SELECT count(*) FILTER (WHERE s.status = 'suggested') AS encore_en_attente,
       count(*) FILTER (WHERE s.status = 'accepted' AND s.updated_at > now() - interval '1 hour') AS valides_dans_l_heure,
       (SELECT count(*) FROM public.need_suggestion_optouts o WHERE o.decided_at > now() - interval '1 hour') AS quetes_arretees
FROM public.need_suggestions s
JOIN public.quests q ON q.id = s.quest_id
WHERE NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(q.id, '<ID_DU_COMPTE_DE_PA>'::uuid);
