-- Moteur d'opportunités : chercher les compétences proches d'un besoin sans faire voyager son vecteur.
-- Jusqu'ici opportunity-engine lisait tous les besoins avec leur vecteur (1 536 nombres, ~20 Ko de texte chacun, par
-- pages de 1 000 : jusqu'à 4,7 s et des dépassements de délai, mesure de Lovable du 28/12), puis le renvoyait à
-- match_capabilities pour chaque besoin (jusqu'à 1,3 s par appel). Cette fonction lit le vecteur sur place.
-- Fonction nouvelle seulement : aucune table touchée, aucun verrou. Réservée au service (comme match_capabilities).
-- Retour arrière : supabase/rollbacks/20270119610000_match_capabilities_for_need.sql.
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.match_capabilities_for_need(p_need_id uuid, p_count integer DEFAULT 15)
RETURNS TABLE (id uuid, owner_type text, owner_id uuid, label text, description text, category text,
               evidence jsonb, confidence numeric, status text, similarity float)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_embedding vector(1536);
BEGIN
  SELECT n.embedding INTO v_embedding FROM public.opportunity_needs n WHERE n.id = p_need_id;
  IF v_embedding IS NULL THEN RETURN; END IF;
  -- Le vecteur est une variable : l'index hnsw de capabilities.embedding sert comme pour match_capabilities.
  RETURN QUERY
  SELECT c.id, c.owner_type, c.owner_id, c.label, c.description, c.category, c.evidence, c.confidence, c.status,
         (1 - (c.embedding <=> v_embedding))::float AS similarity
  FROM public.capabilities c
  WHERE c.embedding IS NOT NULL AND c.status <> 'dismissed'
  ORDER BY c.embedding <=> v_embedding
  LIMIT LEAST(GREATEST(p_count, 1), 50);
END $$;

REVOKE ALL ON FUNCTION public.match_capabilities_for_need(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_capabilities_for_need(uuid, integer) TO service_role;
