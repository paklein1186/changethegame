-- « Préciser le type de guilde » (Premiers pas d'une guilde) ne se cochait jamais quand le bon type était « Guilde »,
-- la valeur par défaut (PA, 2026-12-14 : « aucune action ne l'enlève »). type_chosen_at retient que les admins ont
-- choisi, même « Guilde ». Les guildes qui ont déjà un autre type sont considérées comme ayant choisi.
-- Annulation : supabase/rollbacks/20270119090000_guild_type_chosen.sql.
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS type_chosen_at timestamptz;
COMMENT ON COLUMN public.guilds.type_chosen_at IS 'Quand les admins ont choisi le type (même « Guilde ») ; vide = jamais choisi.';
UPDATE public.guilds SET type_chosen_at = created_at WHERE type_chosen_at IS NULL AND type::text <> 'GUILD';
