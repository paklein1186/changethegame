-- Étape 0 du chantier « adhésions, packs et onboarding » : clés MCP de guilde et flux publics des quêtes.

-- 1. Clés MCP : un admin de guilde pouvait modifier n'importe quelle colonne d'une clé, donc son créateur
--    (la personne au nom de qui elle écrit et dont le portefeuille paie) ou ses droits. Il peut seulement la révoquer.
REVOKE UPDATE ON public.guild_mcp_tokens FROM authenticated;
GRANT UPDATE (revoked_at) ON public.guild_mcp_tokens TO authenticated;

-- 2. Lecture seule par défaut ; la distribution d'XP et de $CTG est un droit à part (« economy »).
--    Les clés existantes ne le reçoivent pas.
ALTER TABLE public.guild_mcp_tokens ALTER COLUMN scopes SET DEFAULT ARRAY['read']::text[];
ALTER TABLE public.guild_mcp_tokens DROP CONSTRAINT IF EXISTS guild_mcp_tokens_scopes_check;
ALTER TABLE public.guild_mcp_tokens ADD CONSTRAINT guild_mcp_tokens_scopes_check
  CHECK (scopes <@ ARRAY['read', 'write', 'economy']::text[]) NOT VALID;

-- 3. Les flux de site demandent à la base ce qu'un visiteur anonyme peut voir, avec la clé de service.
GRANT EXECUTE ON FUNCTION public.my_quest_access_levels(uuid[]) TO service_role;
