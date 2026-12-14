-- Nombre de sociétaires par classe de parts, lisible sans compte (lot 5 de l'audit « À propos », décision PA du
-- 2026-12-15 : le nombre seulement, par classe, sans aucun nom).
--
-- L'onglet Coopérative de /about et /shares affichent combien de sociétaires détiennent des parts A, B et C.
-- shareholdings reste fermée (la personne, les admins plateforme) : cette fonction n'en laisse sortir qu'un nombre
-- par classe, jamais un identifiant, un montant, un nombre de parts ou une date.
--
-- Ce qui compte comme détenu : une part non remboursée (refunded_at vide) d'au moins une unité. Une part n'est
-- écrite qu'une fois payée (stripe-webhook ou un admin plateforme) ; elle compte dès le paiement, agréée ou non,
-- comme is_cooperative_member (20270118160000) : le cercle restreint la rembourse s'il refuse l'agrément.
--
-- Un·e sociétaire est la personne (part sans organisation) ou l'organisation qui détient la part (company_id,
-- 20270117200000) : la part d'une organisation achetée par l'un de ses admins compte pour l'organisation, une fois.
-- Une personne qui détient des parts de deux classes compte dans chacune.
--
-- Les trois classes sont toujours renvoyées, à 0 s'il n'y a personne.
--
-- Retour arrière : supabase/rollbacks/20270119110000_cooperative_shareholder_counts.sql.
-- Test : supabase/tests/cooperative_shareholder_counts.sql.

CREATE OR REPLACE FUNCTION public.cooperative_shareholder_counts()
RETURNS TABLE (share_class text, holders integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.share_class,
         count(DISTINCT CASE WHEN sh.id IS NULL THEN NULL
                             WHEN sh.company_id IS NOT NULL THEN 'company:' || sh.company_id::text
                             ELSE 'person:' || sh.user_id::text END)::integer
  FROM (VALUES ('A'), ('B'), ('C')) AS c(share_class)
  LEFT JOIN public.shareholdings sh
    ON sh.share_class = c.share_class AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
  GROUP BY c.share_class
  ORDER BY c.share_class
$$;

REVOKE ALL ON FUNCTION public.cooperative_shareholder_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cooperative_shareholder_counts() TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.cooperative_shareholder_counts() IS
  'Sociétaires par classe de parts (A, B, C) : personnes ou organisations distinctes détenant une part payée non remboursée. Un nombre seulement, lisible sans compte ; shareholdings reste fermée.';
