import { describe, expect, it } from "vitest";
import { applyIntegration } from "../integration/apply";

/** Un faux client Supabase : chaque requête attendue est notée, la réponse vient de `answer`. */
function fakeClient(storedPayload: Record<string, unknown>) {
  const calls: { table: string; op: string; value?: unknown }[] = [];
  const builder = (table: string) => {
    let op = "select";
    let value: unknown;
    const b: any = {
      select: () => b, eq: () => b, in: () => b, limit: () => b, single: () => b, maybeSingle: () => b,
      insert: (v: unknown) => { op = "insert"; value = v; return b; },
      update: (v: unknown) => { op = "update"; value = v; return b; },
      then: (resolve: (r: unknown) => void) => {
        calls.push({ table, op, value });
        if (table === "integration_drafts" && op === "select") return resolve({ data: { payload: storedPayload }, error: null });
        if (op === "insert" && table === "companies") return resolve({ data: { id: "c-new" }, error: null });
        return resolve({ data: op === "select" ? [] : null, error: null });
      },
    };
    return b;
  };
  return {
    calls,
    client: {
      from: (table: string) => builder(table),
      rpc: (fn: string, args: unknown) => { calls.push({ table: `rpc:${fn}`, op: "rpc", value: args }); return Promise.resolve({ data: fn.startsWith("finish") ? "r1" : "accepted", error: null }); },
    } as any,
  };
}

const dossier: any = { organisation: { nom: "makesense", thematiques: [] }, quetes: [], acteurs: [], manquant: [] };

describe("applyIntegration resumed after a failure", () => {
  it("starts from the progress saved in the database, not the page's stale copy", async () => {
    const { client, calls } = fakeClient({ organisation: dossier.organisation, _progress: { guild_id: "g1", company_id: "c1", holder_link: "accepted" } });
    const result = await applyIntegration({
      client, userId: "u1", draftId: "d1", rawPayload: { organisation: dossier.organisation }, dossier,
      progress: {} as any, // ce que la page avait gardé avant l'échec
      decision: { kind: "link", guild: { id: "g1" } } as any, company: undefined as any,
      territoryId: "t1",
      selection: { presentation: true, territory: true, quests: [], holder: "les_deux" },
    });
    expect(calls.some((c) => c.table === "companies" && c.op === "insert")).toBe(false);
    expect(calls.some((c) => c.table === "rpc:request_guild_link")).toBe(false);
    expect(calls.some((c) => c.table === "company_territories" && c.op === "insert")).toBe(true);
    expect(result.companyId).toBe("c1");
    const saved = calls.filter((c) => c.table === "integration_drafts" && c.op === "update").pop()?.value as any;
    expect(saved.payload._progress).toMatchObject({ company_id: "c1", holder_link: "accepted", territory_linked: true });
  });
});
