# Agent notes

- Digest and home spotted-opportunity selections use a per-display seeded shuffle; reuse personal opportunity feedback for dismissals and invalidate all matching views without changing relevance scores. Other quest/guild panels retain relevance ordering.

- A guild's Work tab lists the open needs of its quests before its services (`GuildQuestNeeds`, `src/lib/guildQuestNeeds.ts`): written needs read from `quest_needs` with the reader's rights, assumed needs and who could help only from `get_opportunities`, so its visibility rules (assumed needs for managers and helpers only) still apply.

- Work lists use compact company memberships and one-minute query freshness; load drafts only when opened so inactive drafts do not compete with visible lists.

- The home's « À traiter » reads only `home_pending_actions()` (one SECURITY INVOKER query; links in `src/lib/pendingActions.ts`): add a new kind of request there rather than a client query, and keep each branch's « who decides » rule, because RLS alone would show guild admins every seat and affiliation of their guild. A kind belongs there only once a screen exists to answer it.

- The home's « Mes parcours » reads only `my_journeys()` (one SECURITY INVOKER query; links in `src/lib/journeys.ts`): every step is computed from real state, never ticked or rewarded by the client (PA's decision, 2026-12-11: the generic milestones were ticked by hand and paid from the browser). A step that waits for someone else has no link.

- « Mon espace » (`/work`) holds the person's own things (tasks, quests, structures, services and availability, bookings and requests, calendar, courses, wallet, contributions, drafts); `/me` holds settings only (PA's decision, 2026-12-11). Old addresses (`/me?tab=wallet`, `/me/bookings`, `/calendar`, `/settings/wallet`…) redirect through `SPACE_TABS_FROM_SETTINGS` and `App.tsx`, keeping their other parameters (payment returns). Link to `/work?tab=…` for anything new; the Feed holds « Suivis » and « Activité » (`/feed?view=…`), not the Network.

- Sign-up onboarding (`/onboarding`, `src/pages/OnboardingStart.tsx`) asks only « Qu'est-ce qui vous amène ? », languages, territory and interests, then opens the chosen journey (`src/lib/onboardingIntent.ts`); a pending `postAuthRedirect` (invitation, `/rejoindre`) wins over the intention. The detailed profile wizard lives at `/onboarding/complet` (PA's decision, 2026-12-11): do not add steps back to the first one.

- Deleting a guild or a quest marks it `is_deleted` (restorable by a platform admin from its page, `DeletedEntityBanner`), never erases it. Guild admins delete from Settings → Identity (`GuildDeleteSection`); quest leads and platform admins reach a quest's settings and tools from its page (`canAdministerQuest`), not only its creator. `guard_guild_deletion` refuses to delete a guild while paid memberships or seat orders are running, so no subscription keeps charging a vanished guild. Check the returned rows of these updates: RLS refuses silently.

- Home guild shortcuts come from `user_guild_favorites` (max 3, DB trigger); unpinning never unfollows, because heavy users follow many guilds and removing a shortcut must not cost a follow.

- Derive the guild header's membership-aware follow display through `guildFollowState`; keep this presentation rule tested without changing stored follows.

