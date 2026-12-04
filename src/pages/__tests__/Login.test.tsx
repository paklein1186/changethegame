import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "@/pages/Login";

const signInWithOtp = vi.fn(async (): Promise<{ error: { message: string } | null }> => ({ error: { message: "Signups not allowed for otp" } }));
const toast = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ signIn: vi.fn(), user: null as unknown }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/useDocumentTitle", () => ({ useDocumentTitle: (): void => undefined }));
vi.mock("@/integrations/lovable/index", () => ({ lovable: { auth: { signInWithOAuth: async () => ({ error: null as unknown }) } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signInWithOtp: (...a: unknown[]) => signInWithOtp(...(a as [])) } } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));

const page = () => render(<MemoryRouter><Login /></MemoryRouter>);

describe("Login, lien de connexion par e-mail", () => {
  it("demande l'adresse avant d'envoyer", () => {
    page();
    fireEvent.click(screen.getByText("auth.magicLink.button"));
    expect(signInWithOtp).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "auth.magicLink.needEmail" }));
  });

  it("n'ouvre jamais de compte et répond pareil que l'adresse existe ou non", async () => {
    page();
    fireEvent.change(screen.getByLabelText("auth.email"), { target: { value: "membre@example.org" } });
    fireEvent.click(screen.getByText("auth.magicLink.button"));
    await waitFor(() => expect(signInWithOtp).toHaveBeenCalledWith({
      email: "membre@example.org", options: { emailRedirectTo: window.location.origin, shouldCreateUser: false },
    }));
    expect(await screen.findByText("auth.magicLink.sent")).toBeTruthy();
  });
});
