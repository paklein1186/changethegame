import { describe, expect, it } from "vitest";
import { completionHref, imageCandidates, imageColumn, missingSteps, normalizeWebsite } from "@/lib/entityCompletion";

describe("entityCompletion", () => {
  it("lists what is missing, never a need for an organisation", () => {
    expect(missingSteps({ type: "QUEST", description: " ", image: null, openNeeds: 0 })).toEqual(["presentation", "picture", "first_need"]);
    expect(missingSteps({ type: "COMPANY", description: "", image: "x", openNeeds: 0 })).toEqual(["presentation"]);
    expect(missingSteps({ type: "GUILD", description: "a", image: "b", openNeeds: null })).toEqual([]);
  });
  it("opens the overview on the step", () => {
    expect(completionHref("QUEST", "q1", "picture")).toBe("/quests/q1?tab=explore&completer=picture");
    expect(completionHref("GUILD", "g1", "presentation")).toBe("/guilds/g1?tab=overview&completer=presentation");
    expect(completionHref("COMPANY", "c1", "picture")).toBe("/companies/c1?completer=picture");
    expect(completionHref("PROFILE", "u1", "x")).toBeNull();
  });
  it("normalises a website and filters image candidates", () => {
    expect(normalizeWebsite("monsite.fr")).toBe("https://monsite.fr/");
    expect(normalizeWebsite("pas un site")).toBeNull();
    expect(normalizeWebsite("localhost")).toBeNull();
    expect(imageCandidates(["http://a.fr/x.png", "https://a.fr/x.png", "data:x", 3, "https://b.fr/y.jpg"], "https://b.fr/y.jpg"))
      .toEqual(["https://a.fr/x.png"]);
    expect(imageColumn("QUEST")).toBe("cover_image_url");
  });
});
