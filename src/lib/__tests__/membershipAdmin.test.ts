import { expect, it } from "vitest";
import { deadline, deadlines, filterPayers, freeSeats, payersCsv, summary, type Payer } from "../membershipAdmin";

const now = Date.parse("2027-03-01T10:00:00Z");
const inDays = (n: number) => new Date(now + n * 86_400_000).toISOString();
const seat = (x: Record<string, unknown> = {}) => ({ id: "s", destination: "membres", plan_code: "adhesion", ends: inDays(20), occupant_id: "u", occupant_name: "Élodie", occupant_entity: null, since: inDays(-10), free_since: null, ...x }) as any;
const payer = (x: Partial<Payer> = {}): Payer => ({
  kind: "entity", key: "k", name: "GAL Pays", referent_name: "Ada", ends: inDays(20), renews: false, past_due: false, methods: ["card"], plans: ["adhesion"],
  seats: [seat(), seat({ id: "f", occupant_id: null, occupant_name: null, free_since: inDays(-40) }), seat({ id: "n", occupant_id: null, occupant_name: null, free_since: inDays(-2) })],
  members: [], ...x,
});

it("échéance : se renouvelle, bientôt, finie, ou plus tard", () => {
  expect([deadline(payer(), now), deadline(payer({ renews: true }), now), deadline(payer({ ends: inDays(-1) }), now), deadline(payer({ ends: inDays(90) }), now), deadline(payer({ ends: null }), now)])
    .toEqual(["soon", "renews", "ended", "later", "later"]);
});

it("à relancer : les plus proches d'abord, ni celles qui se renouvellent ni les très anciennes", () => {
  const list = [payer({ key: "a", ends: inDays(50) }), payer({ key: "b", ends: inDays(-3) }), payer({ key: "c", renews: true }), payer({ key: "d", ends: inDays(-90) }), payer({ key: "e", ends: inDays(10) })];
  expect(deadlines(list, now).map((p) => p.key)).toEqual(["b", "e", "a"]);
});

it("sièges libres, et ceux qui le sont depuis plus d'un mois", () => {
  const f = freeSeats([payer(), payer({ ends: inDays(-5), seats: [seat({ ends: inDays(-5), occupant_id: null })] })], now);
  expect([f.all.length, f.old.map((x) => x.seat.id)]).toEqual([2, ["f"]]);
});

it("résumé", () => {
  const s = summary({ members: 7, payers: [payer(), payer({ kind: "person", ends: inDays(-3), seats: [] })], waiting: [{} as any], journal: [] }, now);
  expect(s).toEqual({ members: 7, payers: 1, entities: 1, seats: 3, freeSeats: 2, oldFreeSeats: 1, soon: 1, waiting: 1 });
});

it("recherche sans accents, sur le payeur, le référent et les occupants ; filtre à traiter", () => {
  const list = [payer(), payer({ key: "p", kind: "person", name: "Bruno", referent_name: null, seats: [], renews: true })];
  expect(filterPayers(list, "elodie", "all", now).map((p) => p.key)).toEqual(["k"]);
  expect(filterPayers(list, "", "person", now).map((p) => p.key)).toEqual(["p"]);
  expect(filterPayers(list, "", "attention", now).map((p) => p.key)).toEqual(["k"]);
});

it("export : séparateur point-virgule, guillemets, pas de formule", () => {
  const csv = payersCsv([payer({ name: '=SOMME("x");1' })], {
    headers: ["Payeur", "Type", "Référent", "Formules", "Sièges", "Occupés", "Fin", "État", "Paiement"],
    kind: (k) => k, state: (s) => s, method: (m) => m,
  }, now);
  expect(csv.startsWith("﻿Payeur;Type")).toBe(true);
  expect(csv.split("\r\n")[1]).toBe(`"'=SOMME(""x"");1";entity;Ada;adhesion;3;1;${inDays(20).slice(0, 10)};soon;card`);
});
