import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { needResponseNews, newsSince } from "../needs";
import { awaitingBookings, awaitingDecisions, awaitingJourneySteps, awaitingQuestTasks, SITE } from "../awaiting";

export default defineTool({
  name: "what_awaits_me",
  title: "What awaits me on changethegame",
  description:
    "Everything that waits for the signed-in user, each with the link where they act: decisions others are waiting for (service requests, applications, badge and link requests, proposed quests, claims…), the next step of each of their journeys (some only wait for someone else), quests where tasks are assigned to them with the next due one, their upcoming bookings, and what changed since `since` on the responses they sent to quests' needs (accepted, declined). Read-only. Pass `since` as the time of your last check to get only what is new (7 days by default). Present the decisions first, because other people wait for them; never answer a request in the user's place.",
  inputSchema: {
    since: z.string().max(40).optional().describe("ISO date of your last check: news are counted from it (7 days by default, 90 at most)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ since }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const now = new Date().toISOString();
    const from = newsSince(since ?? null);
    const [pending, journeys, quests, bookings, responses] = await Promise.all([
      client.rpc("home_pending_actions"),
      client.rpc("my_journeys"),
      client.rpc("my_active_quests"),
      client.from("bookings")
        .select("id, service_id, provider_user_id, requester_id, start_date_time, requested_date_time, call_url, status")
        .or(`requester_id.eq.${userId},provider_user_id.eq.${userId}`)
        .in("status", ["ACCEPTED", "CONFIRMED"]).eq("is_deleted", false)
        .gte("start_date_time", now).order("start_date_time").limit(20),
      // Ses propres réponses aux besoins (proposer_id est un texte), décidées ou réalisées depuis la dernière fois.
      client.from("quest_proposals").select("id, title, status, need_id, updated_at, delivered_at")
        .eq("proposer_id", userId).not("need_id", "is", null).gte("updated_at", from)
        .order("updated_at", { ascending: false }).limit(20),
    ]);
    if (pending.error) return { content: [{ type: "text", text: pending.error.message }], isError: true };
    const titles = Object({});
    const serviceIds = Array.from(Object(bookings.data ?? []), (b) => String(Object(b).service_id));
    if (serviceIds.length) {
      const { data } = await client.from("services").select("id, title").in("id", serviceIds);
      for (const s of Array.from(Object(data ?? []), (r) => Object(r))) titles[s.id] = s.title;
    }
    const payload = {
      decisions_waiting_for_me: awaitingDecisions(pending.data),
      next_journey_steps: awaitingJourneySteps(journeys.data, userId),
      my_quest_tasks: awaitingQuestTasks(quests.data),
      upcoming_bookings: awaitingBookings(bookings.data, titles, userId),
      news_on_my_need_responses: needResponseNews(responses.data, from),
      news_since: from,
      home_url: `${SITE}/`,
      tasks_url: `${SITE}/work?tab=tasks`,
    };
    const empty = !payload.decisions_waiting_for_me.length && !payload.next_journey_steps.length
      && !payload.my_quest_tasks.length && !payload.upcoming_bookings.length
      && !payload.news_on_my_need_responses.length;
    return {
      content: [{ type: "text", text: empty ? "Nothing waits for the user right now. `list_my_tasks` lists their personal to-do list." : JSON.stringify(payload, null, 2) }],
      structuredContent: { ...payload },
    };
  },
});
