import { describe, expect, it } from "vitest";
import { logSubtaskContribution, writeOutcome, writeTaskStatus } from "../subtaskCompletion";

type Row = Record<string, unknown>;

/** Un faux client : chaque table répond ce qu'on lui donne, et on garde la trace des écritures. */
function fakeClient(
  tables: Record<string, { rows?: Row[]; error?: { message: string } | null; updated?: Row[] }>,
  rpcs: Record<string, { data: unknown; error?: { message: string } | null }> = {},
) {
  const writes: { table: string; op: string; payload?: unknown }[] = [];
  const from = (table: string) => {
    const conf = tables[table] ?? {};
    let op = "select";
    const q: Record<string, unknown> = {};
    const result = () => {
      if (op === "update" || op === "delete") return { data: conf.error ? null : (conf.updated ?? []), error: conf.error ?? null };
      if (op === "insert") return { data: conf.error ? null : { id: "log1" }, error: conf.error ?? null };
      if (op === "upsert") return { data: null, error: null };
      return { data: conf.rows ?? [], error: null };
    };
    for (const m of ["eq", "limit", "select"]) q[m] = () => q;
    q.maybeSingle = () => {
      const r = result();
      return Promise.resolve({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data });
    };
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
    q.update = (payload: unknown) => { op = "update"; writes.push({ table, op, payload }); return q; };
    q.insert = (payload: unknown) => { op = "insert"; writes.push({ table, op, payload }); return q; };
    q.upsert = (payload: unknown) => { op = "upsert"; writes.push({ table, op, payload }); return Promise.resolve({ data: null, error: null }); };
    q.delete = () => { op = "delete"; writes.push({ table, op }); return q; };
    return q;
  };
  const rpc = (name: string) => Promise.resolve(rpcs[name] ?? { data: null, error: { message: "missing function" } });
  return { client: { from, rpc } as never, writes };
}

describe("cocher une tâche depuis une liste de travail", () => {
  it("lit une écriture relue : erreur, refus silencieux de la base, ou ligne écrite", () => {
    expect(writeOutcome({ data: [{ id: "a" }], error: null })).toEqual({ status: "ok" });
    expect(writeOutcome({ data: [], error: null })).toEqual({ status: "refused" });
    expect(writeOutcome({ data: null, error: null })).toEqual({ status: "refused" });
    expect(writeOutcome({ data: null, error: { message: "boom" } })).toEqual({ status: "error", message: "boom" });
  });

  it("écrit le statut puis l'état de travail que lit la home ; rien de plus si la base refuse", async () => {
    const ok = fakeClient({ quest_subtasks: { updated: [{ id: "st1" }] } });
    expect(await writeTaskStatus(ok.client, "u1", "quest_subtask", "st1", "DONE")).toEqual({ status: "ok" });
    expect(ok.writes).toEqual([
      { table: "quest_subtasks", op: "update", payload: { status: "DONE" } },
      { table: "user_work_items", op: "upsert", payload: { user_id: "u1", entity_type: "quest_subtask", entity_id: "st1", work_state: "DONE" } },
    ]);

    const refused = fakeClient({ quest_subtasks: { updated: [] } });
    expect(await writeTaskStatus(refused.client, "u1", "quest_subtask", "st1", "DONE")).toEqual({ status: "refused" });
    expect(refused.writes.map((w) => w.table)).toEqual(["quest_subtasks"]);
  });

  it("écrit la contribution d'une sous-tâche faite une seule fois, en TIME, rattachée à la guilde de la quête", async () => {
    const subtask = { id: "st1", title: "Invitation & Onboarding Flow", quest_id: "q1", contribution_weight: 2, status: "DONE" };
    const fresh = fakeClient({ quest_subtasks: { rows: [subtask] }, contribution_logs: { rows: [] }, quests: { rows: [{ guild_id: "g1" }] } });
    expect(await logSubtaskContribution(fresh.client, "st1", "u1")).toEqual({ status: "written", id: "log1" });
    expect(fresh.writes).toHaveLength(1);
    expect(fresh.writes[0].payload).toMatchObject({
      user_id: "u1", quest_id: "q1", guild_id: "g1", subtask_id: "st1", contribution_type: "TIME", weighted_units: 2,
    });

    const already = fakeClient({ quest_subtasks: { rows: [subtask] }, contribution_logs: { rows: [{ id: "old" }] } });
    expect(await logSubtaskContribution(already.client, "st1", "u1")).toEqual({ status: "exists" });
    expect(already.writes).toHaveLength(0);
  });

  it("n'écrit aucune contribution pour une sous-tâche que la base ne dit pas faite", async () => {
    const notDone = fakeClient({ quest_subtasks: { rows: [{ id: "st1", quest_id: "q1", status: "BACKLOG" }] } });
    expect(await logSubtaskContribution(notDone.client, "st1", "u1")).toEqual({ status: "not_done" });
    expect(notDone.writes).toHaveLength(0);
  });

  it("n'écrit aucune contribution pour une tâche née d'une réponse payée en crédits (PA, 2026-12-29)", async () => {
    const subtask = { id: "st1", title: "Réponse", quest_id: "q1", contribution_weight: 1, status: "DONE" };
    const paid = fakeClient(
      { quest_subtasks: { rows: [subtask] }, contribution_logs: { rows: [] }, quests: { rows: [{ guild_id: "g1" }] } },
      { subtask_paid_in_credits: { data: true, error: null } },
    );
    expect(await logSubtaskContribution(paid.client, "st1", "u1")).toEqual({ status: "paid_response" });
    expect(paid.writes).toHaveLength(0);

    const unpaid = fakeClient(
      { quest_subtasks: { rows: [subtask] }, contribution_logs: { rows: [] }, quests: { rows: [{ guild_id: "g1" }] } },
      { subtask_paid_in_credits: { data: false, error: null } },
    );
    expect(await logSubtaskContribution(unpaid.client, "st1", "u1")).toEqual({ status: "written", id: "log1" });
  });
});
