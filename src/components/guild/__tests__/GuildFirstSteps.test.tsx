import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GuildFirstSteps } from "../GuildFirstSteps";

const update = vi.fn();
const eq = vi.fn(async () => ({ error: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ update: (v: unknown) => { update(v); return { eq }; } }) } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const page = (guild: Parameters<typeof GuildFirstSteps>[0]["guild"]) => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><GuildFirstSteps guild={guild} hasTerritory={false} /></MemoryRouter></QueryClientProvider>,
);

describe("GuildFirstSteps", () => {
  it("rien quand la cotisation est décidée", () => {
    const { container } = page({ id: "g1", name: "Ma guilde", dues_reminder_at: null });
    expect(container.textContent).toBe("");
  });

  it("« Pas de cotisation » arrête les relances", async () => {
    page({ id: "g1", name: "Ma guilde", type: "GUILD", dues_reminder_at: "2026-12-11T08:00:00Z" });
    expect(screen.getByText("guildFirstSteps.territory")).toBeTruthy();
    fireEvent.click(screen.getByText("guildFirstSteps.noDues"));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ dues_reminder_at: null }));
    expect(eq).toHaveBeenCalledWith("id", "g1");
  });
});
