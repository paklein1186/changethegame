import { describe, expect, it } from "vitest";
import { isOverdue, postExcerpt, questLevelKey } from "@/lib/homeActivity";

describe("homeActivity", () => {
  it("lit un niveau inconnu ou ancien comme l'équipe", () => {
    expect(questLevelKey("lead")).toBe("lead");
    expect(questLevelKey("contributeur")).toBe("contributeur");
    expect(questLevelKey("equipe")).toBe("equipe");
    expect(questLevelKey(null)).toBe("equipe");
    expect(questLevelKey("OWNER")).toBe("equipe");
  });

  it("réduit un post à une ligne et remplace les mentions par le nom", () => {
    expect(postExcerpt("Merci @[Alex](abc-123)\n pour   l'aide")).toBe("Merci Alex pour l'aide");
    const long = postExcerpt("a ".repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith("…")).toBe(true);
    expect(postExcerpt(null)).toBe("");
  });

  it("signale une échéance dépassée, pas celle du jour", () => {
    const today = new Date("2026-12-11T15:00:00");
    expect(isOverdue("2026-12-10", today)).toBe(true);
    expect(isOverdue("2026-12-11", today)).toBe(false);
    expect(isOverdue("2026-12-20", today)).toBe(false);
    expect(isOverdue(null, today)).toBe(false);
  });
});
