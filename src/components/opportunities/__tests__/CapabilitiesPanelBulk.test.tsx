import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const updates: { status?: string; sector_confirmed?: boolean; ids: string[] }[] = [];
let caps: Record<string, unknown>[] = [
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
        select: () => chain(() => (table === "capabilities" ? { data: caps, error: null }
          : table === "topics" ? { data: [{ id: "t-eau", name: "Water & Soils" }, { id: "t-art", name: "Arts & Culture" }], error: null }
          : { data: null, error: null })),
        update: (patch: { status?: string; sector_confirmed?: boolean }) => ({
          in: (_col: string, ids: string[]) => ({
            select: async () => { updates.push({ ...patch, ids }); return { data: ids.map((id) => ({ id })), error: null as unknown }; },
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

  it("range les compétences confirmées par secteur ; un visiteur ne voit que les secteurs validés", async () => {
    caps = [
      { id: "s1", owner_type: "profile", owner_id: "u1", label: "Hydrologie", category: "SKILLS", status: "confirmed", source: "manual", confidence: 1, evidence: [] as unknown[], sector_topic_id: "t-eau", sector_confirmed: true },
      { id: "s2", owner_type: "profile", owner_id: "u1", label: "Scénographie", category: "SKILLS", status: "confirmed", source: "manual", confidence: 1, evidence: [] as unknown[], sector_topic_id: "t-art", sector_confirmed: false },
    ];
    const view = (canManage: boolean) => render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><CapabilitiesPanel ownerType="profile" ownerId="u1" canManage={canManage} /></MemoryRouter>
      </QueryClientProvider>,
    );
    const own = view(true);
    expect(await screen.findByRole("region", { name: /Arts & Culture/ })).toBeTruthy();
    expect(screen.getByRole("region", { name: /Water & Soils/ })).toBeTruthy();
    expect(screen.getByText("capabilities.sectors.proposed")).toBeTruthy();
    own.unmount();
    view(false);
    expect(await screen.findByRole("region", { name: /Water & Soils/ })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Arts & Culture/ })).toBeNull();
    expect(screen.getByRole("region", { name: "capabilities.sectors.none" })).toBeTruthy();
  });

  it("une ligne par compétence avec un seul menu d'actions, et tous les secteurs proposés se valident d'un coup", async () => {
    caps = [
      { id: "p1", owner_type: "profile", owner_id: "u1", label: "Hydrologie", category: "SKILLS", status: "confirmed", source: "manual", confidence: 1, evidence: [] as unknown[], sector_topic_id: "t-eau", sector_confirmed: false },
      { id: "p2", owner_type: "profile", owner_id: "u1", label: "Scénographie", category: "SKILLS", status: "confirmed", source: "manual", confidence: 1, evidence: [] as unknown[], sector_topic_id: "t-art", sector_confirmed: false },
    ];
    updates.length = 0;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><CapabilitiesPanel ownerType="profile" ownerId="u1" canManage /></MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole("region", { name: /Water & Soils/ });
    expect(screen.getAllByRole("button", { name: /^capabilities\.actions/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "capabilities.sectors.change" })).toBeNull();
    fireEvent.click(screen.getByText('capabilities.sectors.validateAll:{"count":2}'));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toEqual({ sector_confirmed: true, ids: ["p1", "p2"] });
  });
});
