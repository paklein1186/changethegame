import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

type Reply = { data: unknown; error: { message: string } | null };
const rpc = vi.fn(async (..._a: unknown[]): Promise<Reply> => ({ data: { status: "member" }, error: null }));
const insert = vi.fn();
// Lectures : invitation nominative et candidature en attente ; tout autre écriture directe serait une erreur.
const reads: Record<string, unknown> = {};
function chain(table: string) {
  const result: Reply = { data: reads[table] ?? null, error: null };
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "gt", "limit", "order"]) c[m] = () => c;
  c.maybeSingle = async () => result;
  c.then = (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok);
  c.insert = (...a: unknown[]) => { insert(table, ...a); return c; };
  c.upsert = (...a: unknown[]) => { insert(table, ...a); return c; };
  return c;
}
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (t: string) => chain(t) },
}));
const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import { EntityJoinButton } from "../EntityJoinButton";

const TOKEN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

async function show(props: Partial<Parameters<typeof EntityJoinButton>[0]> = {}, url = "/guilds/g1") {
  const i18n = i18next.createInstance();
  await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
  const onJoined = vi.fn();
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[url]}>
        <EntityJoinButton entityType="guild" entityId="g1" joinPolicy="OPEN" applicationQuestions={[]} currentUserId="u1" onJoined={onJoined} {...props} />
      </MemoryRouter>
    </I18nextProvider>,
  );
  return { onJoined };
}

beforeEach(() => {
  rpc.mockReset();
  insert.mockReset();
  toast.mockReset();
  for (const k of Object.keys(reads)) delete reads[k];
  window.localStorage?.clear?.();
});

describe("EntityJoinButton : la base décide, le message suit", () => {
  it("guilde ouverte : join_entity, puis « Vous avez rejoint la guilde »", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "member" }, error: null });
    const { onJoined } = await show();
    fireEvent.click(await screen.findByRole("button", { name: /Rejoindre la guilde/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("join_entity", { p_entity_type: "guild", p_entity_id: "g1", p_answers: null, p_invite_token: null }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Vous avez rejoint la guilde" }));
    expect(onJoined).toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("guilde ouverte qui filtre ses adhésions : la base crée une candidature, l'écran le dit", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "applied" }, error: null });
    const { onJoined } = await show();
    fireEvent.click(await screen.findByRole("button", { name: /Rejoindre la guilde/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Candidature envoyée !" })));
    expect(onJoined).not.toHaveBeenCalled();
    expect(await screen.findByText("Candidature en attente")).toBeTruthy();
  });

  it("sur candidature : les réponses partent à join_entity, pas dans la table", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "applied" }, error: null });
    await show({ joinPolicy: "APPROVAL_REQUIRED", applicationQuestions: ["Pourquoi ?"] });
    fireEvent.click(await screen.findByRole("button", { name: "Candidater" }));
    fireEvent.change(screen.getByPlaceholderText("Votre réponse…"), { target: { value: "Pour aider" } });
    fireEvent.click(screen.getByRole("button", { name: /Envoyer la candidature/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("join_entity", expect.objectContaining({ p_answers: [{ question: "Pourquoi ?", answer: "Pour aider" }] })));
    expect(insert).not.toHaveBeenCalled();
  });

  it("sur invitation, sans invitation : un cadenas, aucun bouton", async () => {
    await show({ joinPolicy: "INVITE_ONLY" });
    expect(await screen.findByText("Sur invitation")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("sur invitation, avec le lien à jeton : « Accepter l'invitation » envoie le jeton", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "member", invited: true }, error: null });
    await show({ joinPolicy: "INVITE_ONLY" }, `/guilds/g1?ref=invite.${TOKEN}`);
    fireEvent.click(await screen.findByRole("button", { name: /Accepter l'invitation/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("join_entity", expect.objectContaining({ p_invite_token: TOKEN })));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Vous avez rejoint la guilde" }));
  });

  it("invitation nominative en cours : on peut l'accepter sans jeton", async () => {
    reads.entity_invitations = [{ id: "i1" }];
    await show({ joinPolicy: "INVITE_ONLY" });
    expect(await screen.findByRole("button", { name: /Accepter l'invitation/ })).toBeTruthy();
  });

  it("lien expiré ou déjà servi : le refus de la base est dit", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "invite_invalid" } });
    await show({ joinPolicy: "INVITE_ONLY" }, `/guilds/g1?ref=invite.${TOKEN}`);
    fireEvent.click(await screen.findByRole("button", { name: /Accepter l'invitation/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      title: "Ce lien d'invitation a expiré ou a déjà servi", variant: "destructive",
    })));
    expect(await screen.findByText("Sur invitation")).toBeTruthy();
  });

  it("guilde à cotisation : rien sans invitation", async () => {
    await show({ onlyWithInvitation: true });
    await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    expect(screen.queryByText("Sur invitation")).toBeNull();
  });
});
