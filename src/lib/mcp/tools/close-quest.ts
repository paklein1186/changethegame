import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { CLOSE_WORD, closePreview, isCloseConfirmed } from "../myWork";
import { questCompletionRewards, validatedTaskRewards } from "../../questClosingRewards";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "close_quest",
  title: "Close a quest I lead (the user types CLOSE)",
  description:
    "Close (finish) a quest the signed-in user leads, exactly as « Clôturer la quête » in its settings: the quest becomes COMPLETED and read-only, and the completion rewards are distributed. This cannot be undone from here. Two steps, always: (1) call it WITHOUT `confirmation` to get what will happen (subtasks done and unfinished); show it to the user, and when subtasks are unfinished ask whether to validate them all (`remaining: validate`: marked done, with the usual contribution for their assignees) or block them all (`remaining: block`: left undone, frozen with the quest); then ask the user to type the word CLOSE, in capital letters, in their own message. (2) Call it again with `confirmation` set to exactly what the user typed. Never type CLOSE yourself, never infer it from « oui », « ok », « close » in lower case or an earlier instruction: only a user message containing CLOSE in capitals, written after you showed the preview, confirms. The platform refuses when the user does not lead the quest or the quest is already closed. Cancelling a quest (refunds) stays in its settings.",
  inputSchema: {
    quest_id: z.string().uuid().describe("The quest id, from list_my_quests."),
    remaining: z.enum(["validate", "block"]).optional().describe("What happens to unfinished subtasks, chosen by the user: validate (done, with contributions) or block (frozen). Required when the quest has unfinished subtasks."),
    confirmation: z.string().optional().describe("Exactly what the user typed to confirm: must be CLOSE in capital letters. Omit on the first call to get the preview."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  handler: async ({ quest_id, remaining, confirmation }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: quest, error: readError } = await client.from("quests")
      .select("id, title, status, closed_at, is_deleted, created_by_user_id, credit_reward, credit_budget").eq("id", quest_id).maybeSingle();
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    if (!quest || quest.is_deleted) return { content: [{ type: "text", text: "Quest not found or not visible to this user." }], isError: true };
    const url = `${SITE}/quests/${quest_id}`;
    if (quest.closed_at || quest.status === "COMPLETED" || quest.status === "CANCELLED") {
      return { content: [{ type: "text", text: `Nothing was changed: this quest is already closed. ${url}` }], isError: true };
    }
    const { data: tasks } = await client.from("quest_subtasks").select("status").eq("quest_id", quest_id);
    const preview = closePreview(quest, (tasks ?? []).map((t: { status: string | null }) => t.status));
    const needsChoice = preview.subtasks_unfinished > 0;

    if (!isCloseConfirmed(confirmation ?? null)) {
      const ask = {
        ...preview, url, closed: false,
        next_step: `${needsChoice ? `Ask the user whether to validate or block the ${preview.subtasks_unfinished} unfinished subtask(s). ` : ""}Then ask the user to type ${CLOSE_WORD} in capital letters, and call close_quest again with confirmation set to exactly what they typed.`,
        ...(confirmation ? { refused_confirmation: "The confirmation must be the word CLOSE in capital letters, typed by the user." } : {}),
      };
      return { content: [{ type: "text", text: JSON.stringify(ask, null, 2) }], structuredContent: { ...ask } };
    }
    if (needsChoice && !remaining) {
      return { content: [{ type: "text", text: `Nothing was changed: ${preview.subtasks_unfinished} subtask(s) are unfinished; ask the user whether to validate or block them, then call again with remaining.` }], isError: true };
    }

    const { data, error } = await client.rpc("close_quest", { p_quest_id: quest_id, p_remaining: needsChoice ? remaining : "block" });
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    const res = Object(data ?? {});
    const validated = Array.isArray(res.validated) ? res.validated : [];

    // Mêmes récompenses que « Clôturer la quête » (src/lib/questClosingRewards.ts), avec les droits de la personne.
    const { data: participants } = await client.from("quest_participants").select("user_id, status").eq("quest_id", quest_id);
    const ops = [...validatedTaskRewards(validated), ...questCompletionRewards(quest, participants ?? [], userId)];
    let rewardErrors = 0;
    for (const op of ops) {
      const call = op.op === "xp"
        ? client.rpc("grant_user_xp", { _target_user_id: op.userId, _type: op.type, _amount: op.amount, _topic_id: null, _territory_id: null,
          _related_entity_type: op.relatedEntityType, _related_entity_id: op.relatedEntityId })
        : op.op === "credits"
          ? client.rpc("grant_user_credits", { _target_user_id: op.userId, _amount: op.amount, _type: op.type, _source: op.source,
            _related_entity_type: op.relatedEntityType, _related_entity_id: op.relatedEntityId })
          : client.rpc("spend_user_credits", { _amount: op.amount, _type: op.type, _source: op.source,
            _related_entity_type: op.relatedEntityType, _related_entity_id: op.relatedEntityId });
      const { error: rewardError } = await call;
      if (rewardError) rewardErrors += 1;
    }

    const payload = {
      quest_id, title: preview.title, closed: true, status: "COMPLETED", url,
      subtasks_validated: validated.length, subtasks_blocked: Number(res.blocked ?? 0), contributions: Number(res.contributions ?? 0),
      rewards: ops.length, rewards_failed: rewardErrors,
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