- A guild's description shows once (« À propos ») and is readable without an account unless the guild is invite-only (`guildDescriptionIsPublic`, PA's decision, 2026-12-11), on its page and in Explorer. A guild with dues (`guildDuesMode` not `none`) has a single entry button, « Adhérer », leading to its dues card, plus « Inscrire ma structure » to `/rejoindre` for euro guilds; never add the free « Rejoindre » back next to it. Euro guilds hide credits and CTG figures on their page (`hidesInternalEconomy`). A visitor sees how many members a guild has only through `guild_member_counts` (a number per guild, nothing for invite-only guilds; PA's decision, 2026-12-11); `guild_members` stays closed to them.

- Content fields (`description`, `logo_url`, `banner_url`…) hold real content only: never write placeholder text ("fiche en cours de complétion") or generated images (dicebear) into them, because they get copied into every card, search, Pi and agent feed and hide that the content is missing. Leave them empty and let the UI show the absence (`src/lib/guildCard.ts` for guild cards). Imported places are described by `supabase/functions/_shared/place-description.ts`, tested against filler text.

- A notification is written for someone else, in their language, not the actor's: build its text with `notifText(key, params)` (`src/lib/notificationText.ts`, keys under `notif.*` in src/i18n), which stores the key and parameters in `data.i18n` with a French fallback in `title`/`body`; the bell and the notifications page translate at display time. Never write an English or French sentence straight into `notifications.title`.

## Edge functions

- Keep `nodeModulesDir: "none"` in root `deno.json`: published functions resolve
  `npm:` imports from Deno's cache, not gitignored local dependency folders.
- Run `deno install` inside `supabase/functions` after a clean checkout or whenever
  `deno check` reports a missing package: the preview build type-checks every
  `supabase/functions/*/index.ts`, and the npm packages those functions import are
  declared in `supabase/functions/package.json` and installed into the gitignored
  `supabase/functions/node_modules`.
- The root `deno.json` import map is not cosmetic: it points the generated MCP
  function's `npm:@supabase/supabase-js@^2.95.3` at the `2.57.2` the hand-written
  functions pin, so one install satisfies both. Removing it makes the MCP function
  fail type checking again.
- `supabase/functions/mcp/index.ts` is generated by the `mcpPlugin()` in
  `vite.config.ts` from `src/lib/mcp/`. Author in `src/lib/mcp/`, never by hand.
  Because esbuild erases type annotations when bundling, tool handlers must build
  their result object inline (the literal `type: "text"` only survives where the
  return is contextually typed) and shared helpers must not rely on parameter
  annotations alone.

## Guild levels

- A person's guild level is `guild_member_level` (highest of admin/creator 5, unexpired guild-wide roles, active plans, member 2, follower 1); quest access and N2/N3 helpers read only it, never `guilds.quest_access_levels` (deprecated).
- Plans are cumulative in `user_guild_plans` (one row per plan); `user_guild_memberships` is a DB-maintained summary of the highest active plan. Server code writes plan state to `user_guild_plans` (webhooks, reminders); database triggers keep the two in sync, so never compute membership status from the summary alone.
- `user_guild_memberships` and `user_guild_plans` hold amounts and Stripe ids: only the person, their payer and the guild's admins read them. Show someone else's membership through `guild_adherent_ids` (member badges) or `profile_active_memberships` (profile), which return no amount, plan or Stripe id; never reopen the table to every signed-in user.

## Guild role catalogue

- Guild roles follow troistiers.space badge codes (catalogue in `ensure_guild_default_roles`: observateur, adherent, accompagnant, actif, effectif, source; the pack categories were converted to `adherent`, so never reintroduce them); `entity_roles.requires_dues` categories count only while `guild_dues_in_order` is true, and the DB refuses manual assignment otherwise: troistiers.space mirrors these badges, so access must match paid-up status.
- Plan categories (`guild_membership_plans.badge_codes`) are synced by the `user_guild_plans` trigger; never expire or grant them by hand in functions.
- Members request rights-giving badges (accompagnant, actif…) only through `request_guild_role`, and admins grant them only through `decide_guild_role_request`, which inserts into `entity_member_roles` so the dues and end-date triggers still apply. A badge is requestable only when its guild ticks `entity_roles.requestable` (PA's decision, 2026-12-04: these badges give rights, so they are granted after review); plan badges and the default badge are refused.
- Each guild describes its badges in Settings → Badges (`?tab=roles`): family, texts, level, duration on `entity_roles`, and affiliation categories in `guild_affiliation_categories`. Affiliation badges never grant a level (PA's decision); an entity type outside every category is refused by `request_affiliation` and `can_order_seats`, so check `guild_accepts_entity` before offering one. Rerun `supabase/tests/guild_badges_rls.sql` after touching them.

## Guild settings and linked entities

- Guild settings pages are grouped by `src/lib/guildSettingsSections.ts` (inventory in `docs/reglages-guilde.md`); keep every `?tab=` key, because sent notifications link to them. Euro guilds hide the internal economy but must still be able to reach it. « Adhérents à jour » rules (vote, quests, events) follow `guildDuesGate` on screen and `guild_members_only_allows` in the database, which refuses quests and events: change both together and rerun `supabase/tests/guild_members_only_creation.sql`. Write `features_config` only through `patchGuildFeatures` with the keys a page owns: the Tools page and « Qui peut… » share that column, and saving the whole object erased the other page's rules.
- `guild_entity_links` attaches organisations, places, guilds and territories to a guild; `partnerships` holds partners only, because its readers treat every accepted row as a partner. Write links through `request_guild_link` / `decide_guild_link` (or the service key for packs), and never expose `source_user_id` / `source_plan_code`.

## Seats and affiliations

- Only people are members; entities buy seats (`guild_membership_codes`, one row per seat). `guild_affiliations` says who belongs to which entity in a guild and who is its `referent`; the payment link never implies affiliation (a funder must not become the place of those it supports). Model and rules: `docs/adhesions-sieges.md`.
- Write affiliations only through their RPCs (or the service key for seats), and rerun `supabase/tests/entity_affiliations_rls.sql` after touching them. Seat orders (`guild_seat_orders`) own the Stripe subscription and customer; never store an entity's customer on a person's membership. Amounts come only from `seatQuote` on the server. Reversible migrations keep their undo script in `supabase/rollbacks/`, never in `supabase/migrations/`.
- Card and bank transfer payments share `prepareOrder` (`_shared/guild-euro-order.ts`): price, seats and solidarity code are decided there only. Invoices belong to the guild's accounting (Odoo for Trois-Tiers), never to this app or Stripe. A transfer order stores `virement_<id>` as its subscription id, an order extended before its end `paiement_<id>`; check the `sub_` prefix before calling Stripe or assuming a renewal.
- Call edge functions whose errors matter through `src/lib/callFunction.ts`: `functions.invoke` leaves `data` empty on a non-2xx answer, so `data?.error` never shows.
- The join page `/rejoindre/<guild>` finds an entity before creating one: use `search_join_entities` / `create_join_entity`, never a direct insert, so the same place or organisation is not created twice. Show seat tokens only through `my_seat_tokens`: guild admins can read every row of `guild_membership_codes`. Rerun `supabase/tests/join_onboarding_rls.sql` after touching these. `return_url` and `?retour=` stay checked on an allowlist (`returnUrl` in the checkout, `safeSiteReturn` on the page).
- Extending an entity order creates a new order that takes over the same seats (`renews_order_id`, `renew_order_seats`); never recreate seats for it, or occupants lose their access. Rerun `supabase/tests/seat_management_rls.sql` after touching seat management.

## Notifications

- Screens never insert into `notifications`: they call `sendNotifications` (`src/lib/sendNotifications.ts`), i.e. the `send_notifications` RPC, which accepts only the types in `notification_client_types()`, internal links, capped volumes and recipients linked to the sender (`notification_link_ok`), and records `sender_user_id`. The open INSERT policy let any account send any text and link to anyone. This is a generic barrier (PA's decision, 2026-12-11): later lots replace it with the exact proof of each action. A new notification type needs its place in that list and a link rule, and `notify-fan-out` keeps its own checks (`_shared/fan-out-authorization.ts`). Rerun `supabase/tests/notifications_send_rls.sql` after touching them.
- Booking notifications are the first themed lot: screens call `notifyBooking(bookingId, action)` (`src/lib/bookingNotification.ts`) after writing the booking, and the `notify_booking` RPC checks the caller's side (requester, provider or admin of the provider guild/company), that the booking's status matches the action, picks the recipients and writes the texts, once per action and recipient. `BOOKING_*` types are no longer in `notification_client_types()` and a booking no longer links two people in `notification_link_ok`; never add them back. Rerun `supabase/tests/notify_booking_rls.sql` after touching them.

## Guild messages

- A person writes to a guild only through `message_guild` (one conversation per person and guild, `conversations.guild_inbox_id`); every guild admin reads it, and `sync_guild_inbox_readers` adds new admins and removes former ones (PA's decision, 2026-12-04). Never add participants to these conversations by hand: the restrictive policies refuse it, because `cp_insert_restricted` would otherwise let any participant invite strangers into a member's messages.

## Quest classes and register

- A guild's quest classes (`guild_quest_classes`) set the default access of their quests (members = semi-sensitive, hidden = team only); a quest's own `access_mode` still wins. Access is decided by `quest_access_level` from the register (`quest_participants.access_level`: suivi sees the face, contributeur the content, equipe the internal tasks, lead administers), never by the screen. A row without `access_level` is a participant from before the register and keeps its old rights (équipe, admin for ADMIN/OWNER/HOST/CO_HOST).
- Write the register only through `set_quest_register_entry`; `guard_quest_participant` refuses that anyone gives themselves a role, a level, an end date or an acceptance, because the old policies let anyone join a public quest as ADMIN. Expiry (`ends_at`, closure + 3 months) applies only to explicit levels; a closed quest is read-only except for its leads (`quest_accepts_writes`: messages, replies, comments, decisions, rooms).
- Once a Trois-Tiers project is a quest, the quest is master (process of 8/12): `guild-quest-sync` `tasks_push` only creates subtasks missing from the quest and `register_push` only adds people, never changing levels, removing anyone or setting a class; `create_auto` answers 410, because a quest is born only from an explicit activation, by the guild's coordination or by a referent the site attests (`referent: true`, PA's decision of 8/12: the site's referents are validated by its coordination), who must belong to the guild and becomes lead. Contract in `docs/trois-tiers/quetes-guilde.md`. Never re-register someone listed in `quest_register_optouts`: people may leave a quest (decision of 26/11), and the sync must respect it.
- Close a quest through `close_quest` (button « Clôturer la quête », or choosing « Terminée » in its settings): its leads validate all unfinished subtasks (done, with the usual contribution for their assignees, none for an unassigned task) or block them all (left undone, frozen with the quest); subtasks moved from a guild's website are settled like the others, because once moved they belong to the quest (process of 8/12). Completion rewards go through `useQuestCompletionRewards` on both paths, so a quest is never rewarded twice or differently.
- A quest's cadre (`quest_cadres`, versioned, never rewritten) is published through `publish_quest_cadre` (or, once per quest, the site's hand-over in `guild-quest-sync`: `create` or `cadre_push`, `deja_verse` afterwards); people join through `join_quest` (current version + intention of 300 characters at most, checked by the database), and `quests.entry_mode` decides member, request or refusal. A member who has not accepted the current version, or whom the referent set to read, writes nothing: `quest_accepts_writes` reads `quest_member_read_only`, so every new write path must call it. Only the person writes their intention and acceptance (`guard_quest_participant`), because access follows the accepted cadre (PA's decisions of 8/12); the one exception is `register_push`, which carries what the person wrote and accepted on the site and only fills empty fields. Rerun `supabase/tests/quest_cadre_rls.sql` after touching it.
- A quest's meetings (`rituals` with `quest_id`, their occurrences and attendees) follow the quest's content and its territories its face; the site creates meetings and decisions only through `site_quest_meeting` / `site_quest_decision`, called by `guild-quest-sync` with the person's own CTG token (never the service key), so the database checks that person's rights; site codes are read only by their owners, because the feeds read them with the service key. Rerun `supabase/tests/quest_meetings_territories_rls.sql` after touching them.
- Quest contracts (`quest_contracts`, signatories, amendments, votes) are read like the quest's content; only its responsables create one, and signatories are its members (contributeur and above), added by the responsables or by themselves: the original policies let every signed-in user read every contract and refused other signatories, so contracts left without them. Filter candidates with `contractSignatoryIds` (a refused row fails the whole insert) and rerun `supabase/tests/quest_contracts_rls.sql` after touching them.
- Quest links (place concerned, partner, funder, sponsor) are `guild_entity_links` rows with `quest_id`; every reader of guild links filters `quest_id IS NULL`. The site's activation (`guild-quest-sync`) adds them by CTG id only, pending until the entity agrees unless the activating person manages it, because a guild must not name an organisation its funder without its consent. Rerun `supabase/tests/quest_register_rls.sql` and `supabase/tests/quest_access_levels.sql` after touching any of this.

## Territories

- A territory's `name` is its reference name in the place's own language (Wallonie, Bruxelles, España); its translations live in `name_i18n` ({fr, en}), shown through `src/lib/territoryName.ts` (`useTerritories`, `useTerritoryDetail` and `TerritoryLabel` already translate). Administrative territories carry a unique `official_code` (ISO 3166-1 country, ISO 3166-2 region/province/département, `FR:89206`-style for communes): creation goes through `src/lib/territoryPlacement.ts` / `territoryLookup.ts`, which reuse an existing territory and place a new one under its département, region or country, because territories created without a parent or twice (Switzerland, Brussels, a demo « Bourgogne-Franche-Comté ») made regional pages show 0. Never rename or merge a territory the FEVE demo seed finds by name (`ensureTerritory`) without updating the seed.
- A territory's « Résumé » tab reads its showcase (most active guilds and quests, most mobilised natural systems, over the territory and everything it contains) from `territory_highlights`, one SECURITY INVOKER query: keep new territory-wide lists in the database rather than adding client queries, because the page already fires about 25 requests and they saturated the database under load.
- Territory banners are free-licence photos of the place only (Wikidata's hand-picked pictures, then Commons photos taken inside it), stored with their credit in `stats.cover_photos` by `generate-territory-cover` and drawn at random on each visit (`coverPhotos` / `randomCover` in `src/lib/coverCredit.ts`); without one the page shows a plain background. Never generate a territory picture with AI again (PA's decision, 2026-12-11): it passed an invention off as the place.

## Network integration by AI

- A person's AI assistant prepares an integration dossier (`ctg-integration/0.1`, `src/lib/integration/format.ts`, spec in `docs/integration-reseau.md`) through the MCP tools `describe_integration_format`, `find_existing` and `propose_integration`; it only ever writes a draft (`save_integration_draft`). Drafts hold extracts of internal documents: only their author reads them, for 30 days, and validation deletes them (PA's decisions, 2026-12-10). Never let an assistant create guilds, quests or needs directly.
- For entities that already exist, the MCP tools `list_my_entities`, `get_entity` and `update_entity` read and change a public profile directly, with the person's own rights (PA's decisions, 2026-12-11): organisations, guilds, quests, territories (stewards), courses, quest needs and the person's own profile. RLS decides, never the service key; members write only what the site already lets them. Editable fields are listed in `src/lib/mcp/entityProfiles.ts` (never balances, verification, visibility, members, roles or a territory's name, never placeholder text or generated images); `update_entity` checks the returned rows, because RLS refuses an update silently. Creation still goes through a draft. Company admins (`is_company_admin`) edit their organisation, and `guard_company_protected_columns` keeps its balances, value factor, verification, featuring and contact for platform admins and server code. Rerun `bunx --bun deno check supabase/functions/mcp/index.ts` after touching `src/lib/mcp/`: it must not report more errors than before.
- A dossier's project that already exists as a quest or guild (same normalised name, `find_integration_project_matches`, SECURITY INVOKER so hidden quests stay hidden) is linked by default, never recreated (PA's decision, 2026-12-11): partner of the quest through `request_quest_link`, member of the guild's network through `request_guild_link`, pending until the other side's leads accept unless the person manages both. Needs go only into created quests or quests the person administers (`addsNeeds`).
- A member proposes a quest to a guild they do not administer (Trois-Tiers…) only through `propose_guild_quest` (MCP `propose_quest_to_guild`); the guild's coordination activates or declines it through `decide_guild_quest_proposal` (Settings → `?tab=quest-proposals`, « À traiter » `quest_proposal`). Activation creates the quest in the guild with the proposer as creator and lead, which is the explicit activation of the 8/12 process; the assistant itself never creates a quest (PA's decision, 2026-12-11).
- `/integrer` is the public how-to page (connector address, request and invitation to copy, the person's pending drafts); keep it free of anything a draft contains, because anyone can open it.
- Validation on `/integrer/<id>` creates through the same writes as manual creation and never recreates an existing guild: an imported page is claimed first, a guild the person does not administer is completed by its admins. `integration_records` keeps ids and sources, never the dossier. Rerun `supabase/tests/integration_drafts_rls.sql` after touching them.

## Courses

- Courses, lessons and enrolments live in the database only (`src/data/mock` is no longer read by course pages). Lesson content follows payment: readable by the author, or on a published course when the lesson is a preview, the course is free or the person is enrolled; a paid enrolment is written only by `stripe-webhook`, never by the browser. Show a course's outline through `course_outline` (titles without content); progress comes from `lesson_completions` and is computed by the database (`recompute_course_progress`), never written by the client.

## Imported places

- Claiming a page imported by an agent is a request (`guild_claim_requests`), decided by whoever manages that agent or a platform admin (`decide_guild_claim`). Never make the claimant admin directly: anyone could take over a real place's page.

## Language

- `profiles.preferred_language` stays empty until the person chooses: at first sign-in the app saves the screen language (`profileLanguageSync` in `src/lib/language.ts`). Never give it a default again: with `'en'` by default, every account created in French from a guild site switched to English.

## Contribution tokens

- Mint CTG only through evidence-checked, idempotent database functions; credit linked-subtask bonuses atomically with contribution logging, never through a client transaction insert, because an entry alone does not credit a wallet.
- Commons Pulse requires a platform admin or service role and locks the commons wallet during distribution, because concurrent or unprivileged calls must not spend the pool.
