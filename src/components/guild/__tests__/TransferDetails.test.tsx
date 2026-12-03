import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TransferDetails } from "@/components/guild/MembershipTransfer";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }),
}));

const info = { beneficiary: "Trois Tiers ASBL", iban: "BE71096123456769", bic: "GKCCBEBB", instructions: null as string | null };

describe("TransferDetails", () => {
  it("donne qui paie, à qui, combien et la communication, avec le code QR", async () => {
    render(<TransferDetails info={info} payer="Briktrie" amountCents={10000} currency="eur" reference="ADH-ABCD1234" />);
    expect(screen.getByText("Briktrie")).toBeTruthy();
    expect(screen.getByText("Trois Tiers ASBL")).toBeTruthy();
    expect(screen.getByText("BE71 0961 2345 6769")).toBeTruthy();
    expect(screen.getByText("ADH-ABCD1234")).toBeTruthy();
    expect(screen.getByText(/100,00/)).toBeTruthy();
    expect(await screen.findByAltText("membershipTransfer.qrAlt")).toBeTruthy();
    expect(screen.queryByText("membershipTransfer.noDetails")).toBeNull();
  });

  it("annonce la facture quand la guilde n'a pas donné ses coordonnées", () => {
    render(<TransferDetails info={null} amountCents={10000} currency="eur" reference="ADH-X" />);
    expect(screen.getByText("membershipTransfer.noDetails")).toBeTruthy();
    expect(screen.queryByText("IBAN")).toBeNull();
  });
});
