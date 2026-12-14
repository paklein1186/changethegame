import { describe, expect, it } from "vitest";
import { guildResources, liveQuests } from "@/lib/guildQuestResources";
import type { QuestResource } from "@/lib/questResources";

const r = (p: Partial<QuestResource>): QuestResource => ({
  id: "r", quest_id: "q1", kind: "lieu", title: "Salle", description: null, offered_by: null, capability_id: null,
  source: "projet", created_at: "2026-12-10T10:00:00Z", ...p,
});

describe("ressources des quêtes d'une guilde", () => {
  it("garde les quêtes en cours", () => {
    expect(liveQuests([{ id: "a", status: "OPEN" }, { id: "b", status: "COMPLETED" }, { id: "c", status: null }]).map((q) => q.id)).toEqual(["a", "c"]);
  });

  it("met les ressources des projets d'abord, ignore les quêtes absentes et les doublons", () => {
    const rows = [
      r({ id: "m", offered_by: "u1", title: "Menuiserie", kind: "savoir_faire", created_at: "2026-12-12T10:00:00Z" }),
      r({ id: "p", title: "Salle" }),
      r({ id: "p2", title: " salle ", created_at: "2026-12-09T10:00:00Z" }),
      r({ id: "x", quest_id: "autre", title: "Camion" }),
    ];
    const out = guildResources(rows, [{ id: "q1", title: "Jardin-école" }]);
    expect(out.map((x) => x.id)).toEqual(["p", "m"]);
    expect(out[0].questTitle).toBe("Jardin-école");
  });
});
