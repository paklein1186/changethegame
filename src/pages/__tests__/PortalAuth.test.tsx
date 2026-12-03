import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PortalAuth from "@/pages/PortalAuth";

const signIn = vi.fn(async () => ({ error: "Invalid login credentials" }));
const signInWithOtp = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: null as unknown, loading: false, signIn }) }));
vi.mock("@/integrations/lovable/index", () => ({ lovable: { auth: { signInWithOAuth: async () => ({ error: null as unknown }) } } }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = { select: () => chain, eq: () => chain, ilike: () => chain, limit: async () => ({ data: [] as unknown[] }), maybeSingle: async () => ({ data: null as unknown }) };
  return { supabase: { from: () => chain, auth: { signInWithOtp: (...a: unknown[]) => signInWithOtp(...a) } } };
});
vi.mock("@/components/PageLanguageSwitcher", () => ({ PageLanguageSwitcher: (): null => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));
vi.mock("@/lib/portal", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal")>()),
  readPortal: () => ({ next: "/.lovable/oauth/consent?authorization_id=x", host: "troistiers.space", since: Date.now() }),
}));

const page = () => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><PortalAuth /></MemoryRouter></QueryClientProvider>,
);

describe("PortalAuth", () => {
  it("propose le lien par défaut, et le mot de passe pour un compte qui en a un", async () => {
    page();
    expect(screen.queryByLabelText("portal.password")).toBeNull();
    fireEvent.click(screen.getByText("portal.usePassword"));
    fireEvent.change(screen.getByLabelText("portal.email"), { target: { value: "test@example.org" } });
    fireEvent.change(screen.getByLabelText("portal.password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByText("portal.signInPassword"));
    await waitFor(() => expect(signIn).toHaveBeenCalledWith("test@example.org", "secret"));
    expect(await screen.findByText("portal.wrongPassword")).toBeTruthy();
    expect(signInWithOtp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("portal.useLink"));
    expect(screen.queryByLabelText("portal.password")).toBeNull();
  });
});
