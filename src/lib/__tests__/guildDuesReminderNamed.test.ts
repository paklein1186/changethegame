import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const read = (p: string) => readFileSync(p, "utf8");
const SQL = read("supabase/migrations/20270119440000_guild_dues_reminder_named.sql");
const ROLLBACK = read("supabase/rollbacks/20270119440000_guild_dues_reminder_named.sql");
const BEFORE_TEXT = read("supabase/migrations/20270119350000_guild_level_dues_leave.sql");
const BEFORE_REMIND = read("supabase/migrations/20261220090000_guild_dues_reminder.sql");

const fn = (sql: string, name: string) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf("$$;", start));
};
const keys = (sql: string) => [...fn(sql, "notification_fr_text").matchAll(/^\s+\('([A-Za-z.]+)', '/gm)].map((m) => m[1]);

describe("rappel de cotisation nommé (20270119440000)", () => {
  it("notification_fr_text garde tous les textes d'avant et ajoute le rappel, comme fr.json", () => {
    expect(keys(SQL)).toEqual([...keys(BEFORE_TEXT), "guildDuesReminder"]);
    const { title, body } = (fr.notif as unknown as Record<string, { title: string; body: string }>).guildDuesReminder;
    expect(SQL).toContain(`('guildDuesReminder', '${title.replace(/'/g, "''")}', '${body.replace(/'/g, "''")}')`);
    const enText = (en.notif as unknown as Record<string, { title: string; body: string }>).guildDuesReminder;
    expect(enText.title + enText.body).toContain("{{guild}}");
  });

  it("n'écrit plus de titre en dur, une fois par jour, et pas pour une guilde en attente d'approbation", () => {
    const body = fn(SQL, "remind_guild_dues_choice");
    expect(body).toContain("notification_write_system(");
    expect(body).toContain("'guildDuesReminder'");
    expect(body).toContain("coalesce(is_approved, false)");
    expect(body).toContain("'sourceId', 'dues:'");
    expect(body).not.toContain("notify_guild_deciders");
  });

  it("le retour arrière remet les deux fonctions d'avant", () => {
    expect(fn(ROLLBACK, "notification_fr_text")).toBe(fn(BEFORE_TEXT, "notification_fr_text"));
    expect(fn(ROLLBACK, "remind_guild_dues_choice")).toBe(fn(BEFORE_REMIND, "remind_guild_dues_choice"));
  });
});
