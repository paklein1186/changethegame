-- Annule 20270112160000_admin_security.sql (remet les règles d'avant, failles comprises).
DROP FUNCTION IF EXISTS public.notify_platform_admins(text, text, text, text, text, text);
DROP TRIGGER IF EXISTS alert_admins_new_user ON public.profiles;
DROP FUNCTION IF EXISTS public.alert_admins_new_user();
DROP FUNCTION IF EXISTS public.send_broadcast(text, uuid, text, text, uuid[], text, text, text, jsonb);
CREATE POLICY "Senders can insert broadcasts" ON public.broadcast_messages FOR INSERT WITH CHECK (auth.uid() = sender_user_id);
CREATE POLICY "System can insert broadcast recipients" ON public.broadcast_recipients FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.broadcast_messages bm WHERE bm.id = broadcast_id AND bm.sender_user_id = auth.uid()));
DROP TRIGGER IF EXISTS guard_message_sender_label ON public.direct_messages;
DROP FUNCTION IF EXISTS public.guard_message_sender_label();
DROP TRIGGER IF EXISTS guard_conversation_sender ON public.conversations;
DROP FUNCTION IF EXISTS public.guard_conversation_sender();
CREATE POLICY "Admins can manage roles" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Only superadmins can insert roles" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'));
-- forward_broadcast_reply : pour revenir à l'ancienne version (qui bouclait), réappliquer
-- supabase/migrations/20260221000258_a4bd2b04-87d1-4d82-9e7e-c18df737ddf1.sql.
