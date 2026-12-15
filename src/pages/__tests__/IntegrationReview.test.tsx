import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { INTEGRATION_EXAMPLE } from "@/lib/integration/format";

// Base simulée : chaque requête est notée (table, opération, valeurs) et reçoit une réponse selon la table.
const calls: { table: string; op: string; values?: any }[] = [];
const draft = { id: "d1", assistant: "Claude", payload: INTEGRATION_EXAMPLE, created_at: "2026-12-10T08:00:00Z", updated_at: "2026-12-10T08:00:00Z", expires_at: "2027-01-09T08:00:00Z" };
let matches: any[] = [];
let projectFound: any[] = [];
let navList: any[] = [];
let questRow: any = null;
function builder(table: string) {
  let op = "select"; let values: any; let columns = "";
  const answer = (): { data: any; error: any } => {
    calls.push({ table, op, values });
    if (table === "integration_drafts" && op === "select" && columns.includes("name:")) return { data: navList, error: null };
    if (table === "integration_drafts" && op === "select") return { data: draft, error: null };
    if (table === "quests" && op === "select" && questRow) return { data: questRow, error: null };
    if (table === "territories") return { data: [{ id: "t1", name: "Province de Namur", name_i18n: {}, level: "PROVINCE", official_code: "BE-WNA" }], error: null };
    if (op === "insert") return { data: { id: `${table}-1` }, error: null };
    if (op === "update") return { data: [{ id: `${table}-1` }], error: null };
    return { data: [], error: null };
  };
  const b: any = {
    select: (c?: string) => { if (op === "select") columns = c ?? ""; return b; }, eq: () => b, ilike: () => b, limit: () => b, in: () => b, order: () => b,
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
  if (name === "find_integration_actor_matches") return { data: actorFound, error: null };
  if (name === "request_guild_link") return { data: "validated", error: null };
  if (name === "finish_integration_org") return { data: "r2", error: null };
  if (name === "request_quest_link") return { data: "pending", error: null };
  if (name === "finish_integration") return { data: "r1", error: null };
  if (name === "create_actor_company") return { data: args.p_id, error: null };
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

let actorFound: any[] = [];
// Valider attend que les fiches existantes soient connues (titres stabilisés compris) : le bouton s'active alors.
async function clickWhenReady(label: string) {
  const button = (await screen.findByText(label)).closest("button") as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false), { timeout: 3000 });
  fireEvent.click(button);
}

