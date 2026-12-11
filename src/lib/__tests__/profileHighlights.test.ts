import { describe, expect, it } from "vitest";
import { selectProfileHighlights } from "../profileHighlights";

const quests = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "c" }, { id: "d" }, { id: "e" }];
const highlighted = ["a", "c", "d", "e"];

describe("profile highlighted quests", () => {
  it("selects exactly three distinct quests among the highlighted ones", () => {
    const selection = selectProfileHighlights(quests, highlighted, 123);

    expect(selection).toHaveLength(3);
    expect(new Set(selection.map((quest) => quest.id)).size).toBe(3);
    expect(selection.every((quest) => highlighted.includes(quest.id))).toBe(true);
    expect(selection.map((quest) => quest.id)).not.toContain("b");
  });

  it("keeps the same random selection for one display and renews it with another seed", () => {
    expect(selectProfileHighlights(quests, highlighted, 123))
      .toEqual(selectProfileHighlights(quests, highlighted, 123));
    expect(selectProfileHighlights(quests, highlighted, 123))
      .not.toEqual(selectProfileHighlights(quests, highlighted, 987));
  });

  it("returns every eligible quest when fewer than three are highlighted", () => {
    expect(selectProfileHighlights(quests, ["b", "d"], 123))
      .toHaveLength(2);
  });
});
