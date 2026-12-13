import { describe, expect, it } from "vitest";
import { splitProposed } from "../skills";

const existing = [
  { label: "Facilitation de gouvernance partagée", label_i18n: { en: "Shared governance facilitation" }, status: "confirmed" },
  { label: "Comptabilité", label_i18n: {}, status: "dismissed" },
];

describe("MCP compétences depuis un CV", () => {
  it("holds back a wording close to a skill the person already has, in any of its languages", () => {
    const { send, close } = splitProposed([{ label: "Shared governance facilitation design" }, { label: "Permaculture" }], existing);
    expect(close).toEqual([{ label: "Shared governance facilitation design", close_to: "Facilitation de gouvernance partagée", its_status: "confirmed" }]);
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

  it("passes the descriptions in both languages on to the database", () => {
    const { send } = splitProposed([{ label: "Permaculture", description_fr: "Concevoir des jardins.", description_en: "Designing gardens." }], existing);
    expect(send[0]).toMatchObject({ description_fr: "Concevoir des jardins.", description_en: "Designing gardens." });
  });
});
