import { describe, expect, it } from "vitest";
import { capabilitySimilarity, suggestMergeGroups } from "@/lib/capabilityMerge";

const caps = (labels: string[]) => labels.map((label, i) => ({ id: String(i), label }));

describe("doublons de compétences", () => {
  it("rapproche les reformulations d'une même compétence", () => {
    expect(capabilitySimilarity("Collaborative governance design", "Collaborative governance model design")).toBe(1);
    expect(capabilitySimilarity("Heritage Site & Third Place Activation", "Third Spaces and Heritage Site Activation")).toBe(1);
    expect(capabilitySimilarity("AI Strategy for Territorial Innovation", "AI stack strategy for territories")).toBeGreaterThanOrEqual(0.67);
  });

  it("ne rapproche pas des compétences différentes", () => {
    expect(capabilitySimilarity("Permaculture and agroecological design", "Collaborative governance design")).toBeLessThan(0.67);
    expect(capabilitySimilarity("Group Facilitation and Animation", "Value Mapping Workshop Facilitation")).toBeLessThan(0.67);
  });

  it("groupe autour de la compétence la plus sûre, sans enchaîner de proche en proche", () => {
    const groups = suggestMergeGroups(caps([
      "Heritage Site Activation", "Third Spaces and Heritage Site Activation", "Heritage Third Place Activation",
      "Impact Real Estate and Heritage Activation", "Impact real estate development planning", "Permaculture and agroecological design",
    ]));
    expect(groups.map((g) => g.map((c) => c.label))).toEqual([
      ["Heritage Site Activation", "Third Spaces and Heritage Site Activation"],
    ]);
  });

  it("ne propose rien sans doublon", () => {
    expect(suggestMergeGroups(caps(["Grant writing", "Permaculture design"]))).toEqual([]);
  });
});
