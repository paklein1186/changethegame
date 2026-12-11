-- Signaux et cas d'usage, lot B (note « Signaux et collèges », 11/12) : les signaux que l'assistant de la personne
-- (son Claude, avec ses propres connecteurs) transmet par le MCP, et la confirmation du cas d'usage par la personne.
--
-- Principes (décisions de la note) :
-- * changethegame ne lit jamais une boîte mail, un agenda ou un Drive : l'assistant lit chez la personne et ne
--   transmet que des signaux typés et courts (un domaine, un titre, un lien), avec leur source, jamais le contenu ;
-- * les types sont fermés (profile_signal_types) ; une valeur fait 120 caractères au plus, une preuve 200, sans
--   retour à la ligne ; le poids vient du catalogue, l'assistant ne peut que le baisser ;
-- * seule la personne lit ses signaux, les voit et les efface (Réglages › Visibilité) ; les admins de la plateforme
--   ne voient que des totaux (use_case_coverage) ;
-- * un signal expire après 90 jours, sauf s'il porte un cas d'usage que la personne a confirmé ;
-- * rien n'est conclu sans la personne : le cas d'usage reste une hypothèse jusqu'à confirm_use_cases.

-- Catalogue des types de signaux.
CREATE TABLE IF NOT EXISTS public.profile_signal_types (
  code text PRIMARY KEY,
  use_case text NOT NULL,
  weight smallint NOT NULL CHECK (weight BETWEEN 1 AND 3),
  label_fr text NOT NULL,
  label_en text NOT NULL,
  examples text NOT NULL DEFAULT ''
);
ALTER TABLE public.profile_signal_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Signal types are public" ON public.profile_signal_types;
CREATE POLICY "Signal types are public" ON public.profile_signal_types FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.profile_signal_types FROM anon, authenticated;
GRANT SELECT ON public.profile_signal_types TO anon, authenticated;

