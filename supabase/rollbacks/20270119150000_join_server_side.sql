-- Annule 20270119150000_join_server_side.sql : rejoindre redevient décidé par l'écran seul.
-- ATTENTION : cela rouvre l'auto-inscription dans n'importe quelle guilde (même INVITE_ONLY), en HOST dans un pod,
-- et les candidatures créées directement en APPROVED. À ne lancer que si les écrans de la version précédente sont
-- republiés en même temps (ils écrivent directement dans les tables).
-- Les règles recréées sont celles d'avant, sous leurs noms d'origine ; une règle retirée par la boucle de la
-- migration sous un autre nom (voir ses NOTICE) est à recréer à la main.

-- Règles d'origine
DROP POLICY IF EXISTS "Guild admins add members" ON public.guild_members;
DROP POLICY IF EXISTS "Guild admins update members" ON public.guild_members;
DROP POLICY IF EXISTS "Guild admins remove members" ON public.guild_members;
DROP POLICY IF EXISTS "Company admins add members" ON public.company_members;
DROP POLICY IF EXISTS "Pod hosts add members" ON public.pod_members;

DROP POLICY IF EXISTS "Users can join guilds" ON public.guild_members;
CREATE POLICY "Users can join guilds" ON public.guild_members FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can join or admins can add members" ON public.guild_members;
CREATE POLICY "Users can join or admins can add members" ON public.guild_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.guild_members gm
    WHERE gm.guild_id = guild_members.guild_id AND gm.user_id = auth.uid() AND gm.role = 'ADMIN'));
DROP POLICY IF EXISTS "Guild admins manage members" ON public.guild_members;
CREATE POLICY "Guild admins manage members" ON public.guild_members FOR ALL TO authenticated
  USING (public.is_guild_admin(guild_id, auth.uid())) WITH CHECK (public.is_guild_admin(guild_id, auth.uid()));

DROP POLICY IF EXISTS "Users can join companies or admins can invite" ON public.company_members;
CREATE POLICY "Users can join companies or admins can invite" ON public.company_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = company_members.company_id AND cm.user_id = auth.uid() AND cm.role = 'ADMIN'));

DROP POLICY IF EXISTS "Users can join pods" ON public.pod_members;
CREATE POLICY "Users can join pods" ON public.pod_members FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can join pods or hosts can invite" ON public.pod_members;
CREATE POLICY "Users can join pods or hosts can invite" ON public.pod_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.pod_members pm
    WHERE pm.pod_id = pod_members.pod_id AND pm.user_id = auth.uid() AND pm.role = 'HOST'));

GRANT INSERT, UPDATE ON public.guild_applications, public.company_applications, public.pod_applications TO authenticated;
DROP POLICY IF EXISTS "Users can submit applications" ON public.guild_applications;
CREATE POLICY "Users can submit applications" ON public.guild_applications FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);
DROP POLICY IF EXISTS "Guild admins can update applications" ON public.guild_applications;
CREATE POLICY "Guild admins can update applications" ON public.guild_applications FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.guild_members WHERE guild_members.guild_id = guild_applications.guild_id
    AND guild_members.user_id = auth.uid() AND guild_members.role = 'ADMIN'));
DROP POLICY IF EXISTS "Users can submit pod applications" ON public.pod_applications;
CREATE POLICY "Users can submit pod applications" ON public.pod_applications FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);
DROP POLICY IF EXISTS "Pod admins can update pod applications" ON public.pod_applications;
CREATE POLICY "Pod admins can update pod applications" ON public.pod_applications FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.pod_members WHERE pod_members.pod_id = pod_applications.pod_id
    AND pod_members.user_id = auth.uid() AND pod_members.role = 'HOST'));
DROP POLICY IF EXISTS "Users can submit company applications" ON public.company_applications;
CREATE POLICY "Users can submit company applications" ON public.company_applications FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);
DROP POLICY IF EXISTS "Company admins can update company applications" ON public.company_applications;
CREATE POLICY "Company admins can update company applications" ON public.company_applications FOR UPDATE TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()));

-- Garde des rôles d'origine (20261204100000) : un admin d'organisation peut de nouveau nommer un OWNER.
CREATE OR REPLACE FUNCTION public.guard_member_role()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_allowed boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR upper(NEW.role::text) NOT IN ('ADMIN', 'OWNER') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.role::text = OLD.role::text AND NEW.user_id = OLD.user_id
     AND to_jsonb(NEW) -> TG_ARGV[0] = to_jsonb(OLD) -> TG_ARGV[0] THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'guild_members' THEN
    v_allowed := public.is_guild_admin((to_jsonb(NEW) ->> 'guild_id')::uuid, auth.uid());
  ELSE
    v_allowed := public.is_company_admin((to_jsonb(NEW) ->> 'company_id')::uuid, auth.uid())
      OR EXISTS (SELECT 1 FROM public.companies c
                 WHERE c.id = (to_jsonb(NEW) ->> 'company_id')::uuid AND c.contact_user_id = auth.uid());
  END IF;
  IF NOT (coalesce(v_allowed, false) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only an admin can name an admin' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- Fonctions et invitations (les invitations en cours sont perdues).
DROP FUNCTION IF EXISTS public.decide_join_application(text, uuid, boolean, text);
DROP FUNCTION IF EXISTS public.join_entity(text, uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.entity_join_add_member(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.create_entity_invitation(text, uuid, uuid, integer);
DROP TABLE IF EXISTS public.entity_invitations;
DROP FUNCTION IF EXISTS public.entity_invitation_hash(text);
DROP FUNCTION IF EXISTS public.entity_join_admin(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.is_pod_host(uuid, uuid);
