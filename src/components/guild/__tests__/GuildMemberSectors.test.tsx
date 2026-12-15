import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Huit secteurs, du plus au moins représenté, comme les rend guild_member_sectors.
const sectors = Array.from({ length: 8 }, (_, i) => ({ topic_id: `t${i}`, people: 8 - i }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async () => ({ data: sectors, error: null as unknown }) },
}));
vi.mock("@/hooks/useSupabaseData", () => ({
  useTopics: () => ({ data: sectors.map((s) => ({ id: s.topic_id, name: `Secteur ${s.topic_id}` })) }),
}));
vi.mock("@/lib/entityLabels", () => ({ translateTopicName: (name: string) => name }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }),
}));

import { GuildMemberSectors, GUILD_SECTORS_SHOWN } from "@/components/guild/GuildMemberSectors";

describe("GuildMemberSectors", () => {
  it("ne montre que les six secteurs les plus représentés", async () => {
    render(<QueryClientProvider client={new QueryClient()}><GuildMemberSectors guildId="g1" /></QueryClientProvider>);
    expect(await screen.findByText("Secteur t0")).toBeTruthy();
    expect(GUILD_SECTORS_SHOWN).toBe(6);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByText("Secteur t5")).toBeTruthy();
    expect(screen.queryByText("Secteur t6")).toBeNull();
  });
});
