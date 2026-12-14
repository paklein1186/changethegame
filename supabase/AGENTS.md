# supabase

- The territory map's popup and the territory ranking read only `territory_activity_counts()` (SECURITY INVOKER): a territory counts what is linked to it and to everything it contains (children, bioregion members), each quest or structure once, never deleted or draft records (PA's decision, 2026-12-14: the Province of Namur showed 0 quests while one of its communes had one). Rerun `supabase/tests/territory_activity_counts_subtree.sql` after touching it.
