-- Annule 20270117130000_matching_confirmed_team.sql : retire quest_team_skills, puis rejouer les définitions de
-- get_opportunities_before_demo_feve (supabase/migrations/20270115180000_opportunities_format_links.sql) et de
-- opportunity_ping_candidates (supabase/migrations/20270117090000_opportunity_match_pings.sql).
DROP FUNCTION IF EXISTS public.quest_team_skills(uuid);
NOTIFY pgrst, 'reload schema';
