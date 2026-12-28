import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOME_FIRST_WIDGETS, HOME_QUEUE_LIMIT, HOME_STEP_MAX_MS, homeLayoutKnown, nextWidgetReady } from "@/lib/homeLoading";

describe("chargement étalé de l'accueil", () => {
  it("monte le widget suivant quand la file redescend, ou au plus tard après le délai", () => {
    expect(nextWidgetReady(HOME_QUEUE_LIMIT, 0)).toBe(true);
    expect(nextWidgetReady(HOME_QUEUE_LIMIT + 1, 0)).toBe(false);
    expect(nextWidgetReady(12, HOME_STEP_MAX_MS - 1)).toBe(false);
    expect(nextWidgetReady(12, HOME_STEP_MAX_MS)).toBe(true);
    expect(HOME_FIRST_WIDGETS).toBeGreaterThanOrEqual(1);
  });

  it("attend l'arrangement du compte, puis le profil seulement s'il n'y en a pas", () => {
    expect(homeLayoutKnown(true, null, false)).toBe(false);
    expect(homeLayoutKnown(false, [{ id: "pending", size: "full" }], true)).toBe(true);
    expect(homeLayoutKnown(false, null, true)).toBe(false);
    expect(homeLayoutKnown(false, null, false)).toBe(true);
  });

  it("ne monte un widget qu'à son tour, et les nouvelles de Pi après un délai", () => {
    const home = readFileSync("src/pages/HomeFeed.tsx", "utf8");
    expect(home).toContain("if (i >= mounted) return placeholder;");
    expect(home.match(/renderWidget\(w\.id, i\)/g)?.length).toBe(2);
    expect(readFileSync("src/hooks/usePiNews.ts", "utf8")).toContain("enabled: !!userId && waited");
    // La file est lue au moment de décider : useIsFetching() rendait la valeur du rendu précédent (tout montait d'un coup).
    const hook = readFileSync("src/hooks/useStaggeredCount.ts", "utf8");
    expect(hook).toContain("qc.isFetching()");
    expect(hook).not.toMatch(/useIsFetching\(/);
  });
});
