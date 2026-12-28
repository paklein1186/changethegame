import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { activeHandler, handlerHref, handlerView, needHandlerErrorKey, teamMemberIds, type NeedHandlerRow } from "../needHandlers";

const row = (extra: Partial<NeedHandlerRow> = {}): NeedHandlerRow => ({
  id: "h1", need_id: "n1", handler_type: "user", handler_id: "u2", status: "accepted", requested_by: "u1", ...extra,
});

describe("rattachement d'un besoin", () => {
  it("garde le rattachement actif d'un besoin, jamais un refus", () => {
    expect(activeHandler([row({ status: "declined" })], "n1")).toBeNull();
    expect(activeHandler([row({ status: "declined", id: "a" }), row({ status: "pending", id: "b" })], "n1")?.id).toBe("b");
    expect(activeHandler([row()], "n2")).toBeNull();
  });

  it("montre le nom une fois accepté, la demande aux responsables, la réponse à la partie sollicitée", () => {
    expect(handlerView(row(), { canManage: false, userId: null })).toBe("accepted");
    expect(handlerView(row({ status: "pending" }), { canManage: true, userId: "u1" })).toBe("pending_manager");
    expect(handlerView(row({ status: "pending" }), { canManage: false, userId: "u2" })).toBe("pending_mine");
    expect(handlerView(row({ status: "pending" }), { canManage: false, userId: null })).toBe("none");
    expect(handlerView(null, { canManage: true, userId: "u1" })).toBe("none");
  });

  it("reconnaît l'équipe comme la base : créateur, équipe, lead, participants d'avant le registre, sans les niveaux échus", () => {
    const now = new Date("2026-12-28T12:00:00Z").getTime();
    expect(teamMemberIds("c", [
      { user_id: "e", access_level: "equipe" },
      { user_id: "l", access_level: "lead" },
      { user_id: "old", access_level: null },
      { user_id: "s", access_level: "suivi" },
      { user_id: "k", access_level: "contributeur" },
      { user_id: "x", access_level: "equipe", ends_at: "2026-12-01T00:00:00Z" },
    ], now).sort()).toEqual(["c", "e", "l", "old"]);
  });

  it("mène à la page de la personne ou de la guilde, et lit les refus de la base", () => {
    expect(handlerHref({ handler_type: "guild", handler_id: "g" })).toBe("/guilds/g");
    expect(handlerHref({ handler_type: "user", handler_id: "u" })).toBe("/users/u");
    expect(needHandlerErrorKey("need_handler.cannot_see_quest")).toBe("cannot_see_quest");
    expect(needHandlerErrorKey("boom")).toBeNull();
  });
});

describe("migration du rattachement", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const SQL = read("supabase/migrations/20270119580000_need_handlers.sql");
  const ROLLBACK = read("supabase/rollbacks/20270119580000_need_handlers.sql");
  const BEFORE = read("supabase/migrations/20270119510000_quest_returns.sql");
  const fn = (sql: string, name: string) => {
    const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return sql.slice(start, sql.indexOf("$$;", start));
  };

  it("a un texte, en français et en anglais, pour chaque refus de la base", () => {
    const codes = [...new Set([...SQL.matchAll(/'need_handler\.([a-z_]+)'/g)].map((m) => m[1]))];
    expect(codes.length).toBeGreaterThan(4);
    for (const c of codes) {
      expect((fr.needHandler.errors as Record<string, string>)[c], c).toBeTruthy();
      expect((en.needHandler.errors as Record<string, string>)[c], c).toBeTruthy();
    }
  });

  it("ne fait qu'ajouter aux textes des notifications, avec les mêmes phrases que l'écran, et le retour arrière les remet", () => {
    const now = fn(SQL, "notification_fr_text").split("\n");
    let at = 0;
    for (const l of fn(BEFORE, "notification_fr_text").split("\n")) {
      at = now.indexOf(l, at) + 1;
      expect(at, l).toBeGreaterThan(0);
    }
    for (const k of ["needHandlerRequest", "needHandlerRequestGuild", "needHandlerAssigned", "needHandlerAccepted", "needHandlerDeclined"]) {
      const { title, body } = (fr.notif as unknown as Record<string, { title: string; body: string }>)[k];
      expect(SQL).toContain(`('${k}', '${title}', '${body}')`);
      expect((en.notif as Record<string, unknown>)[k], k).toBeTruthy();
    }
    expect(fn(ROLLBACK, "notification_fr_text")).toBe(fn(BEFORE, "notification_fr_text"));
  });

  it("n'ouvre aucune écriture directe : seulement les trois fonctions, qui vérifient l'appelant", () => {
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
    expect(SQL).toMatch(/GRANT SELECT ON public\.quest_need_handlers TO anon, authenticated;/);
    expect(fn(SQL, "attach_need_handler")).toContain("public.is_quest_manager(v_quest.id, v_uid)");
    expect(fn(SQL, "attach_need_handler")).toContain("public.quest_accepts_writes(v_quest.id, v_uid)");
    expect(fn(SQL, "decide_need_handler")).toContain("public.is_guild_admin(v_row.handler_id, v_uid)");
    for (const name of ["attach_need_handler", "decide_need_handler", "detach_need_handler"]) {
      expect(fn(SQL, name)).toContain("auth.uid()");
    }
  });
});