INSERT INTO public.profile_signal_types (code, use_case, weight, label_fr, label_en, examples) VALUES
  ('projet_en_construction', 'porteur_projet', 2, 'Projet en construction', 'Project in the making', 'Notion, GitHub ou Miro publics ; « on lance », « on cherche une équipe »'),
  ('recherche_financement', 'porteur_projet', 2, 'Cherche un financement', 'Looking for funding', 'fils sur un appel à projets, un dossier Erasmus+ (thème seulement)'),
  ('pitch_ou_business_plan', 'entrepreneur', 3, 'Pitch ou business plan', 'Pitch deck or business plan', 'document déposé : pitch deck, business plan, table de capitalisation'),
  ('vocabulaire_entrepreneur', 'entrepreneur', 2, 'Vocabulaire d''entrepreneur', 'Entrepreneur vocabulary', '« levée », « traction », « clients », « MVP »'),
  ('societe_commerciale', 'entrepreneur', 3, 'Société commerciale', 'Commercial company', 'numéro d''entreprise (BCE, SIREN) d''une société'),
  ('site_de_structure', 'organisation', 3, 'Site d''une structure', 'Organisation website', 'domaine propre avec mentions légales'),
  ('page_linkedin_organisation', 'organisation', 3, 'Page LinkedIn d''organisation', 'LinkedIn company page', 'linkedin.com/company/…'),
  ('statuts_ou_rapport_annuel', 'organisation', 3, 'Statuts ou rapport annuel', 'Statutes or annual report', 'document déposé'),
  ('domaine_email_organisation', 'organisation', 2, 'Adresse au domaine d''une structure', 'Organisation e-mail domain', 'seul le domaine : exemple.org'),
  ('titre_de_direction', 'organisation', 2, 'Titre de direction', 'Leadership title', 'signature : « directrice », « coordinateur »'),
  ('outil_de_gestion', 'organisation', 2, 'Outil de gestion branché', 'Management tool connected', 'Odoo, Dolibarr, logiciel comptable (présence seulement)'),
  ('page_appel_a_projets', 'financeur', 3, 'Page d''appel à projets', 'Call for proposals page', '« nos lauréats », « appel à projets », « grants »'),
  ('reglement_appel_a_projets', 'financeur', 3, 'Règlement d''appel à projets', 'Call rules', 'règlement, grille d''évaluation'),
  ('domaine_fondation', 'financeur', 3, 'Domaine d''une fondation ou d''un fonds', 'Foundation or fund domain', 'seul le domaine'),
  ('vocabulaire_financeur', 'financeur', 2, 'Vocabulaire de financeur', 'Funder vocabulary', '« bénéficiaires », « lauréats », « instruction », « décaissement »'),
  ('titre_de_financeur', 'financeur', 3, 'Titre de financeur', 'Funder title', '« program officer », « chargée de programmes »'),
  ('fonds_d_investissement', 'investisseur', 3, 'Fonds d''investissement', 'Investment fund', 'site ou page d''un fonds, ticket, critères ESG'),
  ('vocabulaire_investisseur', 'investisseur', 2, 'Vocabulaire d''investisseur', 'Investor vocabulary', '« ticket », « due diligence », « portefeuille »'),
  ('page_adhesion_membres', 'reseau', 3, 'Page d''adhésion ou de membres', 'Membership page', '« adhérer », « devenir membre », agenda des événements'),
  ('charte_ou_manifeste', 'reseau', 2, 'Charte ou manifeste', 'Charter or manifesto', 'document déposé (jamais la liste des membres)'),
  ('outil_communautaire', 'reseau', 2, 'Outil de communauté branché', 'Community tool connected', 'Slack, Discord, Mattermost (présence seulement)'),
  ('plateforme_adhesion', 'reseau', 2, 'Plateforme de cotisations ou de dons', 'Membership or donation platform', 'HelloAsso, OpenCollective, Donorbox'),
  ('vocabulaire_reseau', 'reseau', 2, 'Vocabulaire de réseau', 'Network vocabulary', '« membres », « animation », « adhésion », « cotisation »'),
  ('page_de_lieu', 'lieu', 3, 'Page d''un lieu', 'Venue page', '« réserver un espace », programmation, adresse physique'),
  ('ateliers_et_permanences', 'lieu', 2, 'Ateliers et permanences', 'Workshops and open hours', 'créneaux ouverts dans l''agenda (sans titres)'),
  ('domaine_public', 'territoire', 3, 'Domaine d''une administration', 'Public administration domain', '.gouv.fr, .wallonie.be, commune, province'),
  ('plan_territorial', 'territoire', 3, 'Plan ou diagnostic territorial', 'Territorial plan', 'plan climat, PCDR, PCAET, schéma régional'),
  ('titre_public', 'territoire', 3, 'Titre dans une collectivité', 'Local authority title', '« chargé de mission transition », « échevine »'),
  ('vocabulaire_territoire', 'territoire', 2, 'Vocabulaire de territoire', 'Territory vocabulary', '« habitants », « élus », « commune », « transition »'),
  ('profil_linkedin_personne', 'contributeur', 2, 'Profil LinkedIn personnel', 'Personal LinkedIn profile', 'linkedin.com/in/… collé par la personne'),
  ('prise_de_rendez_vous', 'contributeur', 2, 'Page de prise de rendez-vous', 'Booking page', 'Calendly, Cal.com'),
  ('cv_ou_presentation', 'contributeur', 3, 'CV ou présentation personnelle', 'CV or personal profile', 'document déposé'),
  ('vocabulaire_mission', 'contributeur', 2, 'Vocabulaire de mission', 'Freelance vocabulary', '« mission », « tarif journalier », « accompagnement »'),
  ('programme_pedagogique', 'formateur', 3, 'Programme pédagogique', 'Curriculum', 'programme, support de cours'),
  ('activite_de_recherche', 'formateur', 2, 'Activité de recherche', 'Research activity', 'publications, laboratoire, université'),
  ('portfolio_creatif', 'creatif', 2, 'Portfolio créatif', 'Creative portfolio', 'Instagram, YouTube, Vimeo, Bandcamp, Behance'),
  ('souhaite_sieger', 'steward', 2, 'Veut s''engager dans la gouvernance', 'Wants to take part in governance', '« siéger », « collège », « prendre des parts »')
ON CONFLICT (code) DO UPDATE SET use_case = EXCLUDED.use_case, weight = EXCLUDED.weight,
  label_fr = EXCLUDED.label_fr, label_en = EXCLUDED.label_en, examples = EXCLUDED.examples;

