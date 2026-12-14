-- Annule 20270119090000_guild_type_chosen.sql : l'étape « Préciser le type » ne se coche de nouveau que pour un type autre que « Guilde ».
ALTER TABLE public.guilds DROP COLUMN IF EXISTS type_chosen_at;
