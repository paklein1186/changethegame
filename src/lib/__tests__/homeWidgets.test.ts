import { describe, expect, it } from "vitest";
import { addWidget, defaultWidgets, missingWidgets, moveWidget, removeWidget, sanitizeWidgets, toggleWidgetSize } from "@/lib/homeWidgets";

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

