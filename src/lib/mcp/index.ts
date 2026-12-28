import { auth, defineMcp } from "@lovable.dev/mcp-js";
import whoami from "./tools/whoami";
import searchQuests from "./tools/search-quests";
import getQuest from "./tools/get-quest";
import listMyQuests from "./tools/list-my-quests";
import listMyGuilds from "./tools/list-my-guilds";
import listMyTasks from "./tools/list-my-tasks";
import createPersonalTask from "./tools/create-personal-task";
import updatePersonalTask from "./tools/update-personal-task";
import getGuildActivity from "./tools/get-guild-activity";
import describeIntegrationFormat from "./tools/describe-integration-format";
import findExisting from "./tools/find-existing";
import proposeIntegration from "./tools/propose-integration";
import listMyEntities from "./tools/list-my-entities";
import getEntity from "./tools/get-entity";
import updateEntity from "./tools/update-entity";
import proposeQuestToGuild from "./tools/propose-quest-to-guild";
import listMyQuestProposals from "./tools/list-my-quest-proposals";
import describeSignals from "./tools/describe-signals";
import shareSignals from "./tools/share-signals";
import getMyUseCase from "./tools/get-my-use-case";
import confirmUseCase from "./tools/confirm-use-case";
import forgetSignals from "./tools/forget-signals";
import proposeQuestItems from "./tools/propose-quest-items";
import setWatch from "./tools/set-watch";
import getWatch from "./tools/get-watch";
import logWatchRun from "./tools/log-watch-run";
import whatAwaitsMe from "./tools/what-awaits-me";
import whoCouldHelp from "./tools/who-could-help";
import proposeMySkills from "./tools/propose-my-skills";
import listMySkills from "./tools/list-my-skills";
import proposeSectorDescriptions from "./tools/propose-sector-descriptions";
import setMySkillSector from "./tools/set-my-skill-sector";
import removeMySkill from "./tools/remove-my-skill";
import updateMySubtask from "./tools/update-my-subtask";
import completeMySubtask from "./tools/complete-my-subtask";
import leaveMySubtask from "./tools/leave-my-subtask";
import setQuestStatus from "./tools/set-quest-status";
import closeQuest from "./tools/close-quest";
import listMyIntegrationDrafts from "./tools/list-my-integration-drafts";
import suggestEntityEdit from "./tools/suggest-entity-edit";
import searchMethodologies from "./tools/search-methodologies";
import declareMyPractice from "./tools/declare-my-practice";
import proposeMethodology from "./tools/propose-methodology";
import findNeeds from "./tools/find-needs";
import proposeNeedHelp from "./tools/propose-need-help";
import getNeedResponse from "./tools/get-need-response";
import decideNeedResponse from "./tools/decide-need-response";

