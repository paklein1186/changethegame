import { describe, expect, it } from "vitest";
import {
  TERRITORY_GAME_EVENTS,
  sessionsForEvent,
  shareOfVisits,
  summarizeTerritoryGameFunnel,
  territoryGameEventLabel,
  territoryGameEventLabelKey,
  type TerritoryGameFunnelRow,
} from "./territoryGameAdmin";

const rows: TerritoryGameFunnelRow[] = [
  { event: "visit", detail: null, sessions: 32 },
  { event: "start", detail: null, sessions: 3 },
  { event: "quick_start", detail: null, sessions: 4 },
  { event: "step", detail: "a1", sessions: 5 },
  { event: "step", detail: "a2", sessions: 1 },
  { event: "end", detail: "D", sessions: 1 },
  { event: "platform_member", detail: null, sessions: 0 },
];

describe("mesures du jeu découverte", () => {
  it("somme les précisions d'un même événement", () => {
    expect(sessionsForEvent(rows, "step")).toBe(6);
  });

  it("résume l'entonnoir en quatre chiffres", () => {
    expect(summarizeTerritoryGameFunnel(rows)).toEqual({ visits: 32, started: 7, finished: 1, members: 0 });
  });

  it("ne divise jamais par zéro", () => {
    expect(shareOfVisits(3, 0)).toBe(0);
    expect(shareOfVisits(7, 32)).toBe(22);
  });

  it("donne un nom à chaque événement mesuré", () => {
    const translate = (key: string) => (key.endsWith("visit") ? "Ouverture du jeu" : key);
    expect(territoryGameEventLabel("visit", translate)).toBe("Ouverture du jeu");
    expect(territoryGameEventLabel("quick_start", translate)).toBe("quick_start");
    expect(territoryGameEventLabel("event_inconnu", translate)).toBe("event_inconnu");
    expect(territoryGameEventLabelKey("end")).toBe("uiAdminTerritoryGame.event.end");
    expect(TERRITORY_GAME_EVENTS).toContain("platform_member");
  });
});
