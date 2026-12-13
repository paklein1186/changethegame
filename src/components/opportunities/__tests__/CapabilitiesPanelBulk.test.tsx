import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const updates: { status: string; ids: string[] }[] = [];
const caps = [
  { id: "a", owner_type: "profile", owner_id: "u1", label: "Animation", category: "SKILLS", status: "inferred", source: "inferred", confidence: 0.9, evidence: [] as unknown[] },
  { id: "b", owner_type: "profile", owner_id: "u1", label: "Comptabilité", category: "SKILLS", status: "inferred", source: "inferred", confidence: 0.8, evidence: [] as unknown[] },
  { id: "c", owner_type: "profile", owner_id: "u1", label: "Cartographie", category: "SKILLS", status: "inferred", source: "inferred", confidence: 0.7, evidence: [] as unknown[] },
];

vi.mock("@/integrations/supabase/client", () => {
  const chain = (result: () => unknown) => {
    const c: any = {};
    for (const m of ["select", "eq", "order", "maybeSingle"]) c[m] = () => c;
    c.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
    return c;
  };
  return {
    supabase: {
      from: (table: string) => ({
        select: () => chain(() => (table === "capabilities" ? { data: caps, error: null } : { data: null, error: null })),
        update: (patch: { status: string }) => ({
          in: (_col: string, ids: string[]) => ({
            select: async () => { updates.push({ status: patch.status, ids }); return { data: ids.map((id) => ({ id })), error: null as unknown }; },
          }),
        }),
      }),
    },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k), i18n: { language: "fr" } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { CapabilitiesPanel } from "@/components/opportunities/CapabilitiesPanel";

describe("compétences à vérifier en lot", () => {
  it("confirme toutes les compétences cochées sauf celles qu'on décoche, en une écriture", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><CapabilitiesPanel ownerType="profile" ownerId="u1" canManage /></MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('capabilities.bulk.selected:{"count":3,"total":3}');
    fireEvent.click(screen.getByRole("checkbox", { name: "Comptabilité" }));
    expect(screen.getByText('capabilities.bulk.selected:{"count":2,"total":3}')).toBeTruthy();
    fireEvent.click(screen.getByText('capabilities.bulk.confirm:{"count":2}'));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toEqual({ status: "confirmed", ids: ["a", "c"] });
  });
});
