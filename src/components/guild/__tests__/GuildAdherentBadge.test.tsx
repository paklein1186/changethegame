import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GuildAdherentBadge } from "@/components/guild/GuildAdherentBadge";

const rpc = vi.fn(async () => ({ data: ["u1"], error: null as unknown }));
const from = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...(a as [])), from: (...a: unknown[]) => from(...a) } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const guild = { id: "g1", euro_membership_enabled: true, created_by_user_id: "creator" };
const badges = (userIds: string[]) => render(
  <QueryClientProvider client={new QueryClient()}>{userIds.map((u) => <GuildAdherentBadge key={u} guild={guild} userId={u} />)}</QueryClientProvider>,
);

describe("GuildAdherentBadge", () => {
  it("lit les adhérents par leur seul identifiant, jamais les lignes d'adhésion", async () => {
    badges(["u1", "u2", "creator"]);
    expect(await screen.findAllByText("uiGuildAdherentBadge.adherent")).toHaveLength(2);
    expect(screen.getAllByText("uiGuildAdherentBadge.observateur")).toHaveLength(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("guild_adherent_ids", { p_guild_id: "g1" });
    expect(from).not.toHaveBeenCalled();
  });
});
