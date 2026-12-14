import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

let user: { id: string } | null = null;
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/hooks/usePersona", () => ({ usePersona: () => ({ persona: "UNSET" }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert: async () => ({ error: null as unknown }) }) } }));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }),
}));

import AboutRoadmap from "../AboutRoadmap";
import { ROADMAP_RECENT } from "@/lib/roadmap";

function show() {
  return render(<MemoryRouter><AboutRoadmap embedded /></MemoryRouter>);
}

describe("À propos › Feuille de route", () => {
  it("montre trois parties : Récemment, En cours, Ensuite", () => {
    show();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["roadmap.sections.recent", "roadmap.sections.inProgress", "roadmap.sections.next"]);
  });

  it("date chaque élément récent, et lui seul", () => {
    const { container } = show();
    const times = Array.from(container.querySelectorAll("time"));
    expect(times).toHaveLength(ROADMAP_RECENT.length);
    expect(times.map((el) => el.getAttribute("dateTime"))).toEqual(ROADMAP_RECENT.map((item) => item.date));
    expect(times[0].textContent).toBe("décembre 2026");
    const next = screen.getByRole("heading", { name: "roadmap.sections.next" }).closest("section")!;
    expect(next.querySelector("time")).toBeNull();
  });

  it("visiteur sans compte : pas de boîte à idées, un lien vers le contact", () => {
    user = null;
    show();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("roadmap.ideas.contact").closest("a")?.getAttribute("href")).toBe("/contact");
    expect(screen.getByText("whatComesNextPage.signIn").closest("a")?.getAttribute("href")).toBe("/login");
  });

  it("avec un compte : la boîte à idées", () => {
    user = { id: "u1" };
    show();
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "whatComesNextPage.sendButton" })).toBeTruthy();
    expect(screen.queryByText("roadmap.ideas.contact")).toBeNull();
  });
});
