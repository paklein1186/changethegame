import { beforeEach, describe, expect, it, vi } from "vitest";
import { readHouseChoice, writeHouseChoice } from "@/hooks/useHouseFilter";

describe("choix du filtre de thématiques", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });

  it("n'a pas de choix tant que la personne n'a rien touché (le profil décide)", () => {
    expect(readHouseChoice()).toBeNull();
  });

  it("garde « Toutes les thématiques » d'une page à l'autre", () => {
    writeHouseChoice(false);
    expect(readHouseChoice()).toBe(false);
    writeHouseChoice(true);
    expect(readHouseChoice()).toBe(true);
  });
});
