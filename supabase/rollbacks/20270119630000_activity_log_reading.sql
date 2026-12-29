-- Retour arrière de 20270119630000_activity_log_reading : rouvre la lecture de tout le journal à toute personne
-- connectée (état du journal Drizzle 0003). À n'utiliser que si le Fil ou l'historique cassent.
SET LOCAL lock_timeout = '5s';
DROP POLICY IF EXISTS "Activity log: own rows and public interactions" ON public.activity_log;
CREATE POLICY "Signed-in users can read activity log" ON public.activity_log
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
GRANT SELECT ON public.activity_log TO anon, authenticated;
DROP FUNCTION IF EXISTS public.my_activity_history(integer);
