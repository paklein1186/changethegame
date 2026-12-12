import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { INTEGRATION_EXAMPLE } from "@/lib/integration/format";

// Base simulée : chaque requête est notée (table, opération, valeurs) et reçoit une réponse selon la table.
const calls: { table: string; op: string; values?: any }[] = [];
const draft = { id: "d1", assistant: "Claude", payload: INTEGRATION_EXAMPLE, created_at: "2026-12-10T08:00:00Z", updated_at: "2026-12-10T08:00:00Z", expires_at: "2027-01-09T08:00:00Z" };
let matches: any[] = [];
let projectFound: any[] = [];
function builder(table: string) {
  let op = "select"; let values: any;
  const answer = (): { data: any; error: any } => {
    calls.push({ table, op, values });
    if (table === "integration_drafts" && op === "select") return { data: draft, error: null };
    if (table === "territories") return { data: [{ id: "t1", name: "Province de Namur", name_i18n: {}, level: "PROVINCE", official_code: "BE-WNA" }], error: null };
    if (op === "insert") return { data: { id: `${table}-1` }, error: null };
    return { data: [], error: null };
  };
  const b: any = {
    select: () => b, eq: () => b, ilike: () => b, limit: () => b, in: () => b, order: () => b,
    insert: (v: any) => { op = "insert"; values = v; return b; },
    update: (v: any) => { op = "update"; values = v; return b; },
    delete: () => { op = "delete"; return b; },
    maybeSingle: () => Promise.resolve(answer()), single: () => Promise.resolve(answer()),
    then: (ok: any, ko: any) => Promise.resolve(answer()).then(ok, ko),
  };
  return b;
}
const rpc = vi.fn(async (name: string, args: any) => {
  calls.push({ table: `rpc:${name}`, op: "rpc", values: args });
  if (name === "find_integration_matches") return { data: matches, error: null };
  if (name === "find_integration_project_matches") return { data: projectFound, error: null };
  if (name === "request_quest_link") return { data: "pending", error: null };
  if (name === "finish_integration") return { data: "r1", error: null };
  return { data: null, error: null };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (t: string) => builder(t), rpc: (n: string, a: any) => rpc(n, a) },
}));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ id: "u1" }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { user: { id: "u1", email: "u1@exemple.test" } } }) }));
vi.mock("@/hooks/useTerritoryLabel", () => ({ TerritoryLabel: ({ territory }: any) => <span>{territory?.name}</span> }));
vi.mock("@/hooks/useFollow", () => ({ autoFollowEntity: vi.fn(async () => {}) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string, o?: any) => (o && typeof o === "object" && "count" in o ? `${k}:${o.count}` : k), i18n: { language: "fr" } }) }));

import IntegrationReview from "../IntegrationReview";

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/integrer/d1"]}>
        <Routes>
          <Route path="/integrer/:draftId" element={<IntegrationReview />} />
          <Route path="/guilds/:id" element={<p>page de la guilde</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("IntegrationReview", () => {
  it("montre le dossier puis crée la guilde, son territoire, la quête et son besoin", async () => {
    calls.length = 0; matches = []; projectFound = [];
    show();
    expect(await screen.findByDisplayValue("Jardins-écoles dans 5 communes")).toBeTruthy();
    expect(screen.getByText("Animateur·rice nature, 2 jours par mois")).toBeTruthy();
    expect(await screen.findByText("Province de Namur")).toBeTruthy();
    expect(screen.getByText("budget par projet")).toBeTruthy();

    fireEvent.click(screen.getByText("integrationReview.validate"));
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    const writes = calls.filter((c) => c.op === "insert" || c.op === "rpc" && !["rpc:find_integration_matches", "rpc:find_integration_project_matches"].includes(c.table)).map((c) => c.table);
    expect(writes).toEqual([
      "guilds", "guild_members", "rpc:emit_ctg_for_contribution", "guild_territories",
      "quests", "quest_territories", "quest_hosts", "quest_affiliations", "quest_needs", "rpc:finish_integration", "assistant_watches",
    ]);
    // La veille préparée suit la guilde créée et sa quête (décision de PA, 2026-12-12).
    expect(calls.find((c) => c.table === "assistant_watches")!.values).toMatchObject({ guild_id: "guilds-1", quest_ids: ["quests-1"], cadence: "hebdomadaire", user_id: "u1" });
    const guild = calls.find((c) => c.table === "guilds" && c.op === "insert")!.values;
    expect(guild).toMatchObject({ name: "Réseau apprenant (exemple)", type: "NETWORK", logo_url: "https://exemple.org/images/logo.png", created_by_user_id: "u1" });
    expect(calls.find((c) => c.table === "quests" && c.op === "insert")!.values).toMatchObject({ status: "IN_PROGRESS", is_draft: false, guild_id: "guilds-1" });
    const finish = calls.find((c) => c.table === "rpc:finish_integration")!.values;
    expect(finish.p_created.needs).toEqual([{ id: "quest_needs-1", source: "note-jardins-ecoles.docx" }]);
    const progress = calls.filter((c) => c.table === "integration_drafts" && c.op === "update").map((c) => Object.keys(c.values.payload._progress.quests).length);
    expect(progress.at(-1)).toBe(1);
  });

  it("ne recrée pas un réseau existant qu'on n'administre pas", async () => {
    calls.length = 0;
    matches = [{ id: "g9", name: "Réseau apprenant (exemple)", website_url: null, town: null, same: true, i_am_admin: false, claimable: false }];
    show();
    expect(await screen.findByText("integrationReview.org.askAdmins", { exact: false })).toBeTruthy();
    expect((screen.getByText("integrationReview.validate").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("rattache un projet qui existe déjà comme quête au lieu de le recréer, sans toucher à ses besoins", async () => {
    calls.length = 0; matches = [];
    projectFound = [{ idx: 0, kind: "quest", id: "q9", name: "Jardins-écoles dans 5 communes", status: "OPEN", i_am_admin: false }];
    show();
    expect(await screen.findByText("integrationReview.project.ask", { exact: false })).toBeTruthy();
    expect(screen.getByText("integrationReview.project.needsElsewhere", { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByText("integrationReview.validate"));
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    const writes = calls.filter((c) => c.op === "insert" || c.op === "rpc" && !["rpc:find_integration_matches", "rpc:find_integration_project_matches"].includes(c.table)).map((c) => c.table);
    expect(writes).toEqual(["guilds", "guild_members", "rpc:emit_ctg_for_contribution", "guild_territories", "rpc:request_quest_link", "rpc:finish_integration", "assistant_watches"]);
    expect(calls.find((c) => c.table === "assistant_watches")!.values.quest_ids).toEqual(["q9"]);
    expect(calls.find((c) => c.table === "rpc:request_quest_link")!.values).toEqual({ p_quest_id: "q9", p_entity_type: "GUILD", p_entity_id: "guilds-1", p_link_type: "partner" });
    const finish = calls.find((c) => c.table === "rpc:finish_integration")!.values;
    expect(finish.p_created.linked).toEqual([{ kind: "quest", id: "q9", status: "pending", source: "rapport-2026.pdf, p. 4" }]);
    expect(finish.p_created.quests).toEqual([]);
  });
});
