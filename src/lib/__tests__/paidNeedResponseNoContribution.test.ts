import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Décision de PA, 2026-12-29 : une réponse à un besoin payée en crédits ne compte pas comme contribution.
const sql = readFileSync("supabase/migrations/20270119700000_paid_need_response_no_contribution.sql", "utf8");

function raw(text: string, name: string, end: string): string {
  const i = text.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (i < 0) throw new Error(`${name} absente`);
  return text.slice(i, text.indexOf(end, i) + end.length);
}

describe("réponse payée en crédits : pas de contribution", () => {
  it("reconnaît une tâche née d'une réponse acceptée qui demandait des crédits", () => {
    const fn = raw(sql, "subtask_paid_in_credits", "$$;");
    expect(fn).toContain("JOIN quest_proposals p ON p.id = l.proposal_id");
    expect(fn).toContain("p.status = 'ACCEPTED' AND coalesce(p.requested_credits, 0) > 0");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.subtask_paid_in_credits\(uuid\) FROM PUBLIC, anon;/);
  });

  it("le déclencheur existant écarte la contribution sans erreur, et garde son contrôle d'origine", () => {
    const now = raw(sql, "validate_compensation_status", "$$;");
    const was = raw(readFileSync("supabase/migrations/20260310175119_de53dd78-3dbf-4bf9-b343-8cb52d7ff982.sql", "utf8"),
      "validate_compensation_status", "$$;");
    expect(now).toContain("IF TG_OP = 'INSERT' AND NEW.subtask_id IS NOT NULL AND public.subtask_paid_in_credits(NEW.subtask_id) THEN\n    RETURN NULL;");
    expect(now).toContain("RAISE EXCEPTION 'Invalid compensation_status");
    expect(was).toContain("RAISE EXCEPTION 'Invalid compensation_status");
  });

  it("close_quest ne change que le test de la contribution", () => {
    const now = raw(sql, "close_quest", "END $$;");
    const was = raw(readFileSync("supabase/migrations/20261229090000_close_quest_site_tasks.sql", "utf8"), "close_quest", "END $$;");
    const before = "      IF NOT EXISTS (SELECT 1 FROM contribution_logs c";
    const after = "      -- Une tâche née d'une réponse payée en crédits n'est pas une contribution (PA, 2026-12-29).\n"
      + "      IF NOT public.subtask_paid_in_credits(t.id) AND NOT EXISTS (SELECT 1 FROM contribution_logs c";
    expect(now.split(after).join(before)).toBe(was);
  });

  it("ne verrouille aucune table", () => {
    expect(sql).not.toMatch(/ALTER TABLE|CREATE TRIGGER|DROP TRIGGER|CREATE POLICY|DROP POLICY|CREATE (UNIQUE )?INDEX/i);
  });

  it("les écrans vérifient avant d'écrire", () => {
    expect(readFileSync("src/components/guild/QuestSubtasks.tsx", "utf8")).toContain("await subtaskPaidInCredits(supabase, subtaskId)");
    expect(readFileSync("src/lib/mcp/tools/complete-my-subtask.ts", "utf8")).toContain('"subtask_paid_in_credits"');
    expect(readFileSync("src/components/work/WorkTasksTab.tsx", "utf8")).toContain('logged.status === "paid_response"');
  });
});
