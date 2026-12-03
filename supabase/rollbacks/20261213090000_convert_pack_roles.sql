-- Retour en arrière de 20261213090000_convert_pack_roles.sql, à lancer à la main.
-- Rend les cinq catégories des packs (depuis l'archive), leurs attributions et les badges des formules.
-- « Adhérent » reste, avec ses porteurs : il peut avoir été attribué depuis par une formule ou un admin.

-- 1. Catalogue de 0047 (drizzle/migrations/0047_guild_roles_badge_catalogue.sql).
CREATE OR REPLACE FUNCTION public.ensure_guild_default_roles(_guild_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_creator uuid; v_source uuid;
BEGIN
  SELECT created_by_user_id INTO v_creator FROM guilds WHERE id = _guild_id;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO entity_roles (entity_type, entity_id, code, name, color, level, requires_dues, sort_order)
  SELECT 'guild', _guild_id, d.code, d.name, d.color, d.level, d.dues, d.sort
  FROM (VALUES
    ('observateur', 'Observateur', '#94a3b8', 1::smallint, false, 10),
    ('citoyen_soutenant', 'Citoyen soutenant', '#22c55e', 2::smallint, true, 11),
    ('membre_sympathisant', 'Membre sympathisant', '#10b981', 2::smallint, true, 12),
    ('membre_lieu', 'Membre lieu', '#14b8a6', 3::smallint, true, 13),
    ('accompagnant', 'Accompagnant', '#0ea5e9', 3::smallint, true, 14),
    ('allie', 'Allié', '#ec4899', 3::smallint, true, 15),
    ('partenaire_territorial', 'Partenaire territorial', '#f97316', 3::smallint, true, 16),
    ('actif', 'Actif', '#3b82f6', 3::smallint, true, 17),
    ('effectif', 'Effectif', '#8b5cf6', 3::smallint, true, 18)
  ) AS d(code, name, color, level, dues, sort)
  WHERE NOT EXISTS (SELECT 1 FROM entity_roles er WHERE er.entity_type = 'guild' AND er.entity_id = _guild_id AND er.code = d.code);

  SELECT id INTO v_source FROM entity_roles WHERE entity_type = 'guild' AND entity_id = _guild_id
    AND (code = 'source' OR (is_default AND name = 'Source')) ORDER BY (code = 'source') DESC NULLS LAST LIMIT 1;
  IF v_source IS NULL THEN
    INSERT INTO entity_roles (entity_type, entity_id, code, name, color, is_default, sort_order)
    VALUES ('guild', _guild_id, 'source', 'Source', '#6366f1', true, 0)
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
    FROM (VALUES ('observateur', 1::smallint, false), ('citoyen_soutenant', 2::smallint, true), ('membre_sympathisant', 2::smallint, true),
      ('membre_lieu', 3::smallint, true), ('accompagnant', 3::smallint, true), ('allie', 3::smallint, true),
      ('partenaire_territorial', 3::smallint, true), ('actif', 3::smallint, true), ('effectif', 3::smallint, true)) AS d(code, level, dues)
    WHERE er.entity_type = 'guild' AND er.entity_id = _guild_id AND er.code = d.code;
  END IF;
  IF _model = 'cooperative' THEN UPDATE guilds SET enable_membership = true WHERE id = _guild_id; END IF;
  UPDATE guilds SET config_model = _model WHERE id = _guild_id;
END; $$;

-- 2. Les rôles et leurs attributions reviennent de l'archive, avec leurs identifiants d'origine.
INSERT INTO public.entity_roles (id, entity_type, entity_id, name, color, is_default, sort_order, created_at, code, level, requires_dues, family)
SELECT a.id, a.entity_type, a.entity_id, a.name, a.color, coalesce(a.is_default, false), a.sort_order, a.created_at, a.code, a.level,
  coalesce(a.requires_dues, false), CASE WHEN a.code IN ('citoyen_soutenant', 'membre_sympathisant') THEN 'statut' END
FROM public.entity_roles_archive a
WHERE a.archive_reason = 'conversion des catégories des packs'
  AND NOT EXISTS (SELECT 1 FROM public.entity_roles er WHERE er.id = a.id
    OR (er.entity_type = a.entity_type AND er.entity_id = a.entity_id AND er.code = a.code));
INSERT INTO public.entity_member_roles (id, entity_role_id, user_id, created_at, expires_at, scope_type, scope_id)
SELECT a.id, a.entity_role_id, a.user_id, a.created_at, a.expires_at, a.scope_type, a.scope_id
FROM public.entity_member_roles_archive a
WHERE a.archive_reason = 'conversion des catégories des packs'
  AND EXISTS (SELECT 1 FROM public.entity_roles er WHERE er.id = a.entity_role_id)
ON CONFLICT DO NOTHING;
DELETE FROM public.entity_member_roles_archive WHERE archive_reason = 'conversion des catégories des packs';
DELETE FROM public.entity_roles_archive WHERE archive_reason = 'conversion des catégories des packs';

-- 3. Les formules retrouvent leurs badges ; les guildes créées entre-temps reçoivent l'ancien catalogue.
UPDATE public.guild_membership_plans p SET badge_codes = b.badge_codes
FROM public.pack_roles_conversion_backup b WHERE b.guild_id = p.guild_id AND b.plan_code = p.code;
DROP TABLE IF EXISTS public.pack_roles_conversion_backup;
DO $$ DECLARE g record; BEGIN
  FOR g IN SELECT id FROM public.guilds LOOP PERFORM public.ensure_guild_default_roles(g.id); END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
