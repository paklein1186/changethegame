import { assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { parsePlatformCommission, platformCommission } from "./platform-commission.ts";

Deno.test("la commission vient de la base, telle quelle", async () => {
  const calls: unknown[] = [];
  const admin = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return Promise.resolve({ data: { rate: 10, fee_cents: 101, details: { mode: "flat" } }, error: null });
    },
  };
  const out = await platformCommission(admin, "vendeur", 1005, "eur");
  assertEquals(out, { rate: 10, feeCents: 101, details: { mode: "flat" } });
  assertEquals(calls, [{ fn: "platform_commission", args: { p_seller: "vendeur", p_amount_cents: 1005, p_currency: "EUR" } }]);
});

Deno.test("sans réponse de la base, pas de taux deviné", async () => {
  const admin = { rpc: () => Promise.resolve({ data: null, error: { message: "permission denied" } }) };
  await assertRejects(() => platformCommission(admin, "vendeur", 1000, "EUR"), Error, "Platform commission unavailable");
});

Deno.test("une réponse incohérente est refusée", () => {
  assertThrows(() => parsePlatformCommission(null, 1000));
  assertThrows(() => parsePlatformCommission({ rate: 10 }, 1000));
  assertThrows(() => parsePlatformCommission({ rate: 10, fee_cents: 10.5 }, 1000));
  assertThrows(() => parsePlatformCommission({ rate: 10, fee_cents: -1 }, 1000));
  assertThrows(() => parsePlatformCommission({ rate: 10, fee_cents: 2000 }, 1000));
  assertEquals(parsePlatformCommission({ rate: "6.1", fee_cents: "30500" }, 500000).feeCents, 30500);
});
