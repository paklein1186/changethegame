import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HiddenOpportunitiesHint } from "@/components/opportunities/GuildCapabilitiesToConfirm";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => `${k}:${JSON.stringify(o ?? {})}` }) }));

describe("HiddenOpportunitiesHint", () => {
  it("additionne les opportunités cachées et mène aux capacités à confirmer", () => {
    const target = document.createElement("div");
    target.id = "guild-capabilities";
    target.scrollIntoView = vi.fn();
    document.body.appendChild(target);
    render(<HiddenOpportunitiesHint counts={{ c1: 3, c2: 9 }} />);
    expect(screen.getByText('guildCapabilitiesToConfirm.hint:{"count":12,"capabilities":2}')).toBeTruthy();
    fireEvent.click(screen.getByText('guildCapabilitiesToConfirm.action:{"count":2}'));
    expect(target.scrollIntoView).toHaveBeenCalled();
  });

  it("ne dit rien quand tout est confirmé, ou pour qui n'est pas admin", () => {
    const { container, rerender } = render(<HiddenOpportunitiesHint counts={{}} />);
    expect(container.textContent).toBe("");
    rerender(<HiddenOpportunitiesHint counts={undefined} />);
    expect(container.textContent).toBe("");
  });
});
