import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { returnErrorKey, returnReady, RETURN_KINDS, type ReturnDraft } from "@/lib/questReturns";
import fr from "@/i18n/fr.json";

const read = (p: string) => readFileSync(p, "utf8");
const SQL = read("supabase/migrations/20270119510000_quest_returns.sql");
const ROLLBACK = read("supabase/rollbacks/20270119510000_quest_returns.sql");
const TEXTS = read("supabase/migrations/20270119440000_guild_dues_reminder_named.sql");
const PENDING = read("supabase/migrations/20270119460000_pending_need_suggestions.sql");
const fn = (sql: string, name: string) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf("$$;", start));
};
const lines = (s: string) => s.split("\n");

describe("retours d'une reprise", () => {
  const draft: ReturnDraft = { kind: "learning", worked: "", failed: "", taskId: "", title: "", description: "" };
  const tasks = [{ id: "s1", title: "Terrain", description: null as string | null }];

  it("demande un contenu, et un vrai changement pour une tâche existante", () => {
    expect(returnReady(draft)).toBe(false);
    expect(returnReady({ ...draft, failed: "Le puits" })).toBe(true);
    expect(returnReady({ ...draft, kind: "task_new", title: "ab" })).toBe(false);
    expect(returnReady({ ...draft, kind: "task_new", title: "Prévenir" })).toBe(true);
    const edit: ReturnDraft = { ...draft, kind: "task_edit", taskId: "s1", title: "Terrain" };
    expect(returnReady(edit, tasks)).toBe(false);
    expect(returnReady({ ...edit, description: "Près de la gare" }, tasks)).toBe(true);
    expect(returnReady({ ...edit, taskId: "s9", title: "Autre" }, tasks)).toBe(false);
  });

  it("a un texte pour chaque refus de la base et chaque genre", () => {
    const codes = [...new Set([...SQL.matchAll(/'quest_return\.([a-z_]+)'/g)].map((m) => m[1]))];
    const texts = fr.questReturns as any;
    for (const c of codes) {
      expect(returnErrorKey(`quest_return.${c}`), c).toBe(`questReturns.errors.${c}`);
      expect(texts.errors[c], c).toBeTruthy();
    }
    for (const k of RETURN_KINDS) expect(texts.kinds[k] && texts.accept[k] && texts.accepted[k], k).toBeTruthy();
    expect(returnErrorKey("autre erreur")).toBeNull();
  });

  it("ne fait qu'ajouter aux textes et à « À traiter », et le retour arrière les remet", () => {
    for (const [name, before] of [["notification_fr_text", TEXTS], ["home_pending_actions", PENDING]] as const) {
      const now = lines(fn(SQL, name));
      let at = 0;
      for (const l of lines(fn(before, name))) {
        at = now.indexOf(l, at) + 1;
        expect(at, l).toBeGreaterThan(0);
      }
      expect(fn(ROLLBACK, name)).toBe(fn(before, name));
    }
    for (const k of ["questReturnReceived", "questReturnAccepted"]) {
      const { title, body } = (fr.notif as any)[k];
      expect(SQL).toContain(`('${k}', '${title}', '${body}')`);
    }
  });
});
