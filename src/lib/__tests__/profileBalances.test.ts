import { describe, expect, it } from "vitest";
import { toBalances, EMPTY_BALANCES } from "../profileBalances";

describe("toBalances", () => {
  it("lit les nombres et les chaînes numériques", () => {
    expect(toBalances({ credits_balance: 5, coins_balance: "12.5", ctg_balance: 3, biopoints_balance: null })).toEqual({
      credits_balance: 5,
      coins_balance: 12.5,
      ctg_balance: 3,
      biopoints_balance: 0,
    });
  });
  it("renvoie des zéros sans profil", () => {
    expect(toBalances(null)).toEqual(EMPTY_BALANCES);
  });
});

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" || name === "integrations" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("lecture des profils", () => {
  it("aucune lecture de profiles ne nomme un solde ou un identifiant Stripe (colonnes fermées, 42501)", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles("src")) {
      const code = readFileSync(file, "utf8");
      const re = /from\(\s*["']profiles["'][^)]*\)\s*\.select\(\s*["'`]([^"'`]*)["'`]/g;
      for (const m of code.matchAll(re)) {
        if (/\b(credits_balance|coins_balance|ctg_balance|biopoints_balance|lifetime_credits_\w+|stripe_account_id|stripe_connect_account_id)\b/.test(m[1])) {
          offenders.push(`${file}: ${m[1]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
