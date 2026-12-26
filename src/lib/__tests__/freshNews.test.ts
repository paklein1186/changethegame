import { describe, expect, it } from "vitest";
import { freshNews } from "@/lib/networkNews";

describe("nouvelles fraîches de la home", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const at = (days: number) => ({ created_at: new Date(now - days * 86_400_000).toISOString() });

  it("ne garde que les nouvelles de moins de 60 jours", () => {
    const items = [at(1), at(59), at(61), at(300)];
    expect(freshNews(items, 60, now)).toEqual([at(1), at(59)]);
  });

  it("rend une liste vide plutôt que des nouvelles de dix mois", () => {
    expect(freshNews([at(300)], 60, now)).toEqual([]);
  });
});
