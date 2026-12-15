import { describe, expect, it } from "vitest";
import { NOTIFICATION_THEMES, PLATFORM_ALERT_KEYS, themesFor } from "@/lib/notificationSettingsThemes";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const rowKeys = NOTIFICATION_THEMES.flatMap((t) => t.rows.map((r) => r.key));

describe("notificationSettingsThemes", () => {
  it("chaque préférence apparaît une seule fois", () => {
    const all = [...rowKeys, ...NOTIFICATION_THEMES.flatMap((t) => (t.emailKey ? [t.emailKey] : [])), ...PLATFORM_ALERT_KEYS.map((a) => a.key)];
    expect(new Set(all).size).toBe(all.length);
  });
  it("les alertes de la plateforme ne sont pas dans les réglages personnels", () => {
    for (const a of PLATFORM_ALERT_KEYS) expect(rowKeys).not.toContain(a.key);
  });
  it("sans structure à gérer, aucune ligne de responsable", () => {
    const rows = themesFor(false).flatMap((t) => t.rows);
    expect(rows.some((r) => r.managersOnly)).toBe(false);
    expect(themesFor(true).flatMap((t) => t.rows)).toHaveLength(rowKeys.length);
  });
  it("chaque libellé existe en français et en anglais", () => {
    for (const dict of [fr, en] as Record<string, any>[]) {
      const n = dict.notifSettings;
      for (const th of NOTIFICATION_THEMES) {
        expect(n.theme[th.id]).toBeTruthy();
        for (const r of th.rows) expect(n.row[r.labelKey]).toBeTruthy();
      }
      for (const a of PLATFORM_ALERT_KEYS) expect(n.alert[a.labelKey]).toBeTruthy();
      for (const th of NOTIFICATION_THEMES) if (th.emailHintKey) expect(n[th.emailHintKey]).toBeTruthy();
    }
  });
  it("aucune ligne pour les pods, masqués partout (décision de PA du 2026-12-15)", () => {
    expect(rowKeys.some((k) => k.includes("pod"))).toBe(false);
  });
  it("les pistes ont leur thème, avec un e-mail regroupé", () => {
    const th = NOTIFICATION_THEMES.find((t) => t.id === "opportunities");
    expect(th?.rows.map((r) => r.key)).toEqual(["notify_opportunity_matches"]);
    expect(th?.emailKey).toBe("email_opportunity_matches");
    expect(th?.emailHintKey).toBe("dailyAtMost");
  });
  it("les textes des pistes existent sous notif.* dans les deux langues", () => {
    for (const dict of [fr, en] as Record<string, any>[]) {
      for (const k of ["opportunityLead", "opportunityLeadMany", "opportunityHelper", "opportunityHelperMany"]) {
        expect(dict.notif[k].title).toBeTruthy();
        expect(dict.notif[k].body).toBeTruthy();
      }
    }
  });
});
