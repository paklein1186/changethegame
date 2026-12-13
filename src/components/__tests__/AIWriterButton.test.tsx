import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const calls: { name: string; body: any }[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (name: string, opts: { body: unknown }) => { calls.push({ name, body: opts.body }); return { data: { text: "Une présentation proposée." }, error: null as unknown }; } } },
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));

import { AIWriterButton } from "@/components/AIWriterButton";

describe("AIWriterButton", () => {
  it("demande la langue de l'écran et ne remplit le champ qu'une fois le texte accepté", async () => {
    const onAccept = vi.fn();
    render(<AIWriterButton type="need_description" context={{ title: "Un graphiste" }} currentText="" onAccept={onAccept} label="Proposer" />);
    fireEvent.click(screen.getByText("Proposer"));
    await screen.findByText("Une présentation proposée.");
    expect(calls[0]).toEqual({ name: "ai-storyteller", body: { type: "need_description", context: { title: "Un graphiste", currentText: "", language: "fr" } } });
    expect(onAccept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("uiAIWriterButton.use"));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith("Une présentation proposée.", {}));
  });
});
