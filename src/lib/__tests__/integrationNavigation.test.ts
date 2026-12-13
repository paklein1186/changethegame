import { describe, expect, it } from "vitest";
import { neighbours, nextToReview, orderDrafts, type DraftNavRow } from "../integration/navigation";

const d = (id: string, day: number, held = false): DraftNavRow => ({
  id, name: id, updated_at: `2026-12-${String(day).padStart(2, "0")}T08:00:00Z`, held_at: held ? "2026-12-13T08:00:00Z" : null,
});

describe("navigation entre dossiers", () => {
  const rows = [d("a", 10), d("b", 12), d("h", 13, true), d("c", 11)];

  it("met les dossiers à traiter d'abord, les plus récents en tête, puis ceux en attente", () => {
    expect(orderDrafts(rows).map((r) => r.id)).toEqual(["b", "c", "a", "h"]);
  });

  it("donne le précédent et le suivant en boucle", () => {
    expect(neighbours(rows, "b")).toEqual({ prev: "h", next: "c", index: 0 });
    expect(neighbours(rows, "h")).toEqual({ prev: "a", next: "b", index: 3 });
    expect(neighbours([d("a", 10)], "a")).toEqual({ prev: null, next: null, index: 0 });
  });

  it("après une décision, ouvre le dossier à traiter suivant, jamais un dossier en attente", () => {
    expect(nextToReview(rows, "b")).toBe("c");
    expect(nextToReview(rows, "a")).toBe("b");
    expect(nextToReview(rows, "h")).toBe("b");
    expect(nextToReview([d("a", 10), d("h", 13, true)], "a")).toBeNull();
  });
});
