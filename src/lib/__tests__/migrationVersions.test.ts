import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Deux migrations au même numéro : une seule est appliquée (20270118090000, le 2026-12-14 : les facettes
 * « usage » et « approach » n'ont jamais atteint la base). Les doublons plus anciens, déjà appliqués, sont
 * tolérés ; tout nouveau doublon fait échouer la suite.
 */
const KNOWN_DUPLICATES = new Set(["20261128240000", "20261214090000", "20261219090000"]);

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

  // Lovable refuse CREATE EXTENSION pg_cron (2BP01 « dependent privileges exist ») : l'extension est déjà
  // installée en production. Refusé en 20270115180000 puis en 20270119230000 (2026-12-15).
  it("ne recrée pas l'extension pg_cron dans les nouvelles migrations", () => {
    const offending = readdirSync("supabase/migrations")
      .filter((file) => (file.match(/^(\d+)_/)?.[1] ?? "") >= "20270119230000")
      .filter((file) => /^\s*CREATE\s+EXTENSION[^;]*pg_cron/im.test(readFileSync(`supabase/migrations/${file}`, "utf8")));
    expect(offending).toEqual([]);
  });
});
