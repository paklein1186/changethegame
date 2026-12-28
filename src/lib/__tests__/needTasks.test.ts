import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { needLinkMap, sortOpenNeeds } from "@/lib/needTasks";
import { drizzleDefinition, functionBody, latestDefinitionFile } from "@/test/migrationSource";

describe("tâches nées d'une réponse", () => {
  it("relie chaque tâche au titre de son besoin", () => {
    const m = needLinkMap([{ subtask_id: "s1", need_id: "n1", proposal_id: "p1" }, { subtask_id: "s2", need_id: "n9", proposal_id: "p2" }],
      [{ id: "n1", title: "Un local" }]);
    expect(m.get("s1")).toEqual({ subtask_id: "s1", need_id: "n1", proposal_id: "p1", need_title: "Un local" });
    expect(m.get("s2")?.need_title).toBeNull();
  });

  it("range les besoins ouverts : réponses en attente, puis sans personne, puis par titre", () => {
    const list = sortOpenNeeds([
      { title: "B", pending: 0, handled: true }, { title: "C", pending: 0, handled: false },
      { title: "A", pending: 0, handled: false }, { title: "Z", pending: 2, handled: true },
    ]);
    expect(list.map((n) => n.title)).toEqual(["Z", "A", "C", "B"]);
  });

  it("a ses textes en français et en anglais", () => {
    expect(Object.keys(fr.needTasks).sort()).toEqual(Object.keys(en.needTasks).sort());
  });
});

describe("migration de la tâche née d'une réponse", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const SQL = read("supabase/migrations/20270119600000_need_response_task.sql");
  const ROLLBACK = read("supabase/rollbacks/20270119600000_need_response_task.sql");
  const BEFORE = read("supabase/migrations/20270119200000_quest_need_loop.sql");
  const fn = (sql: string, name: string) => {
    const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return sql.slice(start, sql.indexOf("$$;", start));
  };

  it("reprend le déclencheur de sa dernière définition", () => {
    expect(latestDefinitionFile("quest_proposal_after_decision", "20270119600000_need_response_task.sql"))
      .toBe("supabase/migrations/20270119200000_quest_need_loop.sql");
    expect(functionBody(BEFORE, "quest_proposal_after_decision")).toBe(drizzleDefinition("quest_proposal_after_decision", "0227"));
  });

  it("n'ajoute que deux lignes au déclencheur d'après décision, et le retour arrière le remet", () => {
    const before = fn(BEFORE, "quest_proposal_after_decision").split("\n");
    const now = fn(SQL, "quest_proposal_after_decision").split("\n");
    let at = 0;
    for (const l of before) { at = now.indexOf(l, at) + 1; expect(at, l).toBeGreaterThan(0); }
    expect(now.length - before.length).toBe(2);
    expect(fn(SQL, "quest_proposal_after_decision")).toContain("PERFORM public.need_response_create_task(NEW.id);");
    expect(fn(ROLLBACK, "quest_proposal_after_decision")).toBe(fn(BEFORE, "quest_proposal_after_decision"));
  });

  it("ne crée qu'une tâche par réponse acceptée, confiée aux personnes engagées", () => {
    const create = fn(SQL, "need_response_create_task");
    expect(create).toContain("p.status <> 'ACCEPTED'");
    expect(create).toContain("FROM quest_subtask_need_links WHERE proposal_id = p.id");
    expect(create).toContain("public.need_response_engaged(p.id)");
    // assignee_user_ids est un text[] : refus de type sinon.
    expect(create).toContain("v_people::text[]");
    expect(SQL).toContain("proposal_id uuid NOT NULL UNIQUE");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.need_response_create_task(uuid) FROM PUBLIC, anon, authenticated;");
  });

  it("n'ouvre aucune écriture et ne verrouille aucune table existante", () => {
    const code = SQL.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
    expect(code).not.toMatch(/REFERENCES/);
    expect(code).not.toMatch(/CREATE (OR REPLACE )?TRIGGER/);
    expect([...code.matchAll(/ALTER TABLE public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["quest_subtask_need_links"]);
  });
});
