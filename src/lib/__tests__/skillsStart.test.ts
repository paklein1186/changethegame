import { describe, expect, it } from "vitest";
import { addSkill, cleanLinkedinUrl, hasSomething, newSkills, parsePendingSkills } from "@/lib/skillsStart";
import { pendingStartPath } from "@/lib/pendingStart";
import { fullName } from "@/lib/startFinish";

const now = Date.parse("2026-12-11T12:00:00Z");

describe("skillsStart", () => {
  it("garde une adresse LinkedIn propre, refuse le reste", () => {
    expect(cleanLinkedinUrl("linkedin.com/in/jane-doe/")).toBe("https://www.linkedin.com/in/jane-doe");
    expect(cleanLinkedinUrl("https://be.linkedin.com/in/jane")).toBe("https://www.linkedin.com/in/jane");
    expect(cleanLinkedinUrl("https://evil.com/linkedin.com")).toBe("");
    expect(cleanLinkedinUrl("   ")).toBe("");
  });

  it("ajoute une compétence sans doublon, dix au plus", () => {
    let l: string[] = [];
    l = addSkill(l, " Permaculture ");
    l = addSkill(l, "permaculture");
    l = addSkill(l, "Écoconstruction");
    l = addSkill(l, "ecoconstruction");
    expect(l).toEqual(["Permaculture", "Écoconstruction"]);
    for (let i = 0; i < 20; i++) l = addSkill(l, `s${i}`);
    expect(l).toHaveLength(10);
  });

  it("demande au moins une compétence, un LinkedIn ou une vraie présentation", () => {
    expect(hasSomething({ skills: [], linkedinUrl: "", cvText: "trop court" })).toBe(false);
    expect(hasSomething({ skills: ["Compta"], linkedinUrl: "", cvText: "" })).toBe(true);
    expect(hasSomething({ skills: [], linkedinUrl: "linkedin.com/in/x", cvText: "" })).toBe(true);
    expect(hasSomething({ skills: [], linkedinUrl: "", cvText: "x".repeat(40) })).toBe(true);
  });

  it("ne relit qu'une saisie de moins de sept jours, nettoyée", () => {
    const raw = (o: object) => JSON.stringify({ skills: ["A", "a", 3], linkedinUrl: "x.com", cvText: "", savedAt: "2026-12-10T12:00:00Z", ...o });
    expect(parsePendingSkills(raw({}), now)?.skills).toEqual(["A"]);
    expect(parsePendingSkills(raw({}), now)?.linkedinUrl).toBe("");
    expect(parsePendingSkills(raw({ savedAt: "2026-11-01T00:00:00Z" }), now)).toBeNull();
    expect(parsePendingSkills(raw({ skills: [] }), now)).toBeNull();
  });

  it("ne recrée pas une compétence déjà enregistrée", () => {
    expect(newSkills(["Compta", "Vélo"], ["compta "])).toEqual(["Vélo"]);
  });

  it("compose le nom affiché et ne mène nulle part sans parcours en attente", () => {
    expect(fullName("  Jeanne ", " de  la Fontaine ")).toBe("Jeanne de la Fontaine");
    expect(fullName("", "")).toBe("");
    expect(pendingStartPath()).toBeNull();
  });
});
