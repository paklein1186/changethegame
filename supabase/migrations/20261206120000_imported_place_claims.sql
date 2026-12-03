-- Fiche importée par un agent : la revendiquer devient une demande, validée par la coordination.
-- Avant : toute personne connectée devenait aussitôt admin et créatrice de la fiche.
-- La coordination = qui gère l'agent (son créateur, les admins de la guilde qui le possède), ou un admin de la plateforme.
-- Retour en arrière : rejouer claim_auto_guild de 20260920110000_agent_sync.sql et supprimer la table.
CREATE TABLE IF NOT EXISTS public.guild_claim_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text CHECK (length(message) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'refused')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_guild_claim_requests_pending ON public.guild_claim_requests (guild_id, user_id) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.can_decide_guild_claim(p_guild_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_guild_id AND public.can_manage_agent(g.auto_created_by_agent_id, auth.uid())))
$$;
REVOKE ALL ON FUNCTION public.can_decide_guild_claim(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_decide_guild_claim(uuid) TO authenticated, service_role;

ALTER TABLE public.guild_claim_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_claim_requests FROM anon, authenticated;
GRANT SELECT ON public.guild_claim_requests TO authenticated;
GRANT ALL ON public.guild_claim_requests TO service_role;
DROP POLICY IF EXISTS "Claimant and coordination read claims" ON public.guild_claim_requests;
CREATE POLICY "Claimant and coordination read claims" ON public.guild_claim_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_decide_guild_claim(guild_id));

-- Même nom qu'avant : une page déjà ouverte au moment de la mise à jour crée une demande, elle ne prend plus la fiche.
DROP FUNCTION IF EXISTS public.claim_auto_guild(uuid);
CREATE OR REPLACE FUNCTION public.claim_auto_guild(p_guild_id uuid, p_message text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g guilds%ROWTYPE; v_rows int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO g FROM guilds WHERE id = p_guild_id;
  IF g.id IS NULL OR g.auto_created_by_agent_id IS NULL OR g.claimed_at IS NOT NULL OR g.is_deleted THEN
    RAISE EXCEPTION 'guild is not claimable' USING ERRCODE = '22023';
  END IF;
  INSERT INTO guild_claim_requests (guild_id, user_id, message)
  VALUES (p_guild_id, auth.uid(), nullif(btrim(left(p_message, 1000)), ''))
  ON CONFLICT (guild_id, user_id) WHERE status = 'pending' DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN; END IF;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT DISTINCT x.user_id, 'GUILD_CLAIM_REQUESTED', 'Fiche revendiquée', 'Une personne demande à gérer « ' || g.name || ' ».',
    'GUILD', g.id::text, '/guilds/' || g.id
  FROM (SELECT a.creator_user_id AS user_id FROM agents a WHERE a.id = g.auto_created_by_agent_id
        UNION SELECT m.user_id FROM agents a JOIN guild_members m ON a.owner_type = 'guild' AND m.guild_id = a.owner_id AND m.role = 'ADMIN'
        WHERE a.id = g.auto_created_by_agent_id) x
  WHERE x.user_id IS NOT NULL AND x.user_id <> auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.claim_auto_guild(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_auto_guild(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.decide_guild_claim(p_id uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r guild_claim_requests%ROWTYPE; g guilds%ROWTYPE; v_agent uuid;
BEGIN
  SELECT * INTO r FROM guild_claim_requests WHERE id = p_id;
  IF r.id IS NULL OR p_accept IS NULL OR NOT public.can_decide_guild_claim(r.guild_id) THEN
    RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501';
  END IF;
  -- La fiche d'abord : deux acceptations simultanées ne la donnent pas à deux personnes.
  SELECT * INTO g FROM guilds WHERE id = r.guild_id FOR UPDATE;
  SELECT * INTO r FROM guild_claim_requests WHERE id = p_id AND status = 'pending' FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;
  IF p_accept THEN
    IF g.claimed_at IS NOT NULL OR g.is_deleted THEN RAISE EXCEPTION 'guild is not claimable' USING ERRCODE = '22023'; END IF;
    UPDATE guild_members SET role = 'ADMIN' WHERE guild_id = g.id AND user_id = r.user_id;
    IF NOT FOUND THEN INSERT INTO guild_members (guild_id, user_id, role) VALUES (g.id, r.user_id, 'ADMIN'); END IF;
    SELECT agent_user_id INTO v_agent FROM agents WHERE id = g.auto_created_by_agent_id;
    DELETE FROM guild_members WHERE guild_id = g.id AND user_id = v_agent;
    UPDATE guilds SET claimed_at = now(), claimed_by = r.user_id, created_by_user_id = r.user_id WHERE id = g.id;
  END IF;
  -- Accepter une personne referme les autres demandes.
  WITH decided AS (
    UPDATE guild_claim_requests SET status = CASE WHEN p_accept AND id = r.id THEN 'accepted' ELSE 'refused' END,
      decided_by = auth.uid(), decided_at = now()
    WHERE status = 'pending' AND (id = r.id OR (p_accept AND guild_id = g.id)) RETURNING user_id, status)
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT d.user_id, 'GUILD_CLAIM_DECIDED', CASE d.status WHEN 'accepted' THEN 'Demande acceptée' ELSE 'Demande refusée' END,
    CASE d.status WHEN 'accepted' THEN 'Vous gérez maintenant « ' ELSE 'Votre demande n''a pas été retenue pour « ' END || g.name || ' ».',
    'GUILD', g.id::text, '/guilds/' || g.id FROM decided d;
END $$;
REVOKE ALL ON FUNCTION public.decide_guild_claim(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_guild_claim(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