-- Signaux d'une personne.
CREATE TABLE IF NOT EXISTS public.profile_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type text NOT NULL REFERENCES public.profile_signal_types(code) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('conversation', 'lien', 'email', 'boite_mail', 'agenda', 'document', 'connecteur', 'registre')),
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 120 AND value !~ '[\r\n]'),
  evidence text CHECK (evidence IS NULL OR (char_length(evidence) <= 200 AND evidence !~ '[\r\n]')),
  weight smallint NOT NULL CHECK (weight BETWEEN 1 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '90 days',
  confirmed_at timestamptz,
  UNIQUE (user_id, signal_type, value)
);
CREATE INDEX IF NOT EXISTS profile_signals_user_idx ON public.profile_signals (user_id);
CREATE INDEX IF NOT EXISTS profile_signals_expiry_idx ON public.profile_signals (expires_at) WHERE confirmed_at IS NULL;
ALTER TABLE public.profile_signals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "People read their own signals" ON public.profile_signals;
CREATE POLICY "People read their own signals" ON public.profile_signals FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "People delete their own signals" ON public.profile_signals;
CREATE POLICY "People delete their own signals" ON public.profile_signals FOR DELETE TO authenticated USING (user_id = auth.uid());
-- Écriture seulement par share_profile_signals et confirm_use_cases.
REVOKE ALL ON public.profile_signals FROM anon;
REVOKE INSERT, UPDATE ON public.profile_signals FROM authenticated;
GRANT SELECT, DELETE ON public.profile_signals TO authenticated;

-- Cas d'usage confirmés par la personne (un ou deux). Colonnes non lisibles par les comptes (les colonnes de profiles
-- ne sont lisibles qu'une fois accordées une à une, et celles-ci ne le sont pas) : la personne les lit par
-- use_case_scores() et les écrit par confirm_use_cases, qui tient aussi l'échéance de ses signaux.
-- La contrainte borne une écriture directe éventuelle à un ou deux des douze cas.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS confirmed_use_cases text[];
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS use_cases_confirmed_at timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_confirmed_use_cases_check') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_confirmed_use_cases_check CHECK (
      confirmed_use_cases IS NULL OR (
        cardinality(confirmed_use_cases) BETWEEN 1 AND 2
        AND confirmed_use_cases <@ ARRAY['porteur_projet', 'entrepreneur', 'organisation', 'financeur', 'investisseur', 'reseau',
                                         'lieu', 'territoire', 'contributeur', 'formateur', 'creatif', 'steward']::text[]
      )
    );
  END IF;
END $$;

-- Recevoir des signaux de l'assistant.
CREATE OR REPLACE FUNCTION public.share_profile_signals(p_signals jsonb)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := auth.uid();
  v_item jsonb;
  v_idx int := 0;
  v_type profile_signal_types%ROWTYPE;
  v_source text;
  v_value text;
  v_evidence text;
  v_weight int;
  v_saved int := 0;
  v_refused jsonb := '[]'::jsonb;
  v_active int;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_signals) IS DISTINCT FROM 'array' OR jsonb_array_length(p_signals) = 0 THEN
    RAISE EXCEPTION 'Expected a non-empty array of signals' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_signals) > 20 THEN
    RAISE EXCEPTION 'At most 20 signals per call' USING ERRCODE = '22023';
  END IF;

  DELETE FROM profile_signals WHERE user_id = v_user AND confirmed_at IS NULL AND expires_at <= now();

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_signals) LOOP
    v_idx := v_idx + 1;
    v_source := lower(btrim(coalesce(v_item->>'source', '')));
    v_value := btrim(coalesce(v_item->>'value', ''));
    v_evidence := nullif(btrim(coalesce(v_item->>'evidence', '')), '');
    SELECT * INTO v_type FROM profile_signal_types WHERE code = lower(btrim(coalesce(v_item->>'type', '')));

    IF NOT FOUND THEN
      v_refused := v_refused || jsonb_build_object('index', v_idx, 'reason', 'unknown type');
    ELSIF v_source NOT IN ('conversation', 'lien', 'email', 'boite_mail', 'agenda', 'document', 'connecteur', 'registre') THEN
      v_refused := v_refused || jsonb_build_object('index', v_idx, 'reason', 'unknown source');
    ELSIF char_length(v_value) = 0 OR char_length(v_value) > 120 OR v_value ~ '[\r\n]' THEN
      v_refused := v_refused || jsonb_build_object('index', v_idx, 'reason', 'value must be one short line (120 characters at most)');
    ELSIF v_evidence IS NOT NULL AND (char_length(v_evidence) > 200 OR v_evidence ~ '[\r\n]') THEN
      v_refused := v_refused || jsonb_build_object('index', v_idx, 'reason', 'evidence must be one short line (200 characters at most)');
    ELSE
      v_weight := CASE WHEN (v_item->>'weight') ~ '^[1-3]$' THEN least(v_type.weight, (v_item->>'weight')::int) ELSE v_type.weight END;
      INSERT INTO profile_signals (user_id, signal_type, source, value, evidence, weight)
      VALUES (v_user, v_type.code, v_source, v_value, v_evidence, v_weight)
      ON CONFLICT (user_id, signal_type, value) DO UPDATE
        SET source = EXCLUDED.source, evidence = EXCLUDED.evidence, weight = EXCLUDED.weight,
            expires_at = greatest(profile_signals.expires_at, now() + interval '90 days');
      v_saved := v_saved + 1;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_active FROM profile_signals WHERE user_id = v_user;
  IF v_active > 200 THEN
    RAISE EXCEPTION 'Too many signals kept for this person (200 at most): forget some first' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('saved', v_saved, 'refused', v_refused);
