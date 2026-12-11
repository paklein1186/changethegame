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
