import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import {
  GUILD_KINDS, REF_LABEL_KEYS, conversionBlock, countRows, guildTypeForKind, refLabel, summarizeConversion,
  type CompanyToGuildPreview,
} from "./companyToGuild";

const preview = (over: Partial<CompanyToGuildPreview["company"]> = {}, blockers: string[] = []): CompanyToGuildPreview => ({
  company: { id: "c1", name: "Réseau", is_deleted: false, merged_into_id: null, converted_to_guild_id: null, awaiting_claim: false, ...over },
  blockers,
  creator: { user_id: "u1", awaiting_claim: false, name: "Une personne" },
  moves: {},
  stays: {},
  unmapped_fields: [],
});

const lookup = (dict: unknown, key: string): unknown =>
  key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), dict);

describe("guildTypeForKind", () => {
  it("réseau, collectif, lieu et guilde", () => {
    expect(guildTypeForKind("network")).toEqual({ type: "NETWORK", isPhysicalPlace: false });
    expect(guildTypeForKind("collective")).toEqual({ type: "COLLECTIVE", isPhysicalPlace: false });
    expect(guildTypeForKind("place")).toEqual({ type: "GUILD", isPhysicalPlace: true });
    expect(guildTypeForKind("guild")).toEqual({ type: "GUILD", isPhysicalPlace: false });
  });
  it("les quatre choix sont ceux que la base accepte", () => {
    expect([...GUILD_KINDS]).toEqual(["network", "place", "collective", "guild"]);
  });
});

describe("countRows", () => {
  it("garde les comptes non nuls, le plus gros d'abord puis par nom", () => {
    expect(countRows({ follows: 3, services: 0, company_topics: 3, "company_members.admins": 1, quests: 7 }))
      .toEqual([["quests", 7], ["company_topics", 3], ["follows", 3], ["company_members.admins", 1]]);
  });
  it("rien sans comptes", () => {
    expect(countRows(null)).toEqual([]);
    expect(countRows(undefined)).toEqual([]);
  });
});

describe("conversionBlock", () => {
  it("rien ne bloque une organisation vivante sans argent", () => {
    expect(conversionBlock(preview())).toBeNull();
    expect(conversionBlock(null)).toBeNull();
  });
  it("déjà transformée : mène à sa guilde", () => {
    expect(conversionBlock(preview({ converted_to_guild_id: "g1", is_deleted: true }))).toEqual({ kind: "converted", guildId: "g1" });
  });
  it("supprimée ou fusionnée", () => {
    expect(conversionBlock(preview({ is_deleted: true }))).toEqual({ kind: "deleted" });
    expect(conversionBlock(preview({ merged_into_id: "c2" }))).toEqual({ kind: "deleted" });
  });
  it("argent ou engagement : la liste de la base", () => {
    expect(conversionBlock(preview({}, ["companies.coins_balance", "guild_entity_links.holder"])))
      .toEqual({ kind: "blockers", blockers: ["companies.coins_balance", "guild_entity_links.holder"] });
  });
});

describe("summarizeConversion", () => {
  it("additionne les copies, les déplacements, les co-hôtes et ce qui est resté", () => {
    expect(summarizeConversion({
      company_id: "c1", guild_id: "g1", kind: "network", awaiting_claim: false,
      counts: {
        guild_territories: 2,
        "guild_members.admins": 1,
        "quests.company_id": { moved: 1, co_hosted: 2, left: 1 },
        follows: { moved: 4, removed: 0, left: 0 },
        "courses.left": 1,
      },
    })).toEqual({ moved: 10, left: 2 });
  });
});

describe("refLabel", () => {
  it("chaque libellé existe en français et en anglais", () => {
    const missing = Object.values(REF_LABEL_KEYS).filter((k) => typeof lookup(fr, k) !== "string" || typeof lookup(en, k) !== "string");
    expect(missing).toEqual([]);
  });
  it("traduit une clé connue, montre une clé inconnue telle quelle", () => {
    const t = (k: string) => `[${k}]`;
    expect(refLabel(t, "follows")).toBe("[uiAdminCompanyToGuild.ref.follows]");
    expect(refLabel(t, "unit_agents")).toBe("unit_agents");
  });
});
