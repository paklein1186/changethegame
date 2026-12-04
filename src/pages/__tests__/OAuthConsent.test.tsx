import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import OAuthConsent from "@/pages/OAuthConsent";

const state = { level: 2 as unknown, name: "Camille" as string | null, detailsError: null as { message: string } | null };
const approve = vi.fn(async () => ({ data: { redirect_url: "https://new.troistiers.space/auth/callback?code=c" }, error: null as unknown }));
const details = {
  client: { name: "Trois-Tiers", uri: "https://new.troistiers.space" },
  redirect_uri: "https://new.troistiers.space/auth/callback",
};

vi.mock("@/integrations/supabase/client", () => {
  const guilds = { select: () => guilds, ilike: () => guilds, eq: () => guilds, limit: async () => ({ data: [{ id: "g1", name: "Trois-Tiers", website_url: "https://troistiers.space" }] }) };
  const profiles = { select: () => profiles, eq: () => profiles, maybeSingle: async () => ({ data: state.name === null ? null : { name: state.name } }) };
  return {
    supabase: {
      from: (table: string) => (table === "guilds" ? guilds : profiles),
      rpc: async () => ({ data: state.level, error: null as unknown }),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u1" } } } }),
        oauth: {
          getAuthorizationDetails: async () => (state.detailsError ? { data: null as unknown, error: state.detailsError } : { data: details, error: null as unknown }),
          approveAuthorization: (...a: unknown[]) => approve(...(a as [])),
          denyAuthorization: vi.fn(),
        },
      },
    },
  };
});
vi.mock("@/components/PageLanguageSwitcher", () => ({ PageLanguageSwitcher: (): null => null }));
vi.mock("@/components/portal/PortalWelcome", () => ({ PortalWelcome: () => <p>accueil</p> }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));

const realLocation = window.location;
let location: { href: string; pathname: string; search: string };

// Stockage en mémoire : selon la version de Node, le localStorage de l'environnement de test ne garde rien.
const stored = new Map<string, string>();
Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string): void => { stored.set(k, v); }, removeItem: (k: string): void => { stored.delete(k); }, clear: (): void => stored.clear(), key: (): null => null, length: 0 },
});

beforeEach(() => {
  state.level = 2;
  state.name = "Camille";
  state.detailsError = null;
  approve.mockClear();
  localStorage.clear();
  location = { href: "http://localhost/.lovable/oauth/consent?authorization_id=a1", pathname: "/.lovable/oauth/consent", search: "?authorization_id=a1" };
  Object.defineProperty(window, "location", { configurable: true, value: location });
});
afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, value: realLocation });
});

const page = () => render(
  <MemoryRouter initialEntries={["/.lovable/oauth/consent?authorization_id=a1"]}><OAuthConsent /></MemoryRouter>,
);

describe("OAuthConsent depuis un site sœur", () => {
  it("rend la main au site sans rejouer l'accueil quand la personne est déjà membre", async () => {
    page();
    await waitFor(() => expect(approve).toHaveBeenCalledWith("a1", { skipBrowserRedirect: true }));
    await waitFor(() => expect(location.href).toBe("https://new.troistiers.space/auth/callback?code=c"));
    expect(screen.queryByText("accueil")).toBeNull();
  });

  it("garde l'accueil pour qui n'est pas encore membre, ou n'a pas donné de nom", async () => {
    state.level = 1;
    const { unmount } = page();
    expect(await screen.findByText("accueil")).toBeTruthy();
    unmount();
    state.level = 2;
    state.name = "  ";
    page();
    expect(await screen.findByText("accueil")).toBeTruthy();
    expect(approve).not.toHaveBeenCalled();
  });

  it("une demande expirée explique quoi faire et propose de relancer depuis le site", async () => {
    state.detailsError = { message: "authorization not found" };
    localStorage.setItem("ctg.portal", JSON.stringify({ next: "/.lovable/oauth/consent?authorization_id=a0", host: "new.troistiers.space", since: Date.now() }));
    page();
    expect(await screen.findByText("uiOAuthConsent.staleAuthorization")).toBeTruthy();
    expect(screen.queryByText("authorization not found")).toBeNull();
    expect(screen.getByText("uiOAuthConsent.backToSite").closest("a")?.getAttribute("href")).toBe("https://new.troistiers.space");
  });
});
