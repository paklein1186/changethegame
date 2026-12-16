import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Base simulée : need_response_detail rend la fiche préparée par le test ; chaque appel est noté.
let detail: any = null;
let rights = { read: true, write: true };
const calls: { fn: string; args: any }[] = [];
const rpc = vi.fn(async (fn: string, args: any) => {
  calls.push({ fn, args });
  if (fn === "need_response_detail") return { data: detail, error: null };
  if (fn === "open_need_response_conversation") return { data: { channel: "conversation", conversation_id: "conv-1" }, error: null };
  if (fn === "schedule_need_discovery_call") return { data: { call_url: "https://meet.jit.si/ctg-x", scheduled_at: args.p_at }, error: null };
  if (fn === "set_need_response_shares") return { data: { reconfirm: ["r-b"] }, error: null };
  if (fn === "decide_quest_proposal") return { data: { status: args.p_decision === "accept" ? "ACCEPTED" : "REJECTED" }, error: null };
  if (fn === "can_access_quest") return { data: rights.read, error: null };
  if (fn === "quest_accepts_writes") return { data: rights.write, error: null };
  return { data: "ok", error: null };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (fn: string, args: any) => rpc(fn, args),
    from: () => { const b: any = { select: () => b, filter: () => b, eq: () => b, limit: () => b, then: (ok: any) => Promise.resolve({ data: [], error: null }).then(ok) }; return b; },
  },
}));
vi.mock("@/components/CommentThread", () => ({
  CommentThread: ({ targetType, targetId, readOnly }: any) => <div data-testid="thread">{`${targetType}:${targetId}:${readOnly ? "lecture" : "écriture"}`}</div>,
}));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ id: "me" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: any) => (o && typeof o === "object" && "name" in o ? `${k}:${o.name}` : k), i18n: { language: "fr" } }),
}));

import NeedResponse from "../NeedResponse";

const person = (user_id: string, role: "porteuse" | "co", status = "accepted", share_pct: number | null = null) => ({
  id: `r-${user_id}`, user_id, name: `Nom ${user_id}`, avatar_url: null as string | null, role, status, share_pct, responded_at: null as string | null,
});
const base = (over: any = {}) => ({
  role: "porteuse", can_decide: false, can_manage: false, my_responder_id: "r-me",
  proposal: { id: "p1", title: "Je peux animer", description: null, status: "PENDING", requested_currency: null, requested_credits: 0, requested_fiat: 0, created_at: "", updated_at: "", delivered_at: null, recognized_at: null },
  need: { id: "n1", title: "Animer un atelier", description: null, status: "OPEN", requires_discovery_call: false, response_channel: "conversation", response_room_id: null, created_by: "c", met_at: null, met_proposal_id: null },
  quest: { id: "q1", title: "Jardin partagé", status: "ACTIVE", closed: false },
  porteuse: { user_id: "me", name: "Nom me", avatar_url: null },
  responders: [person("me", "porteuse")],
  call: null, conversation_id: null, ...over,
});

const Where = () => <div data-testid="where">{useLocation().pathname + useLocation().search}</div>;
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/apports/p1"]}>
      <Routes><Route path="/apports/:id" element={<NeedResponse />} /><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);
const called = (fn: string) => calls.filter((c) => c.fn === fn);

