import { describe, expect, it } from "vitest";
import { shouldRetryQuery } from "../queryRetry";

describe("relances des requêtes", () => {
  it("ne relance jamais une requête annulée pour délai dépassé", () => {
    expect(shouldRetryQuery(0, { code: "57014", message: "canceling statement due to statement timeout" })).toBe(false);
  });
  it("relance une seule fois les autres échecs", () => {
    expect(shouldRetryQuery(0, new Error("Failed to fetch"))).toBe(true);
    expect(shouldRetryQuery(1, new Error("Failed to fetch"))).toBe(false);
    expect(shouldRetryQuery(0, null)).toBe(true);
  });
});
