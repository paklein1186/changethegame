-- Sièges, étape 9 : les catégories héritées des packs deviennent le badge « Adhérent ».
-- Décision de PA (2026-12-03) : seules les personnes adhèrent ; l'appartenance d'une entité passe par ses badges
-- d'appartenance (catégories par nature, réglées par chaque guilde), qui ne donnent aucun niveau.
--   Citoyen soutenant, Membre sympathisant, Membre lieu, Allié, Partenaire territorial -> Adhérent (statut, N2, cotisation requise).
-- Le site Trois-Tiers ne connaît que « adherent » pour toutes ces formules (communaute.yaml) : les codes s'alignent.
-- Comptage en production avant la conversion (2026-12-03) : une seule personne porte un de ces rôles (Citoyen soutenant,
-- niveau 2) ; Membre lieu, Allié et Partenaire territorial, qui donnaient N3, n'ont aucun porteur. Personne ne perd N3.
-- Retour en arrière : supabase/rollbacks/20261213090000_convert_pack_roles.sql (les rôles et attributions sont archivés).

-- 1. Sauvegarde des formules touchées, pour pouvoir revenir en arrière.
CREATE TABLE IF NOT EXISTS public.pack_roles_conversion_backup (
  guild_id uuid NOT NULL,
  plan_code text NOT NULL,
  badge_codes text[] NOT NULL,
  converted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, plan_code)
);
ALTER TABLE public.pack_roles_conversion_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pack_roles_conversion_backup FROM anon, authenticated;
GRANT ALL ON public.pack_roles_conversion_backup TO service_role;

INSERT INTO public.pack_roles_conversion_backup (guild_id, plan_code, badge_codes)
SELECT guild_id, code, badge_codes FROM public.guild_membership_plans
WHERE badge_codes && ARRAY['citoyen_soutenant', 'membre_sympathisant', 'membre_lieu', 'allie', 'partenaire_territorial']
ON CONFLICT (guild_id, plan_code) DO NOTHING;