END;
$$;

-- Confirmer un ou deux cas d'usage (ou tout retirer avec un tableau vide).
CREATE OR REPLACE FUNCTION public.confirm_use_cases(p_codes text[])
RETURNS text[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := auth.uid();
  v_codes text[];
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT array_agg(DISTINCT c ORDER BY c) INTO v_codes
  FROM unnest(coalesce(p_codes, '{}'::text[])) AS c WHERE btrim(c) <> '';
  IF cardinality(coalesce(v_codes, '{}')) > 2 THEN
    RAISE EXCEPTION 'Confirm one or two use cases' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(coalesce(v_codes, '{}')) c WHERE c NOT IN ('porteur_projet', 'entrepreneur', 'organisation', 'financeur', 'investisseur', 'reseau',
                           'lieu', 'territoire', 'contributeur', 'formateur', 'creatif', 'steward')) THEN
    RAISE EXCEPTION 'Unknown use case' USING ERRCODE = '22023';
  END IF;

  UPDATE profiles
  SET confirmed_use_cases = CASE WHEN cardinality(coalesce(v_codes, '{}')) = 0 THEN NULL ELSE v_codes END,
      use_cases_confirmed_at = CASE WHEN cardinality(coalesce(v_codes, '{}')) = 0 THEN NULL ELSE now() END
  WHERE user_id = v_user;

  -- Les signaux qui portent un cas confirmé n'expirent plus ; les autres reprennent leur échéance.
  UPDATE profile_signals s
  SET confirmed_at = CASE WHEN t.use_case = ANY(coalesce(v_codes, '{}')) THEN coalesce(s.confirmed_at, now()) ELSE NULL END,
      expires_at = CASE WHEN t.use_case = ANY(coalesce(v_codes, '{}')) THEN s.expires_at
                        ELSE greatest(s.expires_at, now() + interval '30 days') END
  FROM profile_signal_types t
  WHERE s.user_id = v_user AND t.code = s.signal_type;

  RETURN coalesce(v_codes, '{}');
END;
$$;

