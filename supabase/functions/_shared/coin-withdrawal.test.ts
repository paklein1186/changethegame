import { assertEquals } from "jsr:@std/assert@1";
import {
  authorizeWithdrawalCaller,
  bearerToken,
  stripeFailureIsDefinitive,
  withdrawalAmountCents,
} from "./coin-withdrawal.ts";

const deps = (roles: Record<string, string[]>) => ({
  serviceKey: "service-secret",
  userIdFromToken: (token: string) => Promise.resolve(token.startsWith("jwt-") ? token.slice(4) : null),
  hasRole: (userId: string, role: string) => Promise.resolve((roles[userId] ?? []).includes(role)),
});

Deno.test("le jeton se lit dans l'en-tête Bearer", () => {
  assertEquals(bearerToken("Bearer abc"), "abc");
  assertEquals(bearerToken("bearer abc"), "abc");
  assertEquals(bearerToken("abc"), null);
  assertEquals(bearerToken(null), null);
});

Deno.test("seuls le serveur et les admins de la plateforme déclenchent un versement", async () => {
  const d = deps({ admin1: ["admin"], super1: ["superadmin"], member1: [] });
  assertEquals(await authorizeWithdrawalCaller("service-secret", d), { kind: "server" });
  assertEquals(await authorizeWithdrawalCaller("jwt-admin1", d), { kind: "admin", userId: "admin1" });
  assertEquals(await authorizeWithdrawalCaller("jwt-super1", d), { kind: "admin", userId: "super1" });
  assertEquals(await authorizeWithdrawalCaller("jwt-member1", d), null);
  assertEquals(await authorizeWithdrawalCaller("forged", d), null);
  assertEquals(await authorizeWithdrawalCaller(null, d), null);
});

Deno.test("une clé de service vide n'ouvre rien", async () => {
  const d = { ...deps({}), serviceKey: "" };
  assertEquals(await authorizeWithdrawalCaller("", d), null);
});

Deno.test("le montant Stripe vient des euros relus en base", () => {
  assertEquals(withdrawalAmountCents("20.00"), 2000);
  assertEquals(withdrawalAmountCents(12.345), 1235);
  assertEquals(withdrawalAmountCents(0), null);
  assertEquals(withdrawalAmountCents(-5), null);
  assertEquals(withdrawalAmountCents("abc"), null);
  assertEquals(withdrawalAmountCents(null), null);
});

Deno.test("seul un refus net de Stripe rend les Coins", () => {
  assertEquals(stripeFailureIsDefinitive({ type: "StripeInvalidRequestError", statusCode: 400 }), true);
  assertEquals(stripeFailureIsDefinitive({ type: "StripePermissionError", statusCode: 403 }), true);
  assertEquals(stripeFailureIsDefinitive({ statusCode: 402 }), true);
  assertEquals(stripeFailureIsDefinitive({ type: "StripeConnectionError" }), false);
  assertEquals(stripeFailureIsDefinitive({ type: "StripeAPIError", statusCode: 500 }), false);
  assertEquals(stripeFailureIsDefinitive({ type: "StripeIdempotencyError", statusCode: 400 }), false);
  assertEquals(stripeFailureIsDefinitive({ statusCode: 409 }), false);
  assertEquals(stripeFailureIsDefinitive(new Error("timeout")), false);
  assertEquals(stripeFailureIsDefinitive(null), false);
});
