# supabase

- The territory map's popup and the territory ranking read only `territory_activity_counts()` (SECURITY INVOKER): a territory counts what is linked to it and to everything it contains (children, bioregion members), each quest or structure once, never deleted or draft records (PA's decision, 2026-12-14: the Province of Namur showed 0 quests while one of its communes had one). Rerun `supabase/tests/territory_activity_counts_subtree.sql` after touching it.

- `contribution_logs.contribution_type` is the OCU enum (TIME, EXPENSES…): a trigger must never insert a reward label (`subtask_completed`, `quest_completed`) there. The old triggers on `quest_subtasks` and `quests` did, so no task or quest could be marked done until 20270118180000; they now write no contribution (screens and `close_quest` write the TIME one).
- `admin_company_to_guild` sets the transaction-local `ctg.company_to_guild` while it copies members, and `xp_on_guild_join` skips the 2 XP then (PA's decision, 2026-12-14: taken-over members did not join); `grant_user_xp` needs a signed-in caller, so any server path that inserts `guild_members` without one fails unless it does the same.
