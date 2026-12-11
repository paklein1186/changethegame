import { describe, expect, it } from "vitest";
import { USE_CASES, recognizedUseCase, toUseCaseScores } from "../useCases";

describe("useCases", () => {
  it("liste douze cas aux codes uniques", () => {
    expect(USE_CASES).toHaveLength(12);
    expect(new Set(USE_CASES.map((c) => c.code)).size).toBe(12);
  });

  it("écarte les codes inconnus et trie par score", () => {
    const scores = toUseCaseScores([
      { use_case: "contributeur", score: 2, signals: [] },
      { use_case: "inconnu", score: 9, signals: [] },
      { use_case: "reseau", score: "5", signals: [{ signal: "reseau_anime", n: 1, points: 3 }] },
    ]);
    expect(scores.map((s) => s.use_case)).toEqual(["reseau", "contributeur"]);
    expect(scores[0].score).toBe(5);
  });

  it("ne reconnaît un cas qu'à partir de 3", () => {
    expect(recognizedUseCase(toUseCaseScores([{ use_case: "lieu", score: 2, signals: [] }]))).toBeNull();
    expect(recognizedUseCase(toUseCaseScores([{ use_case: "lieu", score: 3, signals: [] }]))?.use_case).toBe("lieu");
    expect(recognizedUseCase([])).toBeNull();
  });

  it("met un cas confirmé devant, même à score bas", () => {
    const scores = toUseCaseScores([
      { use_case: "reseau", score: 6, signals: [] },
      { use_case: "formateur", score: 0, confirmed: true, signals: [] },
    ]);
    expect(scores[0].use_case).toBe("formateur");
    expect(recognizedUseCase(scores)?.use_case).toBe("formateur");
  });
});
