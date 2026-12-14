-- Annule 20270117235000_guild_network.sql : les fiches créées et les liens demandés restent (ce sont de vraies
-- structures et de vraies demandes) ; seuls la lecture publique des liens à confirmer, les fonctions et la transition
-- « invité → écarté » disparaissent.

-- Lecture des liens : version de 20261225090000_quest_classes_register.sql.
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND (quest_id IS NULL OR public.can_access_quest(quest_id)))
  OR (quest_id IS NULL AND public.is_guild_admin(guild_id, auth.uid()))
  OR (quest_id IS NOT NULL AND public.is_quest_admin(quest_id, auth.uid()))
  OR public.is_my_entity(entity_type, entity_id)
);

DROP FUNCTION IF EXISTS public.guild_network(uuid);
DROP FUNCTION IF EXISTS public.add_assistant_actor(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.my_assistant_actor_matches();
DROP FUNCTION IF EXISTS public.actor_entity_match(text, text, uuid);
ALTER TABLE public.actor_company_origins DROP COLUMN IF EXISTS proposal_id;

-- Garde des propositions : version de 20270115160000_assistant_watch.sql.
CREATE OR REPLACE FUNCTION public.guard_assistant_proposal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_settings record;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('applied', 'auto_applied', 'dismissed', 'a_inviter'))
    OR (OLD.status = 'a_inviter' AND NEW.status IN ('applied', 'dismissed'))) THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'pending' AND (NEW.applied_id IS NOT NULL OR NEW.decided_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Une proposition à traiter n''a pas de décision' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'auto_applied' AND OLD.status = 'pending' THEN
    SELECT auto_kinds, auto_internal INTO v_settings FROM assistant_settings WHERE user_id = NEW.user_id;
    IF NEW.kind IN ('projet', 'acteur') OR v_settings IS NULL OR NOT (NEW.kind = ANY(v_settings.auto_kinds))
       OR (NEW.source_visibility = 'interne' AND NOT v_settings.auto_internal) THEN
      RAISE EXCEPTION 'Cette proposition attend l''accord de la personne' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.status NOT IN ('pending', 'a_inviter') AND NEW.decided_at IS NULL THEN NEW.decided_at := now(); END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
