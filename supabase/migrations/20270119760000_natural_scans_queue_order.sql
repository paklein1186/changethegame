-- Les localités jamais cherchées passent avant celles qu'on réessaie (2027-01-02).
-- OpenStreetMap refuse nos demandes : chaque localité hors de France revenait en tête jusqu'à huit fois, et Joigny attendait derrière.
CREATE OR REPLACE FUNCTION public.claim_natural_scans(p_limit int DEFAULT 8)
RETURNS TABLE (territory_id uuid, latitude double precision, longitude double precision)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    SELECT s.territory_id FROM public.territory_natural_scans s
    JOIN public.territories t ON t.id = s.territory_id AND NOT t.is_deleted AND t.latitude IS NOT NULL AND t.longitude IS NOT NULL
    WHERE s.status = 'pending' AND s.next_try_at <= now()
    ORDER BY s.attempts, t.created_at DESC
    LIMIT least(greatest(p_limit, 1), 20)
    FOR UPDATE OF s SKIP LOCKED
  ), taken AS (
    UPDATE public.territory_natural_scans s
    SET attempts = s.attempts + 1, next_try_at = now() + make_interval(mins => 15 * (2 ^ s.attempts)::int), updated_at = now()
    FROM due WHERE s.territory_id = due.territory_id
    RETURNING s.territory_id
  )
  SELECT t.id, t.latitude, t.longitude FROM taken JOIN public.territories t ON t.id = taken.territory_id;
$$;
REVOKE ALL ON FUNCTION public.claim_natural_scans(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_natural_scans(int) TO service_role;
