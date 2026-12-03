import { assert, assertEquals } from "jsr:@std/assert@1";
import { applyRenewalChoice, renewalChoice, renewalNotice } from "./renewal-choice.ts";

const fakeStripe = () => {
  const calls: any[] = [];
  return {
    calls,
    subscriptions: {
      update: (id: string, patch: any) => {
        calls.push({ id, ...patch });
        return Promise.resolve({ id, status: "active", ...patch });
      },
    },
  };
};
const sub = (metadata: Record<string, string>, status = "active") => ({
  id: "sub_1", status, cancel_at_period_end: false, metadata: { kind: "guild_membership", order_id: "cmd", ...metadata },
});

Deno.test("seul un oui explicite autorise le renouvellement", () => {
  assertEquals([true, false, undefined, null, "true", 1].map(renewalChoice), ["yes", "no", "no", "no", "no", "no"]);
  assert(renewalNotice("no", "year").includes("unique"));
  assert(renewalNotice("yes", "month").includes("chaque mois"));
});

Deno.test("sans autorisation : renouvellement arrêté, métadonnées gardées", async () => {
  const s = fakeStripe();
  const after = await applyRenewalChoice(s, sub({ auto_renew: "no" }));
  assertEquals([after.cancel_at_period_end, after.metadata.order_id, after.metadata.auto_renew], [true, "cmd", "no"]);
  // Rejoué, ou réactivé ensuite par la personne dans Stripe : on n'y touche plus.
  const again = await applyRenewalChoice(s, { ...after, cancel_at_period_end: false });
  assertEquals([s.calls.length, again.cancel_at_period_end], [1, false]);
});

Deno.test("autorisé, antérieur au choix, résilié ou étranger aux guildes : inchangé", async () => {
  const s = fakeStripe();
  for (const x of [sub({ auto_renew: "yes" }), sub({}), sub({ auto_renew: "no" }, "canceled"), sub({ auto_renew: "no", kind: "autre" })]) {
    assertEquals(await applyRenewalChoice(s, x), x);
  }
  assertEquals(s.calls.length, 0);
});
