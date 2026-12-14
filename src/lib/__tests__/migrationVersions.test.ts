import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Deux migrations au même numéro : une seule est appliquée (20270118090000, le 2026-12-14 : les facettes
 * « usage » et « approach » n'ont jamais atteint la base). Les doublons plus anciens, déjà appliqués, sont
 * tolérés ; tout nouveau doublon fait échouer la suite.
 */
// 20270118190000 : facettes des méthodologies et XP de la transformation en guilde, toutes deux appliquées le 2026-12-14.
const KNOWN_DUPLICATES = new Set(["20261128240000", "20261214090000", "20261219090000", "20270118190000"]);

describe("supabase/migrations", () => {
  it("n'a pas deux migrations au même numéro", () => {
    const seen = new Map<string, string[]>();
    for (const file of readdirSync("supabase/migrations")) {
      const version = file.match(/^(\d+)_/)?.[1];
      if (!version) continue;
      seen.set(version, [...(seen.get(version) ?? []), file]);
    }
    const duplicates = [...seen.entries()]
      .filter(([version, files]) => files.length > 1 && !KNOWN_DUPLICATES.has(version))
      .map(([, files]) => files.join(" + "));
    expect(duplicates).toEqual([]);
  });
});
