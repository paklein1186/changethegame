import { describe, expect, it } from "vitest";
import { displayedSizes, pairHalves, addWidget, defaultWidgets, missingWidgets, moveWidget, removeWidget, sanitizeWidgets, toggleWidgetSize } from "@/lib/homeWidgets";

describe("accueil en widgets", () => {
  it("part de l'ordre selon le profil, « À traiter » en tête", () => {
    const list = defaultWidgets(null);
    expect(list[0]).toEqual({ id: "pending", size: "full" });
    expect(list.map((w) => w.id)).toContain("nextTasks");
    expect(list.map((w) => w.id)).not.toContain("agents");
  });

  it("garde d'un arrangement enregistré ce que l'écran connaît, une fois chacun", () => {
    expect(sanitizeWidgets(null)).toBeNull();
    expect(sanitizeWidgets([{ id: "quests", size: "half" }, { id: "inconnu" }, { id: "quests" }, { id: "news", size: "géant" }]))
      .toEqual([{ id: "quests", size: "half" }, { id: "news", size: "full" }]);
    expect(sanitizeWidgets([])).toEqual([]);
  });

  it("déplace, retire, ajoute et change la largeur", () => {
    const list = [{ id: "pending", size: "full" }, { id: "quests", size: "full" }] as const;
    const base = [...list];
    expect(moveWidget(base, 1, -1).map((w) => w.id)).toEqual(["quests", "pending"]);
    expect(moveWidget(base, 0, -1)).toBe(base);
    expect(removeWidget(base, "pending").map((w) => w.id)).toEqual(["quests"]);
    expect(addWidget(base, "agents").at(-1)).toEqual({ id: "agents", size: "half" });
    expect(addWidget(base, "quests")).toBe(base);
    expect(toggleWidgetSize(base, "quests")[1].size).toBe("half");
    expect(missingWidgets(base)).not.toContain("quests");
  });
});

describe("grille de l'accueil", () => {
  const w = (id: string, size: "half" | "full") => ({ id, size }) as any;
  it("met deux demi-largeurs voisines côte à côte, une demi-largeur seule sur toute la ligne", () => {
    expect(displayedSizes([w("a", "half"), w("b", "half"), w("c", "half"), w("d", "full")])).toEqual(["half", "half", "full", "full"]);
    expect(displayedSizes([w("a", "half"), w("b", "full"), w("c", "half")])).toEqual(["full", "full", "full"]);
  });
  it("rapproche les demi-largeurs par deux sans déplacer les pleines largeurs", () => {
    const list = [w("a", "full"), w("b", "half"), w("c", "full"), w("d", "half"), w("e", "half")];
    expect(pairHalves(list).map((x) => x.id)).toEqual(["a", "b", "d", "c", "e"]);
  });
  it("l'arrangement par défaut ne laisse aucune demi-largeur seule, sauf la dernière s'il y en a un nombre impair", () => {
    const sizes = displayedSizes(defaultWidgets(null));
    const halves = defaultWidgets(null).filter((x) => x.size === "half").length;
    expect(sizes.filter((s) => s === "half").length).toBe(halves - (halves % 2));
  });
});
