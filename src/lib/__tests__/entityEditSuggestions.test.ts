import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fr from "../../i18n/fr.json";
import { SUGGESTION_FIELDS, suggestionChanges, suggestionsHref } from "../entityEditSuggestions";
import { pendingHref, sortPending, type PendingAction } from "../pendingActions";
import { ENTITY_SPECS } from "../mcp/entityProfiles";

const SQL = readFileSync("supabase/migrations/20270117170000_integration_suggestions_confirmation.sql", "utf8");

describe("suggestionChanges", () => {
  it("keeps only what still differs from the page, trimmed, an empty text being empty", () => {
    expect(suggestionChanges(
      { description: "Nouvelle", website_url: "https://a.org", name: "Même", logo_url: null },
      { description: "Ancienne", website_url: null, name: " Même ", logo_url: "" },
    )).toEqual([
      { field: "description", before: "Ancienne", after: "Nouvelle" },
      { field: "website_url", before: null, after: "https://a.org" },
    ]);
  });

  it("survives a missing page or suggestion", () => {
    expect(suggestionChanges(null, null)).toEqual([]);
    expect(suggestionChanges({ title: "T" }, null)).toEqual([{ field: "title", before: null, after: "T" }]);
  });
});

describe("where admins decide", () => {
  it("opens the suggestions panel on the page", () => {
    expect(suggestionsHref("GUILD", "g")).toBe("/guilds/g#suggestions");
    expect(suggestionsHref("COMPANY", "c")).toBe("/companies/c#suggestions");
    expect(suggestionsHref("QUEST", "q")).toBe("/quests/q#suggestions");
  });

  it("is a kind of « À traiter », among what makes others wait", () => {
    const row = (over: Partial<PendingAction>): PendingAction => ({
      kind: "entity_edit", context_type: "GUILD", context_id: "g", context_name: null, total: 2, first_id: "s1", ...over,
    });
    expect(pendingHref(row({}))).toBe("/guilds/g#suggestions");
    expect(pendingHref(row({ context_type: "COMPANY", context_id: "c" }))).toBe("/companies/c#suggestions");
    expect(sortPending([row({ kind: "skill_to_confirm" }), row({})]).map((r) => r.kind)).toEqual(["entity_edit", "skill_to_confirm"]);
  });
});

describe("the database and the MCP agree", () => {
  const sqlFields = (type: string) => {
    const m = SQL.match(new RegExp(`WHEN '${type}' THEN ARRAY\\[([^\\]]+)\\]`));
    return (m?.[1] ?? "").split(",").map((s) => s.trim().replace(/'/g, ""));
  };

  it("on the fields a suggestion may change (those update_entity changes)", () => {
    expect(sqlFields("GUILD")).toEqual(ENTITY_SPECS.guild.fields);
    expect(sqlFields("COMPANY")).toEqual(ENTITY_SPECS.organisation.fields);
    expect(sqlFields("QUEST")).toEqual(ENTITY_SPECS.quest.fields);
    for (const f of [...ENTITY_SPECS.guild.fields, ...ENTITY_SPECS.organisation.fields, ...ENTITY_SPECS.quest.fields]) {
      expect(SUGGESTION_FIELDS).toContain(f);
      expect(fr.entityEdit.fields).toHaveProperty(f);
    }
  });

  it("on the French fallback of the new notifications", () => {
    const notif = fr.notif as unknown as Record<string, { title: string; body: string }>;
    for (const key of ["entityEditSuggested", "entityEditAccepted", "entityEditDeclined", "integratedGuildConfirmed"]) {
      const line = SQL.match(new RegExp(`\\('${key}', '((?:[^']|'')*)', '((?:[^']|'')*)'\\)`));
      expect(line, key).not.toBeNull();
      expect(line![1].replace(/''/g, "'")).toBe(notif[key].title);
      expect(line![2].replace(/''/g, "'")).toBe(notif[key].body);
    }
  });
});
