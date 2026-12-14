import { describe, expect, it } from "vitest";
import { freshCount, newsLine, splitNews, type PiNews, type PiNewsItem } from "../piNews";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const item = (over: Partial<PiNewsItem>): PiNewsItem => ({
  kind: "matches_lead", n: 1, label: "Jardin partagé", detail: null, ref_id: "q1", at: "2026-12-13T10:00:00Z", fresh: true, ...over,
});

describe("piNews", () => {
  it("la pastille ne compte que les nouveautés connues", () => {
    const news: PiNews = { seen_at: "", has_assistant: false, items: [
      item({}), item({ kind: "skills_to_confirm", fresh: false }), item({ kind: "inconnu" as never }),
    ] };
    expect(freshCount(news)).toBe(1);
    expect(freshCount(null)).toBe(0);
  });

  it("une piste pour une seule quête mène à ses opportunités, plusieurs à la liste", () => {
    expect(newsLine(item({}), false, "me")?.action).toEqual({ type: "link", href: "/quests/q1?tab=explore#opportunites", labelKey: "piNews.seeLeads" });
    expect(newsLine(item({ n: 3 }), false, "me")).toMatchObject({ textKey: "piNews.matchesLeadMany", params: { n: 3 },
      action: { href: "/explore?tab=matchmaker" } });
    expect(newsLine(item({ kind: "matches_helper" }), false, "me")?.action).toMatchObject({ href: "/quests/q1" });
  });

  it("une veille en retard : relancer avec l'assistant s'il y en a un, sinon en brancher un", () => {
    const late = item({ kind: "watch_late", label: "Veille Yonne", fresh: false });
    expect(newsLine(late, true, "me")?.action.labelKey).toBe("piNews.relaunchWithAssistant");
    expect(newsLine(late, false, "me")?.action.labelKey).toBe("piNews.connectAssistant");
  });

  it("Pi reprend lui-même une analyse qui attend", () => {
    expect(newsLine(item({ kind: "analysis_pending", label: null, ref_id: null }), false, "me")?.action).toEqual({ type: "analyse", labelKey: "piNews.analyseNow" });
  });

  it("les compétences à confirmer mènent au profil de la personne", () => {
    expect(newsLine(item({ kind: "skills_to_confirm", n: 4, label: "Facilitation" }), false, "u1")).toMatchObject({
      textKey: "piNews.skillsToConfirmMany", action: { href: "/users/u1?tab=services" } });
  });

  it("les nouveautés d'abord, au plus six lignes", () => {
    const items = [
      ...Array.from({ length: 4 }, (_, k) => item({ kind: "watch_ran", ref_id: `w${k}`, fresh: true })),
      ...Array.from({ length: 4 }, (_, k) => item({ kind: "watch_late", ref_id: `l${k}`, fresh: false })),
    ];
    const { fresh, ongoing } = splitNews({ seen_at: "", has_assistant: true, items });
    expect(fresh).toHaveLength(4);
    expect(ongoing).toHaveLength(2);
  });

  it("chaque phrase et chaque bouton existent en français et en anglais", () => {
    const kinds: PiNewsItem["kind"][] = ["matches_lead", "matches_helper", "assistant_applied", "assistant_pending", "watch_ran",
      "watch_late", "analysis_pending", "skills_to_confirm", "needs_to_validate", "draft_to_resume"];
    for (const dict of [fr, en] as Record<string, any>[]) {
      for (const kind of kinds) for (const n of [1, 2]) for (const label of ["x", null]) for (const detail of ["note", null]) {
        const line = newsLine(item({ kind, n, label, detail }), n === 2, "me")!;
        const key = line.textKey.replace("piNews.", "");
        expect(dict.piNews[key] ?? dict.piNews[`${key}_one`], `${key}`).toBeTruthy();
        expect(dict.piNews[line.action.labelKey.replace("piNews.", "")]).toBeTruthy();
      }
      for (const k of ["territory", "interests", "photo", "linkedin", "name"]) expect(dict.piNews.ask[k]).toBeTruthy();
    }
  });
});
