import { beforeEach, describe, expect, it, vi } from "vitest";

const sonner = vi.hoisted(() => Object.assign(vi.fn(() => 1), { error: vi.fn(() => 2), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: sonner }));

import { toast } from "@/hooks/use-toast";

describe("un seul système de messages", () => {
  beforeEach(() => { sonner.mockClear(); sonner.error.mockClear(); });

  it("envoie les messages ordinaires et les erreurs à sonner", () => {
    toast({ title: "Enregistré", description: "Votre profil est à jour." });
    expect(sonner).toHaveBeenCalledWith("Enregistré", expect.objectContaining({ description: "Votre profil est à jour." }));
    toast({ title: "Échec", variant: "destructive" });
    expect(sonner.error).toHaveBeenCalledWith("Échec", expect.anything());
  });

  it("garde le bouton d'action et le message sans titre", () => {
    const onClick = vi.fn();
    toast({ title: "Tâche faite", action: { label: "Annuler", onClick } });
    expect(sonner).toHaveBeenLastCalledWith("Tâche faite", expect.objectContaining({ action: { label: "Annuler", onClick } }));
    toast({ description: "Lien copié" });
    expect(sonner).toHaveBeenLastCalledWith("Lien copié", expect.objectContaining({ description: undefined }));
  });
});
