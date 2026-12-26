import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Trash2, X, Sparkles } from "lucide-react";
import i18n from "@/i18n/config";
import { Button } from "@/components/ui/button";
import { iconLabelKey, ICON_LABEL_KEYS } from "@/lib/iconButtonLabel";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("libellés des boutons-icônes", () => {
  it("nomme l'action d'après l'icône", () => {
    expect(iconLabelKey(<Trash2 />)).toBe("iconLabels.delete");
    expect(iconLabelKey(<X />)).toBe("iconLabels.close");
    expect(iconLabelKey(<Sparkles />)).toBeNull();
  });

  it("chaque action a un libellé dans les deux langues", () => {
    for (const k of new Set(Object.values(ICON_LABEL_KEYS))) {
      expect((fr.iconLabels as Record<string, string>)[k], k).toBeTruthy();
      expect((en.iconLabels as Record<string, string>)[k], k).toBeTruthy();
    }
  });

  it("donne un libellé au bouton, sans écraser celui qu'il a déjà", async () => {
    await i18n.changeLanguage("fr");
    render(<><Button size="icon"><Trash2 /></Button><Button size="icon" aria-label="Retirer le membre"><Trash2 /></Button><Button size="icon" title="Fermer la fenêtre"><X /></Button></>);
    expect(screen.getByRole("button", { name: "Supprimer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retirer le membre" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fermer la fenêtre" })).toBeTruthy();
  });
});