const READS = ["rpc:find_integration_matches", "rpc:find_integration_project_matches", "rpc:find_integration_actor_matches"];

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/integrer/d1"]}>
        <Routes>
          <Route path="/integrer/:draftId" element={<><IntegrationReview /><Where /></>} />
          <Route path="/guilds/:id" element={<p>page de la guilde</p>} />
          <Route path="/companies/:id" element={<p>page de l'organisation</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("IntegrationReview", () => {
  it("montre le dossier puis crée la guilde, son territoire, la quête et son besoin", async () => {
    calls.length = 0; matches = []; projectFound = []; actorFound = [];
    show();
    expect(await screen.findByDisplayValue("Ouvrir un jardin-école dans 5 communes")).toBeTruthy();
    expect(screen.getByText("Animateur·rice nature, 2 jours par mois")).toBeTruthy();
    expect(await screen.findByText("Province de Namur")).toBeTruthy();
    expect(screen.getByText("budget par projet")).toBeTruthy();

    await clickWhenReady("integrationReview.validate");
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    const writes = calls.filter((c) => c.op === "insert" || c.op === "rpc" && !READS.includes(c.table)).map((c) => c.table);
    expect(writes).toEqual([
      "guilds", "guild_members", "rpc:emit_ctg_for_contribution", "guild_territories",
      "quests", "quest_territories", "quest_hosts", "quest_affiliations", "quest_needs",
      "rpc:create_actor_company", "rpc:request_quest_link", "rpc:finish_integration", "assistant_watches",
    ]);
    // L'acteur sans fiche, gardé coché : sa fiche est créée sans gestionnaire, à l'id que l'invitation donne déjà,
    // puis reliée à la quête qu'il soutient, en attente de son accord (PA, 2026-12-13).
    const created = calls.find((c) => c.table === "rpc:create_actor_company")!.values;
    expect(created).toMatchObject({ p_draft: "d1", p_name: "Banque éthique (exemple)", p_guild: "guilds-1" });
    expect(created.p_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(calls.find((c) => c.table === "rpc:request_quest_link")!.values).toEqual({ p_quest_id: "quests-1", p_entity_type: "COMPANY", p_entity_id: created.p_id, p_link_type: "funder" });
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
    projectFound = [{ idx: 0, kind: "quest", id: "q9", name: "Ouvrir un jardin-école dans 5 communes", status: "OPEN", i_am_admin: false }];
    show();
    expect(await screen.findByText("integrationReview.project.ask", { exact: false })).toBeTruthy();
    expect(screen.getByText("integrationReview.project.needsElsewhere", { exact: false })).toBeTruthy();
    await clickWhenReady("integrationReview.validate");
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    const writes = calls.filter((c) => c.op === "insert" || c.op === "rpc" && !READS.includes(c.table)).map((c) => c.table);
    expect(writes).toEqual(["guilds", "guild_members", "rpc:emit_ctg_for_contribution", "guild_territories", "rpc:request_quest_link", "rpc:create_actor_company", "rpc:link_dossier_actor", "rpc:finish_integration", "assistant_watches"]);
    expect(calls.find((c) => c.table === "assistant_watches")!.values.quest_ids).toEqual(["q9"]);
    expect(calls.find((c) => c.table === "rpc:request_quest_link")!.values).toEqual({ p_quest_id: "q9", p_entity_type: "GUILD", p_entity_id: "guilds-1", p_link_type: "partner" });
    const finish = calls.find((c) => c.table === "rpc:finish_integration")!.values;
    expect(finish.p_created.linked).toEqual([{ kind: "quest", id: "q9", status: "pending", source: "rapport-2026.pdf, p. 4" }]);
    expect(finish.p_created.quests).toEqual([]);
  });

  it("ne relie pas la guilde à une quête qui est déjà la sienne, et y ajoute les besoins", async () => {
    calls.length = 0;
    matches = [{ id: "g1", name: "Réseau apprenant (exemple)", website_url: null, town: null, same: true, i_am_admin: true, claimable: false }];
    projectFound = [{ idx: 0, kind: "quest", id: "q9", name: "Ouvrir un jardin-école dans 5 communes", status: "OPEN", i_am_admin: true }];
    questRow = { guild_id: "g1", owner_type: null, owner_id: null };
    show();
    await clickWhenReady("integrationReview.validateLink");
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    expect(calls.filter((c) => c.table === "rpc:request_quest_link" && c.values.p_entity_type === "GUILD")).toEqual([]);
    expect(calls.find((c) => c.table === "quest_needs" && c.op === "insert")!.values).toMatchObject({ quest_id: "q9" });
    const finish = calls.find((c) => c.table === "rpc:finish_integration")!.values;
    expect(finish.p_created.linked).toEqual([{ kind: "quest", id: "q9", status: "own", source: "rapport-2026.pdf, p. 4" }]);
    questRow = null; matches = []; projectFound = [];
  });

  it("relie un financeur qui a déjà une fiche à la quête qu'il soutient, en attente de son accord", async () => {
    calls.length = 0; matches = []; projectFound = [];
    actorFound = [{ idx: 0, entity_type: "COMPANY", id: "c7", name: "Banque éthique (exemple)", i_am_admin: false }];
    show();
    expect(await screen.findByText("integrationReview.actors.pending")).toBeTruthy();
    await clickWhenReady("integrationReview.validate");
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    expect(calls.find((c) => c.table === "rpc:request_quest_link")!.values).toEqual({ p_quest_id: "quests-1", p_entity_type: "COMPANY", p_entity_id: "c7", p_link_type: "funder" });
    const finish = calls.find((c) => c.table === "rpc:finish_integration")!.values;
    expect(finish.p_created.actors).toEqual([{ name: "Banque éthique (exemple)", role: "financeur", linked: { entity_type: "COMPANY", id: "c7" }, created: null }]);
  });

  it("crée une organisation, pas une guilde, quand la personne choisit cette forme", async () => {
    calls.length = 0; matches = []; projectFound = []; actorFound = [];
    show();
    fireEvent.click(await screen.findByText("integrationReview.holder.organisation"));
    await clickWhenReady("integrationReview.validate");
    expect(await screen.findByText("page de l'organisation")).toBeTruthy();
    const writes = calls.filter((c) => c.op === "insert" || c.op === "rpc" && !READS.includes(c.table)).map((c) => c.table);
    expect(writes).not.toContain("guilds");
    expect(writes).toContain("companies");
    expect(writes).toContain("rpc:finish_integration_org");
    expect(calls.find((c) => c.table === "quests" && c.op === "insert")!.values).toMatchObject({ guild_id: null, company_id: "companies-1" });
    expect(calls.find((c) => c.table === "quest_hosts")!.values).toMatchObject({ entity_type: "COMPANY", entity_id: "companies-1" });
    // Une quête sans guilde ne reçoit pas de lien d'acteur : l'acteur reste à inviter.
    expect(writes).not.toContain("rpc:request_quest_link");
  });

  it("refuse de créer une quête cochée sans objectif", async () => {
    calls.length = 0; matches = []; projectFound = []; actorFound = [];
    show();
    const objective = await screen.findByDisplayValue("Un jardin-école ouvert dans chacune des 5 communes partenaires, avec un maraîcher référent");
    fireEvent.change(objective, { target: { value: "" } });
    expect(screen.getByText("integrationReview.cannotValidateObjective")).toBeTruthy();
    expect((screen.getByText("integrationReview.validate").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("passe d'un dossier à l'autre et ouvre le suivant après une décision", async () => {
    calls.length = 0; matches = []; projectFound = []; actorFound = [];
    navList = [
      { id: "d0", name: "Plus récent", updated_at: "2026-12-12T08:00:00Z", held_at: null },
      { id: "d1", name: "Ce dossier", updated_at: "2026-12-10T08:00:00Z", held_at: null },
      { id: "d9", name: "En pause", updated_at: "2026-12-13T08:00:00Z", held_at: "2026-12-13T09:00:00Z" },
      { id: "d2", name: "Plus ancien", updated_at: "2026-12-01T08:00:00Z", held_at: null },
    ];
    show();
    const select = (await screen.findByLabelText("integrationReview.nav.choose")) as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(["d0", "d1", "d2", "d9"]);
    expect(select.value).toBe("d1");
    fireEvent.click(screen.getByLabelText("integrationReview.nav.next"));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/integrer/d2"));
    fireEvent.change(await screen.findByLabelText("integrationReview.nav.choose"), { target: { value: "d1" } });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/integrer/d1"));
    await screen.findByDisplayValue("Ouvrir un jardin-école dans 5 communes");
    fireEvent.click(screen.getByText("integrationReview.delete"));
    await screen.findByText("integrationReview.deleteTitle");
    const buttons = screen.getAllByText("integrationReview.delete");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/integrer/d2"));
    expect(calls.some((c) => c.table === "integration_drafts" && c.op === "delete")).toBe(true);
    navList = [];
  });

  it("ne crée pas la fiche d'un acteur décoché", async () => {
    calls.length = 0; matches = []; projectFound = []; actorFound = [];
    show();
    expect(await screen.findByText("integrationReview.actors.willCreate")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("integrationReview.actors.include"));
    expect(screen.queryByText("integrationReview.actors.willCreate")).toBeNull();
    await clickWhenReady("integrationReview.validate");
    expect(await screen.findByText("page de la guilde")).toBeTruthy();
    expect(calls.some((c) => c.table === "rpc:create_actor_company")).toBe(false);
  });
});
