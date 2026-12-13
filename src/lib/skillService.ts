import type { TimeSlot } from "@/lib/slots";

/**
 * Services born from a person's confirmed skill (`services.source_capability_id`, migration
 * 20270114100000_skill_services.sql). They are free, every request waits for the person's answer, and until the
 * person sets their availability the requester proposes a time freely. The database enforces the request rules;
 * these helpers only shape the screen.
 */
export function isSkillService(svc: { source_capability_id?: string | null; format?: string | null } | null | undefined): boolean {
  // L'échange découverte (format gratuit, migration 20270115170000) suit la même règle de demande.
  return !!svc?.source_capability_id || svc?.format === "decouverte";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `datetime-local` value one hour from now, so the picker never offers a time in the past. */
export function minProposalValue(now: Date = new Date()): string {
  const d = new Date(now.getTime() + 60 * 60 * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The slot a requester proposes (a local `datetime-local` value), or null when it is empty, invalid or past. */
export function proposedSlot(value: string, durationMinutes: number | null | undefined, now: Date = new Date()): TimeSlot | null {
  if (!value) return null;
  const start = new Date(value);
  if (Number.isNaN(start.getTime()) || start.getTime() <= now.getTime()) return null;
  const end = new Date(start.getTime() + (durationMinutes || 60) * 60 * 1000);
  const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return { startDateTime: start.toISOString(), endDateTime: end.toISOString(), label: `${hm(start)} – ${hm(end)}` };
}
