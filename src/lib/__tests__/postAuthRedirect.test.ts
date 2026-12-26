import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearPostAuthRedirect, isSiteRedirect, parsePostAuthRedirect, readPostAuthRedirect, savePostAuthRedirect, takePostAuthRedirect,
} from "@/lib/postAuthRedirect";

describe("postAuthRedirect", () => {
  // Stockage en mémoire : selon la version de Node, celui de l'environnement de test ne garde rien.
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string): void => { data.set(k, v); }, removeItem: (k: string): void => { data.delete(k); }, clear: (): void => data.clear(), key: (): null => null, length: 0 };
  };
  beforeAll(() => {
    Object.defineProperty(window, "localStorage", { configurable: true, value: memory() });
    Object.defineProperty(window, "sessionStorage", { configurable: true, value: memory() });
  });
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it("garde seulement une adresse du site", () => {
    expect(isSiteRedirect("/quests/1?tab=work")).toBe(true);
    expect(isSiteRedirect("//evil.example")).toBe(false);
    expect(isSiteRedirect("https://evil.example")).toBe(false);
    expect(isSiteRedirect("/\\evil.example")).toBe(false);
    savePostAuthRedirect("https://evil.example");
    expect(readPostAuthRedirect()).toBeNull();
  });

  it("survit à un nouvel onglet (localStorage) et s'oublie après une heure", () => {
    const now = Date.now();
    expect(parsePostAuthRedirect(JSON.stringify({ to: "/a", at: now - 30 * 60_000 }), now)).toBe("/a");
    expect(parsePostAuthRedirect(JSON.stringify({ to: "/a", at: now - 61 * 60_000 }), now)).toBeNull();
    expect(parsePostAuthRedirect("pas du json", now)).toBeNull();
    savePostAuthRedirect("/needs/42");
    expect(localStorage.getItem("postAuthRedirect")).toContain("/needs/42");
    expect(readPostAuthRedirect()).toBe("/needs/42");
  });

  it("ne sert qu'une fois et efface l'ancien emplacement", () => {
    sessionStorage.setItem("postAuthRedirect", "/vieux");
    savePostAuthRedirect("/x");
    expect(takePostAuthRedirect()).toBe("/x");
    expect(readPostAuthRedirect()).toBeNull();
    expect(sessionStorage.getItem("postAuthRedirect")).toBeNull();
    clearPostAuthRedirect();
  });
});
