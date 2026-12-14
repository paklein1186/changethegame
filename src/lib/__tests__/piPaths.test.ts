import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { buildPiPaths, type LeadRow } from "../piPaths";
import type { PendingAction } from "../pendingActions";
import type { Journey } from "../journeys";

const t = (key: string) => key;
const pending: PendingAction[] = [
  { kind: "assistant_proposal", context_type: "PROFILE", context_id: null, context_name: null, total: 3, first_id: "a" } as PendingAction,
];
const journey = { journey: "profile", context_type: "PROFILE", context_id: "me", context_name: null, ref_id: null, ref_name: null,
  steps: [{ key: "name", done: true }, { key: "territory", done: false }], started_at: "2026-12-01" } as unknown as Journey;
const lead = (over: Partial<LeadRow>): LeadRow => ({ direction: "help_for_you", quest_id: "q1", quest_title: "Jardin", need_label: "Animer",
  helper_name: "Atelier Bois", my_verdict: null, ...over });

describe("piPaths", () => {
  it("sans rien à faire, seules les pistes et Explorer restent", () => {
    expect(buildPiPaths({ t, userId: "me" }).map((p) => p.id)).toEqual(["leads", "explore"]);
  });

  it("dans l'ordre : ici, à traiter, parcours, pistes, explorer", () => {
    const ids = buildPiPaths({ t, userId: "me", context: { type: "quest", id: "q1" }, pending, journeys: [journey] }).map((p) => p.id);
    expect(ids).toEqual(["here", "pending", "journeys", "leads", "explore"]);
  });

  it("« Ici » seulement sur une quête ou une guilde", () => {
    expect(buildPiPaths({ t, userId: "me", context: { type: "territory", id: "t1" } })[0].id).toBe("leads");
    const guild = buildPiPaths({ t, userId: "me", context: { type: "guild", id: "g1" } })[0];
    expect(guild.actions.every((a) => a.kind === "prompt")).toBe(true);
  });

  it("l'étape suivante d'un parcours mène là où on la fait", () => {
    const j = buildPiPaths({ t, userId: "me", journeys: [journey] }).find((p) => p.id === "journeys")!;
    expect(j.actions[0]).toMatchObject({ kind: "navigate", label: "myJourneys.steps.profile.territory", route: "/me?tab=houses" });
  });

  it("une quête par piste, jamais une piste écartée, toujours « toutes mes pistes » en dernier", () => {
    const leads = buildPiPaths({ t, userId: "me", leads: [
      lead({}), lead({ need_label: "Autre besoin" }), lead({ quest_id: "q2", my_verdict: "not_relevant" }),
      lead({ direction: "you_can_help", quest_id: "q3", quest_title: "Ruche" }),
    ] }).find((p) => p.id === "leads")!;
    expect(leads.actions.map((a) => (a.kind === "navigate" ? a.route : ""))).toEqual([
      "/quests/q1?tab=explore#opportunites", "/quests/q3", "/explore?tab=matchmaker",
    ]);
  });

  it("aucune piste ne mène vers une page retirée", () => {
    const routes = buildPiPaths({ t, userId: "me" }).flatMap((p) => p.actions).flatMap((a) => (a.kind === "navigate" ? [a.route] : []));
    for (const gone of ["/jobs", "/me/xp", "/me/milestones"]) expect(routes).not.toContain(gone);
  });

  it("chaque libellé existe en français et en anglais", async () => {
    for (const [lng, dict] of [["fr", fr], ["en", en]] as const) {
      const i18n = i18next.createInstance();
      await i18n.init({ lng, resources: { [lng]: { translation: dict } }, interpolation: { escapeValue: false } });
      const paths = buildPiPaths({ t: i18n.t.bind(i18n) as never, userId: "me", context: { type: "quest", id: "q1" }, pending,
        journeys: [journey], leads: [lead({}), lead({ direction: "you_can_help", quest_id: "q3" })] });
      const guild = buildPiPaths({ t: i18n.t.bind(i18n) as never, userId: "me", context: { type: "guild", id: "g1" } });
      for (const p of [...paths, ...guild]) {
        expect(p.label).not.toMatch(/^piPaths\./);
        for (const a of p.actions) {
          expect(a.label, a.label).not.toMatch(/^(piPaths|homePending|myJourneys)\./);
          if (a.kind === "prompt") expect(a.prompt).not.toMatch(/^piPaths\./);
        }
      }
    }
  });
});
