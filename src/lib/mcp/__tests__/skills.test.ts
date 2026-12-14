import { describe, expect, it } from "vitest";
import { skillsBySector, splitProposed } from "../skills";

const existing = [
  { id: "g1", label: "Facilitation de gouvernance partagée", label_i18n: { en: "Shared governance facilitation" }, status: "confirmed" },
  { label: "Comptabilité", label_i18n: {}, status: "dismissed" },
];

describe("MCP compétences depuis un CV", () => {
  it("holds back a wording close to a skill the person already has, in any of its languages", () => {
    const { send, close } = splitProposed([{ label: "Shared governance facilitation design" }, { label: "Permaculture" }], existing);
    expect(close).toEqual([{ label: "Shared governance facilitation design", close_to: "Facilitation de gouvernance partagée", close_to_id: "g1", its_status: "confirmed" }]);
    expect(send.map((s: { label: string }) => s.label)).toEqual(["Permaculture"]);
  });

  it("sends exact names on to the database, which explains why it leaves them out", () => {
    const { send, close } = splitProposed([{ label: "comptabilité" }], existing);
    expect(close).toEqual([]);
    expect(send).toHaveLength(1);
  });

  it("lets the person say a close skill really differs, and sends only one of two close wordings", () => {
    expect(splitProposed([{ label: "Shared governance facilitation design", really_different: true }], existing).send).toHaveLength(1);
    const { send, close } = splitProposed([{ label: "Animation d'ateliers" }, { label: "Animation d'ateliers participatifs" }], []);
    expect(send).toHaveLength(1);
    expect(close[0].close_to).toBe("Animation d'ateliers");
  });

  it("sends a proof or a nuance of an existing skill as is, without the closeness check", () => {
    const { send, close } = splitProposed([
      { label: "Shared governance facilitation design", match: "same", skill_id: "g1", evidence: "Atelier de gouvernance, mars 2027" },
      { label: "Facilitation", match: "refines", skill_id: "g1", description_fr: "Faciliter des collectifs." },
    ], existing);
    expect(close).toEqual([]);
    expect(send.map((s: { match: string }) => s.match)).toEqual(["same", "refines"]);
    expect(send[0]).toMatchObject({ skill_id: "g1", evidence: "Atelier de gouvernance, mars 2027" });
  });

  it("passes the descriptions in both languages on to the database", () => {
    const { send } = splitProposed([{ label: "Permaculture", description_fr: "Concevoir des jardins.", description_en: "Designing gardens." }], existing);
    expect(send[0]).toMatchObject({ description_fr: "Concevoir des jardins.", description_en: "Designing gardens." });
  });

  it("lists skills by sector with the sector's sentence, for the assistant", () => {
    const out = skillsBySector([
      { id: "d", label: "Ancien domaine", is_domain: true, status: "confirmed", sector_topic_id: "t1" },
      { id: "a", label: "Regenerative strategy", status: "confirmed", sector_topic_id: "t1", sector_confirmed: true },
      { id: "c", label: "Territorial diagnosis", status: "confirmed", sector_topic_id: "t1", sector_confirmed: false },
      { id: "b", label: "Comptabilité", status: "inferred" },
    ], [{ id: "t1", name: "Territorial Innovation" }],
    [{ topic_id: "t1", description: "Je diagnostique un territoire.", description_i18n: { fr: "Je diagnostique un territoire." }, status: "proposed" }],
    [{ capability_id: "a", kind: "proof" }, { capability_id: "a", kind: "proof" }, { capability_id: "c", kind: "nuance" }]);
    expect(out.sectors).toHaveLength(1);
    expect(out.sectors[0]).toMatchObject({ sector: "Territorial Innovation", sector_status: "to_confirm",
      sentence: { fr: "Je diagnostique un territoire.", status: "to_confirm" } });
    expect(out.sectors[0].skills.map((s: { id: string }) => s.id)).toEqual(["a", "c"]);
    expect(out.sectors[0].skills[0]).toMatchObject({ proofs: 2, nuance_waiting: false });
    expect(out.sectors[0].skills[1]).toMatchObject({ proofs: 0, nuance_waiting: true });
    expect(out.skills_without_sector).toEqual([expect.objectContaining({ id: "b", status: "to_confirm" })]);
  });
});
