import { describe, expect, it } from "vitest";
import { isSkillService, minProposalValue, proposedSlot } from "@/lib/skillService";

describe("skill services", () => {
  const now = new Date(2027, 0, 10, 9, 30);

  it("recognises a service born from a skill", () => {
    expect(isSkillService({ source_capability_id: "abc" })).toBe(true);
    expect(isSkillService({ source_capability_id: null })).toBe(false);
    expect(isSkillService(undefined)).toBe(false);
  });

  it("never offers a time in the past", () => {
    expect(minProposalValue(now)).toBe("2027-01-10T10:30");
  });

  it("turns a proposed time into a slot of the service's length", () => {
    const slot = proposedSlot("2027-01-12T14:00", 90, now);
    expect(slot).not.toBeNull();
    expect(new Date(slot!.endDateTime).getTime() - new Date(slot!.startDateTime).getTime()).toBe(90 * 60 * 1000);
    expect(slot!.label).toBe("14:00 – 15:30");
    expect(proposedSlot("2027-01-12T14:00", null, now)!.label).toBe("14:00 – 15:00");
  });

  it("refuses an empty, invalid or past proposal", () => {
    expect(proposedSlot("", 60, now)).toBeNull();
    expect(proposedSlot("not a date", 60, now)).toBeNull();
    expect(proposedSlot("2027-01-09T14:00", 60, now)).toBeNull();
  });
});
