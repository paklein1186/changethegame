import { afterEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { SITE_NAME, documentTitle, useDocumentTitle } from "@/hooks/useDocumentTitle";

describe("documentTitle", () => {
  it("met le titre de la page devant le nom du site", () => {
    expect(documentTitle("À propos")).toBe("À propos · changethegame");
    expect(documentTitle("  Cookies · Légal ")).toBe("Cookies · Légal · changethegame");
  });

  it("ne répète pas le nom du site et ne laisse pas de séparateur vide", () => {
    expect(documentTitle(SITE_NAME)).toBe("changethegame");
    expect(documentTitle("")).toBe("changethegame");
    expect(documentTitle(null)).toBe("changethegame");
    expect(documentTitle(undefined)).toBe("changethegame");
  });
});

describe("useDocumentTitle", () => {
  const initial = "changethegame — L’écosystème coopératif des territoires vivants";
  afterEach(() => {
    document.title = initial;
  });

  it("pose le titre, le suit quand il change et rend l'ancien en quittant la page", () => {
    document.title = initial;
    const { rerender, unmount } = renderHook(({ title }: { title: string | null }) => useDocumentTitle(title), {
      initialProps: { title: "Conditions · Légal" as string | null },
    });
    expect(document.title).toBe("Conditions · Légal · changethegame");
    rerender({ title: "Cookies · Légal" });
    expect(document.title).toBe("Cookies · Légal · changethegame");
    unmount();
    expect(document.title).toBe(initial);
  });

  it("ne touche à rien tant que le nom n'est pas chargé", () => {
    document.title = initial;
    const { rerender } = renderHook(({ title }: { title: string | null }) => useDocumentTitle(title), {
      initialProps: { title: null as string | null },
    });
    expect(document.title).toBe(initial);
    rerender({ title: "Trois-Tiers" });
    expect(document.title).toBe("Trois-Tiers · changethegame");
  });
});
