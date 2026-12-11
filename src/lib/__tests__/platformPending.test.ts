import { describe, expect, it } from "vitest";
import { groupPending, needsDecision, type PlatformPendingItem } from "@/lib/platformPending";

const row = (kind: string, created_at: string, total = 1): PlatformPendingItem => ({
  kind, item_id: `${kind}-${created_at}`, entity_id: null, title: kind, detail: null, severity: null, created_at, link: "/", total,
});

describe("platformPending", () => {
  it("range les sortes dans l'ordre de décision et ignore les inconnues", () => {
    const groups = groupPending([row("new_user", "2026-12-10"), row("idea", "2026-12-09", 7), row("claim", "2026-12-01"), row("mystery", "2026-12-11")]);
    expect(groups.map((g) => g.kind)).toEqual(["claim", "idea", "new_user"]);
    expect(groups.find((g) => g.kind === "idea")?.total).toBe(7);
  });
  it("met le plus récent en tête et garde un total au moins égal aux lignes", () => {
    const [g] = groupPending([row("report", "2026-12-01", 0), row("report", "2026-12-05", 0)]);
    expect(g.items[0].created_at).toBe("2026-12-05");
    expect(g.total).toBe(2);
  });
  it("les inscriptions n'attendent pas de décision", () => {
    expect(needsDecision("new_user")).toBe(false);
    expect(needsDecision("claim")).toBe(true);
  });
});
