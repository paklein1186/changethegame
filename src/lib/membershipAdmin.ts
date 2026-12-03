/** Module d'admin des adhésions d'une guilde : ce que renvoie guild_membership_overview, et ce que l'écran en tire. */

export interface AdminSeat {
  id: string; destination: "membres" | "tiers" | null; plan_code: string; ends: string | null;
  occupant_id: string | null; occupant_name: string | null; occupant_entity: string | null; since: string | null; free_since: string | null;
}
export interface Payer {
  kind: "entity" | "person"; key: string; name: string | null;
  entity_type?: "GUILD" | "COMPANY"; entity_id?: string; user_id?: string;
  referent_id?: string | null; referent_name?: string | null;
  ends: string | null; renews: boolean; past_due: boolean; methods: string[]; plans: string[];
  seats: AdminSeat[]; members: { id: string; name: string | null }[];
}
export interface WaitingBadge {
  id: string; person_id: string; person: string | null; entity_type: string; entity_id: string; entity_name: string | null;
  referent_name: string | null; since: string; can_decide: boolean;
}
export interface JournalEntry {
  source: "badge" | "seat"; action: string; reason: string | null; at: string;
  entity_name: string | null; person: string | null; previous: string | null; actor: string | null;
  /** Vrai si la personne a agi elle-même, ou si c'est l'ancien référent qui transmet : « par … » n'est pas redit. */
  by_self: boolean;
}
export interface Overview { members: number; payers: Payer[]; waiting: WaitingBadge[]; journal: JournalEntry[] }

const DAY = 86_400_000;
/** Un siège libre depuis plus longtemps est signalé : le référent l'a peut-être oublié. */
export const FREE_SEAT_DAYS = 30;
/** Fenêtre des échéances : ce qui se termine bientôt sans se renouveler, ou vient de se terminer. */
export const DEADLINE_DAYS = 60;

export const isLive = (ends: string | null, now: number) => !ends || Date.parse(ends) > now;
const liveSeats = (p: Payer, now: number) => p.seats.filter((s) => isLive(s.ends, now));

export type DeadlineState = "renews" | "soon" | "ended" | "later";
/** Où en est un payeur : se renouvelle seul, se termine bientôt, vient de se terminer, ou plus tard. */
export function deadline(p: Pick<Payer, "ends" | "renews">, now = Date.now()): DeadlineState {
  if (!p.ends) return "later";
  const end = Date.parse(p.ends);
  if (end <= now) return "ended";
  if (p.renews) return "renews";
  return end - now <= DEADLINE_DAYS * DAY ? "soon" : "later";
}

/** Sièges payés et libres, avec ceux qui le sont depuis longtemps. */
export function freeSeats(payers: Payer[], now = Date.now()) {
  const free = payers.flatMap((p) => liveSeats(p, now).filter((s) => !s.occupant_id).map((s) => ({ payer: p, seat: s })));
  return { all: free, old: free.filter(({ seat }) => seat.free_since && now - Date.parse(seat.free_since) > FREE_SEAT_DAYS * DAY) };
}

export function summary(o: Overview, now = Date.now()) {
  const active = o.payers.filter((p) => isLive(p.ends, now));
  const free = freeSeats(o.payers, now);
  return {
    members: o.members,
    payers: active.length,
    entities: active.filter((p) => p.kind === "entity").length,
    seats: active.reduce((n, p) => n + liveSeats(p, now).length, 0),
    freeSeats: free.all.length,
    oldFreeSeats: free.old.length,
    soon: o.payers.filter((p) => deadline(p, now) === "soon").length,
    waiting: o.waiting.length,
  };
}

/** À relancer : se termine dans les 60 jours sans renouvellement, ou s'est terminé il y a moins de 60 jours. La plus proche d'abord. */
export function deadlines(payers: Payer[], now = Date.now()): Payer[] {
  return payers
    .filter((p) => deadline(p, now) === "soon" || (deadline(p, now) === "ended" && now - Date.parse(p.ends!) <= DEADLINE_DAYS * DAY))
    .sort((a, b) => Math.abs(Date.parse(a.ends!) - now) - Math.abs(Date.parse(b.ends!) - now));
}

export type PayerFilter = "all" | "entity" | "person" | "attention";
/** Recherche sans accents ni majuscules, sur le payeur, son référent et les occupants. */
export function filterPayers(payers: Payer[], text: string, filter: PayerFilter, now = Date.now()): Payer[] {
  const fold = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = fold(text.trim());
  return payers.filter((p) => {
    if (filter === "entity" || filter === "person") { if (p.kind !== filter) return false; }
    if (filter === "attention" && !(["soon", "ended"].includes(deadline(p, now)) || p.past_due || liveSeats(p, now).some((s) => !s.occupant_id))) return false;
    return !q || [p.name, p.referent_name, ...p.seats.flatMap((s) => [s.occupant_name, s.occupant_entity])].some((x) => fold(x).includes(q));
  });
}

/** Export pour la comptabilité : un payeur par ligne, séparateur « ; » et BOM pour un tableur en français. */
export function payersCsv(payers: Payer[], labels: { headers: string[]; kind: (k: Payer["kind"]) => string; state: (s: DeadlineState) => string; method: (m: string) => string }, now = Date.now()): string {
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    // Une cellule qui commence par = + - @ serait lue comme une formule.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = payers.map((p) => {
    const live = liveSeats(p, now);
    return [p.name, labels.kind(p.kind), p.referent_name, p.plans.join(", "), live.length, live.filter((s) => s.occupant_id).length,
      p.ends ? p.ends.slice(0, 10) : "", labels.state(deadline(p, now)), p.methods.map(labels.method).join(", ")];
  });
  return "﻿" + [labels.headers, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
