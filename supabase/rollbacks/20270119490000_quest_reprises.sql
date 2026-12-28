-- Annule 20270119490000_quest_reprises.sql. Les quêtes nées d'une reprise restent ; leur filiation est perdue.
DROP FUNCTION IF EXISTS public.quest_lineage(uuid);
DROP FUNCTION IF EXISTS public.reprise_quest(uuid, text, uuid, text, text, uuid, uuid[], uuid[], uuid[], boolean);
DROP FUNCTION IF EXISTS public.quest_reprise_form(uuid);
DROP FUNCTION IF EXISTS public.set_quest_reprise_open(uuid, boolean);
CREATE OR REPLACE FUNCTION public.activate_guild_quest_proposal(p_proposal_id uuid, p_decided_by uuid, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p guild_quest_proposals%ROWTYPE;
  v_quest uuid;
BEGIN
  SELECT * INTO p FROM guild_quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Proposition introuvable' USING ERRCODE = 'P0002'; END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'Cette proposition a déjà été traitée' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM guilds WHERE id = p.guild_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002';
  END IF;

  -- Les mêmes écritures qu'une création à la main (QuestCreate), au nom de la personne qui a proposé.
  INSERT INTO quests (title, description, status, monetization_type, reward_xp, is_featured, created_by_user_id,
                      guild_id, is_draft, payout_user_id, price_currency)
  VALUES (p.title, p.description, 'OPEN', 'FREE', 100, false, p.proposed_by, p.guild_id, false, p.proposed_by, 'EUR')
  RETURNING id INTO v_quest;
  INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
  VALUES (v_quest, 'GUILD', p.guild_id, 'PRIMARY', p_decided_by);
  INSERT INTO quest_affiliations (quest_id, entity_type, entity_id, created_by_user_id)
  VALUES (v_quest, 'GUILD', p.guild_id, p_decided_by);
  INSERT INTO quest_participants (quest_id, user_id, role, status, access_level)
  VALUES (v_quest, p.proposed_by, 'OWNER', 'ACTIVE', 'lead');

  UPDATE guild_quest_proposals
    SET status = 'accepted', decided_by = p_decided_by, decided_at = now(),
        decision_note = nullif(btrim(coalesce(p_note, '')), ''), quest_id = v_quest
    WHERE id = p.id;
  RETURN v_quest;
END $$;
DROP FUNCTION IF EXISTS public.quest_reprise_apply(uuid, jsonb, uuid);
DROP FUNCTION IF EXISTS public.quest_reprise_snapshot(uuid, uuid[], uuid[], uuid[], boolean);
DROP FUNCTION IF EXISTS public.quest_reprise_clean(text);
DROP FUNCTION IF EXISTS public.quest_is_reprisable(uuid);
DROP TABLE IF EXISTS public.quest_reprises;
ALTER TABLE public.guild_quest_proposals DROP COLUMN IF EXISTS reprise;
ALTER TABLE public.quests DROP COLUMN IF EXISTS reprise_open;
NOTIFY pgrst, 'reload schema';
