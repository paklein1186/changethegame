import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { WriteToGuild, guildMessageError } from "../WriteToGuild";

const rpc = vi.fn(async (): Promise<{ data: string | null; error: { message: string } | null }> => ({ data: "conv-1", error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...(a as [])) } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe("WriteToGuild", () => {
  it("traduit les erreurs de la base", () => {
    expect(guildMessageError('new row: too_many_messages')).toBe("too_many_messages");
    expect(guildMessageError("boom")).toBe("other");
  });

  it("envoie le message pré-rempli et mène à la conversation", async () => {
    render(<MemoryRouter><WriteToGuild guildId="g1" guildName="Trois-Tiers" prefill="Je voudrais le badge Actif" /></MemoryRouter>);
    fireEvent.click(screen.getByText("guildInbox.write"));
    expect((screen.getByLabelText("guildInbox.message") as HTMLTextAreaElement).value).toBe("Je voudrais le badge Actif");
    fireEvent.click(screen.getByText("guildInbox.send"));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("message_guild", { p_guild_id: "g1", p_body: "Je voudrais le badge Actif" }));
    expect((await screen.findByText("guildInbox.open")).closest("a")?.getAttribute("href")).toBe("/inbox?c=conv-1");
  });
});
