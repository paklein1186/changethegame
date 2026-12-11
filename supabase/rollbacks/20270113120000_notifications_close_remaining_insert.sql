-- Annule 20270113120000_notifications_close_remaining_insert.sql : remet la politique
-- de drizzle/migrations/0003 (tout compte connecté peut insérer une notification).
-- Rouvre la faille : seulement avec le code client d'avant send_notifications.
DROP POLICY IF EXISTS "Signed-in users can create notifications" ON public.notifications;
CREATE POLICY "Signed-in users can create notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND user_id IS NOT NULL);