describe("Fiche d'apport", () => {
  beforeEach(() => { calls.length = 0; detail = null; rights = { read: true, write: true }; });

  it("la personne invitée accepte ou décline par la base, rien ne l'engage avant", async () => {
    detail = base({ role: "invited", my_responder_id: "r-me", porteuse: { user_id: "a", name: "Ana", avatar_url: null },
      responders: [person("a", "porteuse"), { ...person("me", "co", "invited") }] });
    renderPage();
    expect(await screen.findByText("needResponse.invitationText:Ana")).toBeTruthy();
    // Une personne invitée ne voit ni la conversation ni la décision.
    expect(screen.queryByText("needResponse.openConversation")).toBeNull();
    expect(screen.queryByText("needResponse.accept")).toBeNull();
    fireEvent.click(screen.getByText("needResponse.joinAction"));
    await waitFor(() => expect(called("answer_need_coresponder_invitation")[0]?.args).toEqual({ p_responder_id: "r-me", p_accept: true }));
  });

  it("la discussion publique est celle de l'apport dans la quête, et se commente depuis la fiche", async () => {
    detail = base();
    renderPage();
    expect((await screen.findByTestId("thread")).textContent).toBe("QUEST_PROPOSAL:p1:écriture");
    expect(screen.getByText("needResponse.publicHint")).toBeTruthy();
    expect(called("quest_accepts_writes")[0].args).toEqual({ _quest_id: "q1", _user_id: "me" });
  });

  it("quête en lecture seule : la discussion se lit sans champ d'écriture", async () => {
    rights = { read: true, write: false };
    detail = base();
    renderPage();
    expect((await screen.findByTestId("thread")).textContent).toBe("QUEST_PROPOSAL:p1:lecture");
    expect(screen.getByText("needResponse.publicReadOnly")).toBeTruthy();
  });

  it("sans accès au contenu de la quête, la discussion ne s'affiche pas", async () => {
    rights = { read: false, write: false };
    detail = base();
    renderPage();
    await waitFor(() => expect(called("quest_accepts_writes")).toHaveLength(1));
    expect(screen.queryByTestId("thread")).toBeNull();
    expect(screen.queryByText("needResponse.publicTitle")).toBeNull();
  });

  it("la porteuse ouvre la conversation privée de la réponse", async () => {
    detail = base({ responders: [person("me", "porteuse"), person("b", "co")] });
    renderPage();
    fireEvent.click(await screen.findByText("needResponse.openConversation"));
    expect(await screen.findByTestId("where")).toHaveProperty("textContent", "/inbox?c=conv-1");
  });

  it("la porteuse programme l'échange découverte puis l'annonce", async () => {
    detail = base({ responders: [person("me", "porteuse"), person("b", "co")] });
    renderPage();
    fireEvent.change(await screen.findByLabelText("needResponse.callDate"), { target: { value: "2026-12-20T10:00" } });
    fireEvent.click(screen.getByText("needResponse.scheduleCall"));
    await waitFor(() => expect(called("notify_need_call_scheduled")[0]?.args).toEqual({ p_proposal_id: "p1" }));
    expect(called("schedule_need_discovery_call")[0].args.p_proposal_id).toBe("p1");
  });

  it("des parts qui changent renvoient l'invitation à chaque co-répondant engagé", async () => {
    detail = base({ responders: [person("me", "porteuse"), person("b", "co")] });
    renderPage();
    fireEvent.click(await screen.findByText("needResponse.sharesEven"));
    fireEvent.click(screen.getByText("needResponse.sharesSave"));
    await waitFor(() => expect(called("notify_need_response_invitation")[0]?.args).toEqual({ p_responder_id: "r-b" }));
    expect(called("set_need_response_shares")[0].args).toEqual({ p_proposal_id: "p1", p_shares: { me: 50, b: 50 } });
  });

  it("un responsable ne peut pas accepter tant qu'une invitation attend ou que la visio exigée n'a pas eu lieu", async () => {
    detail = base({ role: "manager", can_decide: true, can_manage: true,
      need: { ...base().need, requires_discovery_call: true },
      porteuse: { user_id: "a", name: "Ana", avatar_url: null },
      responders: [person("a", "porteuse"), person("b", "co", "invited")] });
    renderPage();
    expect(await screen.findByText("needResponse.errors.invitationsPending")).toBeTruthy();
    expect(screen.getByText("needResponse.errors.discoveryCallRequired")).toBeTruthy();
    expect((screen.getByText("needResponse.accept").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("un responsable accepte par decide_quest_proposal, puis les co-répondants sont prévenus", async () => {
    detail = base({ role: "manager", can_decide: true, can_manage: true,
      porteuse: { user_id: "a", name: "Ana", avatar_url: null }, responders: [person("a", "porteuse"), person("b", "co")] });
    renderPage();
    fireEvent.click(await screen.findByText("needResponse.accept"));
    await waitFor(() => expect(called("notify_need_response_decided")[0]?.args).toEqual({ p_proposal_id: "p1" }));
    expect(called("decide_quest_proposal")[0].args).toEqual({ p_proposal_id: "p1", p_decision: "accept" });
  });

  it("une réponse acceptée : le responsable reconnaît l'apport et marque le besoin pourvu", async () => {
    detail = base({ role: "manager", can_decide: true, can_manage: true,
      proposal: { ...base().proposal, status: "ACCEPTED", delivered_at: "2026-12-15T10:00:00Z" },
      porteuse: { user_id: "a", name: "Ana", avatar_url: null }, responders: [person("a", "porteuse")] });
    renderPage();
    fireEvent.click(await screen.findByText("needResponse.recognize"));
    await waitFor(() => expect(called("recognize_need_contribution")).toHaveLength(1));
    fireEvent.click(screen.getByText("needResponse.markMet"));
    await waitFor(() => expect(called("notify_quest_need_met")[0]?.args).toEqual({ p_need_id: "n1" }));
    expect(called("mark_quest_need_met")[0].args).toEqual({ p_need_id: "n1", p_proposal_id: "p1" });
  });

  it("hors des parties de la réponse, la fiche ne s'affiche pas", async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: "need_response.not_found" } }) as any);
    renderPage();
    expect(await screen.findByText("needResponse.notFound")).toBeTruthy();
  });
});