-- Les signaux de l'assistant entrent dans le score (un type compte une fois, à son poids le plus fort).
CREATE OR REPLACE FUNCTION public.use_case_assistant_signals(p_user uuid)
RETURNS TABLE(use_case text, signal text, n integer, points integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.use_case, 'assistant:' || s.signal_type, count(*)::int, max(s.weight)::int
  FROM profile_signals s
  JOIN profile_signal_types t ON t.code = s.signal_type
  WHERE s.user_id = p_user AND (s.confirmed_at IS NOT NULL OR s.expires_at > now())
  GROUP BY t.use_case, s.signal_type;
$$;

DROP FUNCTION IF EXISTS public.use_case_scores();
CREATE FUNCTION public.use_case_scores()
RETURNS TABLE(use_case text, score integer, confirmed boolean, signals jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT auth.uid() AS uid
  ),
  sig AS (
    SELECT s.* FROM me, public.use_case_signals(me.uid) s WHERE me.uid IS NOT NULL
    UNION ALL
    SELECT a.* FROM me, public.use_case_assistant_signals(me.uid) a WHERE me.uid IS NOT NULL
  ),
  conf AS (
    SELECT unnest(p.confirmed_use_cases) AS use_case FROM profiles p, me WHERE p.user_id = me.uid
  ),
  cases AS (
    SELECT use_case FROM sig UNION SELECT use_case FROM conf
  )
  SELECT c.use_case,
         coalesce((SELECT sum(points) FROM sig WHERE sig.use_case = c.use_case), 0)::int,
         EXISTS (SELECT 1 FROM conf WHERE conf.use_case = c.use_case),
         coalesce((SELECT jsonb_agg(jsonb_build_object('signal', signal, 'n', n, 'points', points) ORDER BY points DESC, signal)
                   FROM sig WHERE sig.use_case = c.use_case), '[]'::jsonb)
  FROM cases c
  ORDER BY 3 DESC, 2 DESC, 1;
$$;

-- Mesure des admins : on ajoute les confirmations et le nombre de personnes ayant des signaux de l'assistant.
CREATE OR REPLACE FUNCTION public.use_case_coverage()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')
  ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  WITH people AS (
    SELECT p.user_id, p.confirmed_use_cases FROM profiles p WHERE NOT coalesce(p.is_agent, false)
  ),
  scores AS (
    SELECT x.user_id, x.use_case, sum(x.points)::int AS score
    FROM (
      SELECT pe.user_id, s.use_case, s.points FROM people pe CROSS JOIN LATERAL public.use_case_signals(pe.user_id) s
      UNION ALL
      SELECT pe.user_id, a.use_case, a.points FROM people pe CROSS JOIN LATERAL public.use_case_assistant_signals(pe.user_id) a
    ) x
    GROUP BY x.user_id, x.use_case
  ),
  best AS (
    SELECT DISTINCT ON (user_id) user_id, use_case, score
    FROM scores ORDER BY user_id, score DESC, use_case
  ),
  confirmed AS (
    SELECT unnest(confirmed_use_cases) AS use_case FROM people WHERE confirmed_use_cases IS NOT NULL
  ),
  all_cases AS (
    SELECT use_case FROM scores UNION SELECT use_case FROM confirmed
  )
  SELECT jsonb_build_object(
    'accounts', (SELECT count(*) FROM people),
    'recognized', (SELECT count(*) FROM best WHERE score >= 3),
    'weak', (SELECT count(*) FROM best WHERE score < 3),
    'unknown', (SELECT count(*) FROM people) - (SELECT count(*) FROM best),
    'confirmed', (SELECT count(*) FROM people WHERE confirmed_use_cases IS NOT NULL),
    'with_assistant_signals', (SELECT count(DISTINCT s.user_id) FROM profile_signals s JOIN people pe ON pe.user_id = s.user_id),
    'by_case', coalesce((
      SELECT jsonb_agg(jsonb_build_object('use_case', a.use_case, 'top', a.top, 'any', a.anyone, 'confirmed', a.conf)
                       ORDER BY a.top DESC, a.use_case)
      FROM (
        SELECT ac.use_case,
               (SELECT count(*) FROM best b WHERE b.use_case = ac.use_case AND b.score >= 3) AS top,
               (SELECT count(*) FROM scores s WHERE s.use_case = ac.use_case) AS anyone,
               (SELECT count(*) FROM confirmed c WHERE c.use_case = ac.use_case) AS conf
        FROM all_cases ac
      ) a
    ), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END;
$$;

-- Effacer les signaux expirés chaque nuit.
CREATE OR REPLACE FUNCTION public.purge_expired_profile_signals()
RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (DELETE FROM profile_signals WHERE confirmed_at IS NULL AND expires_at <= now() RETURNING 1)
  SELECT count(*)::int FROM d;
$$;

REVOKE ALL ON FUNCTION public.share_profile_signals(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_use_cases(text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.use_case_assistant_signals(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.use_case_scores() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.use_case_coverage() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.purge_expired_profile_signals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.share_profile_signals(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_use_cases(text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.use_case_assistant_signals(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.use_case_scores() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.use_case_coverage() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.purge_expired_profile_signals() TO service_role;

CREATE EXTENSION IF NOT EXISTS pg_cron;
DO $$
BEGIN
  PERFORM cron.unschedule('profile-signals-purge-daily');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
SELECT cron.schedule('profile-signals-purge-daily', '45 3 * * *', $cron$SELECT public.purge_expired_profile_signals();$cron$);