-- 2. Catalogue : « Adhérent » remplace les cinq catégories. Familles et durée posées pour les nouvelles guildes aussi.
CREATE OR REPLACE FUNCTION public.ensure_guild_default_roles(_guild_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_creator uuid; v_source uuid;
BEGIN
  SELECT created_by_user_id INTO v_creator FROM guilds WHERE id = _guild_id;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO entity_roles (entity_type, entity_id, code, name, color, level, requires_dues, sort_order, family, duration)
  SELECT 'guild', _guild_id, d.code, d.name, d.color, d.level, d.dues, d.sort, d.family, d.duration
  FROM (VALUES
    ('observateur', 'Observateur', '#94a3b8', 1::smallint, false, 10, 'statut', 'none'),
    ('adherent', 'Adhérent', '#22c55e', 2::smallint, true, 11, 'statut', 'none'),
    ('accompagnant', 'Accompagnant', '#0ea5e9', 3::smallint, true, 14, 'carte', 'none'),
    ('actif', 'Actif', '#3b82f6', 3::smallint, true, 17, 'carte', 'on_assign'),
    ('effectif', 'Effectif', '#8b5cf6', 3::smallint, true, 18, 'statut', 'none')
  ) AS d(code, name, color, level, dues, sort, family, duration)
  WHERE NOT EXISTS (SELECT 1 FROM entity_roles er WHERE er.entity_type = 'guild' AND er.entity_id = _guild_id AND er.code = d.code);

  SELECT id INTO v_source FROM entity_roles WHERE entity_type = 'guild' AND entity_id = _guild_id
    AND (code = 'source' OR (is_default AND name = 'Source')) ORDER BY (code = 'source') DESC NULLS LAST LIMIT 1;
  IF v_source IS NULL THEN
    INSERT INTO entity_roles (entity_type, entity_id, code, name, color, is_default, sort_order, family)
    VALUES ('guild', _guild_id, 'source', 'Source', '#6366f1', true, 0, 'fonction')
    ON CONFLICT DO NOTHING RETURNING id INTO v_source;
  ELSE
    UPDATE entity_roles SET code = 'source' WHERE id = v_source AND code IS NULL
      AND NOT EXISTS (SELECT 1 FROM entity_roles o WHERE o.entity_type = 'guild' AND o.entity_id = _guild_id AND o.code = 'source');
  END IF;
  IF v_creator IS NOT NULL AND v_source IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM entity_member_roles WHERE entity_role_id = v_source) THEN
    INSERT INTO entity_member_roles (entity_role_id, user_id) VALUES (v_source, v_creator) ON CONFLICT DO NOTHING;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.apply_guild_config_model(_guild_id uuid, _model text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.is_guild_admin(_guild_id, v_uid) OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'Only guild admins can change the guild model' USING ERRCODE = '42501';
  END IF;
  IF _model NOT IN ('open', 'membranes', 'cooperative', 'custom') THEN
    RAISE EXCEPTION 'Unknown guild model: %', _model USING ERRCODE = '22023';
  END IF;
  PERFORM public.ensure_guild_default_roles(_guild_id);
  IF _model IN ('membranes', 'cooperative') THEN
    UPDATE entity_roles er SET level = d.level, requires_dues = d.dues
    FROM (VALUES ('observateur', 1::smallint, false), ('adherent', 2::smallint, true), ('accompagnant', 3::smallint, true),
      ('actif', 3::smallint, true), ('effectif', 3::smallint, true)) AS d(code, level, dues)
    WHERE er.entity_type = 'guild' AND er.entity_id = _guild_id AND er.code = d.code;
  END IF;
  IF _model = 'cooperative' THEN UPDATE guilds SET enable_membership = true WHERE id = _guild_id; END IF;
  UPDATE guilds SET config_model = _model WHERE id = _guild_id;
END; $$;

-- 3. « Adhérent » dans chaque guilde, comme le catalogue de 0047 l'a fait pour les autres.
DO $$ DECLARE g record; BEGIN
  FOR g IN SELECT id FROM public.guilds LOOP PERFORM public.ensure_guild_default_roles(g.id); END LOOP;
END $$;

-- 4. Les porteurs gardent leur badge, sous son nouveau nom, avec la fin la plus lointaine (sans fin l'emporte).
--    Écrit par la migration (pas de jeton) : ni la cotisation ni la date de fin ne sont redemandées.
CREATE TEMP TABLE _pack_roles ON COMMIT DROP AS
SELECT er.id, er.entity_id AS guild_id FROM public.entity_roles er
WHERE er.entity_type = 'guild' AND er.code IN ('citoyen_soutenant', 'membre_sympathisant', 'membre_lieu', 'allie', 'partenaire_territorial');

INSERT INTO public.entity_member_roles (entity_role_id, user_id, expires_at)
SELECT DISTINCT ON (a.id, m.user_id) a.id, m.user_id, m.expires_at
FROM public.entity_member_roles m
JOIN _pack_roles p ON p.id = m.entity_role_id
JOIN public.entity_roles a ON a.entity_type = 'guild' AND a.entity_id = p.guild_id AND a.code = 'adherent'
WHERE m.scope_type IS NULL
ORDER BY a.id, m.user_id, m.expires_at DESC NULLS FIRST
ON CONFLICT (entity_role_id, user_id) DO UPDATE
  SET expires_at = CASE WHEN entity_member_roles.expires_at IS NULL OR EXCLUDED.expires_at IS NULL THEN NULL
    ELSE greatest(entity_member_roles.expires_at, EXCLUDED.expires_at) END;

-- 5. Les formules donnent « Adhérent » au lieu des anciennes catégories.
UPDATE public.guild_membership_plans p
SET badge_codes = (SELECT array_agg(DISTINCT c ORDER BY c) FROM unnest(
  array_cat(array(SELECT x FROM unnest(p.badge_codes) x
    WHERE x NOT IN ('citoyen_soutenant', 'membre_sympathisant', 'membre_lieu', 'allie', 'partenaire_territorial')), ARRAY['adherent'])) c)
WHERE p.badge_codes && ARRAY['citoyen_soutenant', 'membre_sympathisant', 'membre_lieu', 'allie', 'partenaire_territorial'];

-- 6. Les anciennes catégories sont archivées puis retirées (comme le catalogue de 0047).
INSERT INTO public.entity_roles_archive (id, entity_type, entity_id, name, color, is_default, sort_order, created_at, code, level, requires_dues, archive_reason)
SELECT er.id, er.entity_type, er.entity_id, er.name, er.color, er.is_default, er.sort_order, er.created_at, er.code, er.level, er.requires_dues,
  'conversion des catégories des packs'
FROM public.entity_roles er WHERE er.id IN (SELECT id FROM _pack_roles);
INSERT INTO public.entity_member_roles_archive (id, entity_role_id, user_id, created_at, expires_at, scope_type, scope_id, archive_reason)
SELECT m.id, m.entity_role_id, m.user_id, m.created_at, m.expires_at, m.scope_type, m.scope_id, 'conversion des catégories des packs'
FROM public.entity_member_roles m WHERE m.entity_role_id IN (SELECT id FROM _pack_roles);
DELETE FROM public.entity_member_roles WHERE entity_role_id IN (SELECT id FROM _pack_roles);
DELETE FROM public.entity_roles WHERE id IN (SELECT id FROM _pack_roles);

NOTIFY pgrst, 'reload schema';
