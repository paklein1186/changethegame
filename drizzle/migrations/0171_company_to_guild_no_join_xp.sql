-- Transformer en guilde une organisation qui a des membres échouait avec « Not authenticated » (2026-12-14) :
-- admin_company_to_guild efface les claims avant d'inscrire les membres, et le déclencheur trg_xp_guild_join
-- (xp_on_guild_join → grant_user_xp) exige une personne connectée. Choix de PA : les membres repris ne reçoivent pas
-- les 2 XP « a rejoint », puisqu'ils n'ont pas rejoint. La transformation pose un repère local à la transaction
-- (ctg.company_to_guild), que le déclencheur lit ; toute autre arrivée dans une guilde garde ses XP.
CREATE OR REPLACE FUNCTION public.xp_on_guild_join() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('ctg.company_to_guild', true), '') = 'on' THEN RETURN NEW; END IF;
  PERFORM public.grant_user_xp(NEW.user_id, 'GUILD_JOINED', 2, NULL, NULL, 'guild', NEW.guild_id::text);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.xp_on_guild_join() FROM PUBLIC, anon, authenticated;

-- Le repère est posé là où la transformation efface les claims et retiré là où elle les remet, sans réécrire le
-- reste de la fonction (20270118120000).
DO $patch$
DECLARE v_oid oid; v_def text; v_new text;
BEGIN
  SELECT p.oid INTO STRICT v_oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'admin_company_to_guild';
  v_def := pg_get_functiondef(v_oid);
  IF position('ctg.company_to_guild' IN v_def) > 0 THEN RETURN; END IF;
  v_new := replace(v_def,
    $s$PERFORM set_config('request.jwt.claims', '', true);$s$,
    $s$PERFORM set_config('ctg.company_to_guild', 'on', true);
  PERFORM set_config('request.jwt.claims', '', true);$s$);
  v_new := replace(v_new,
    $s$PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true);$s$,
    $s$PERFORM set_config('ctg.company_to_guild', 'off', true);
  PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true);$s$);
  IF (length(v_new) - length(replace(v_new, 'ctg.company_to_guild', ''))) / length('ctg.company_to_guild') <> 2 THEN
    RAISE EXCEPTION 'admin_company_to_guild : repère non posé (texte de la fonction inattendu)';
  END IF;
  EXECUTE v_new;
END $patch$;