// The OAuth issuer must be the direct Supabase host, built from the project ref
// (inlined by Vite at build time) so this module stays import-safe.
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "changethegame",
  title: "changethegame",
  version: "0.1.0",
  instructions:
    "Tools for changethegame, a regenerative collaboration platform of quests, guilds and territories. Every call acts as the signed-in human: use `whoami` for their profile and balances, `list_my_quests` / `list_my_guilds` / `list_my_tasks` for their commitments, `what_awaits_me` when they ask what is waiting for them (decisions others wait for, next steps, tasks, bookings, each with its link), `who_could_help` to find who could help on the needs of the quests they lead, `find_needs` to find open needs of quests the user could answer and `propose_need_help` to send their response once they agree on the text, `get_need_response` to read a response, and `decide_need_response` for a lead to accept or decline one (two steps: a preview, then the word ACCEPT or DECLINE typed by the user), `list_my_skills` first, then `propose_my_skills` when they share their CV, LinkedIn profile or talk about what they do and agree to add the skills you recognise (they confirm each one on their profile), and `propose_sector_descriptions` to propose, for each sector of their skills, one sentence on what they offer there, `set_my_skill_sector` and `remove_my_skill` when the user asks to move or remove one of their skills, `search_quests` and `get_quest` to explore work, `search_methodologies` to find methods for facing climate crises (open-licence cards with their practitioners) and `declare_my_practice` when the user says they practise one (a steward recognises it later), `propose_methodology` when the user wants to add a methodology that is not there yet (search first; it waits in « Mon assistant » until the user creates it in one click), the personal-task tools to manage their to-do list, `update_my_subtask`, `complete_my_subtask` and `leave_my_subtask` for the quest subtasks assigned to them, `set_quest_status` for a quest they lead (finishing and cancelling stay in the quest's settings), `get_guild_activity` to follow everything new in one of their guilds since a date, and `describe_integration_format` → `find_existing` → `propose_integration` when the person asks to bring their learning network or organisation onto changethegame (they review the draft before anything is created); `list_my_integration_drafts` lists the drafts still waiting for their review, with each review link. For entities that already exist, `list_my_entities` lists what the user administers, stewards or belongs to, `get_entity` reads a public profile and `update_entity` changes it directly with the user's own rights (public profile fields, topics and territories only; tell the user what you changed); when the user does not manage an organisation, guild or quest, `suggest_entity_edit` sends the change to its admins, who accept or decline it. To start a new quest in a guild, use `propose_quest_to_guild`: in a guild the user administers, the quest is created at once with the user as its lead (no second validation by their own guild; give them its link); in another guild (for example a network such as Trois-Tiers) it goes to the guild's coordination, which activates or declines it; `list_my_quest_proposals` shows where each proposal stands. To help the user find their way, recognise how they use changethegame: read `describe_signals`, share short extracted signals with `share_signals` (with their consent, never content), present the result of `get_my_use_case` as a question, record their answer with `confirm_use_case`, and erase on request with `forget_signals`. To bring what a document, a web page or the conversation says about one of the user's quests (needs, resources, news, tasks), use `propose_quest_items`: by default the user publishes each item in « Mon espace › Mon assistant », unless they chose to let you publish some kinds directly; it also takes new projects and actors of a guild's network, always left for the user to validate. During any conversation, when the user mentions something that concerns one of their quests or guilds (a need, a resource, an event, a result, funding, a task, a new project or partner), offer to send it with `propose_quest_items` (origin conversation, source_visibility interne unless it comes from a public page) and send it only once they agree. Once the user's network or projects are on changethegame, offer `set_watch`: it gives a scheduled task to install in the user's own assistant, which at each run reads `get_watch`, looks through everything the assistant can read (public web and the connectors the user plugged in), sends what is new and well-sourced with `propose_quest_items` (origin veille) and ends with `log_watch_run`. All data is scoped by the platform's access rules — only what this user may see is returned.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  // PA's decision (2026-12-12): no usage telemetry leaves this server.
  metrics: false,
  tools: [
    whoami,
    searchQuests,
    getQuest,
    listMyQuests,
    listMyGuilds,
    listMyTasks,
    createPersonalTask,
    updatePersonalTask,
    getGuildActivity,
    describeIntegrationFormat,
    findExisting,
    proposeIntegration,
    listMyEntities,
    getEntity,
    updateEntity,
    proposeQuestToGuild,
    listMyQuestProposals,
    describeSignals,
    shareSignals,
    getMyUseCase,
    confirmUseCase,
    forgetSignals,
    proposeQuestItems,
    setWatch,
    getWatch,
    logWatchRun,
    whatAwaitsMe,
    whoCouldHelp,
    proposeMySkills,
    listMySkills,
    proposeSectorDescriptions,
    setMySkillSector,
    removeMySkill,
    updateMySubtask,
    completeMySubtask,
    leaveMySubtask,
    setQuestStatus,
    closeQuest,
    listMyIntegrationDrafts,
    suggestEntityEdit,
    searchMethodologies,
    declareMyPractice,
    proposeMethodology,
    findNeeds,
    proposeNeedHelp,
    getNeedResponse,
    decideNeedResponse,
  ],
});
