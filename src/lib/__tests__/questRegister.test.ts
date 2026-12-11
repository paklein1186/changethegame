import { describe, expect, it } from "vitest";
import { effectiveRegisterLevel, endOfDayIso, parseHours, registerExpired, registerLevelOf, taskActions } from "../questRegister";

describe("registre d'une quête", () => {
  it("lit le niveau, et traite une participation d'avant le registre comme la base", () => {
    expect(registerLevelOf({ access_level: "contributeur" })).toBe("contributeur");
    expect(registerLevelOf({ access_level: null, role: "COLLABORATOR" })).toBe("legacy");
    expect(effectiveRegisterLevel({ access_level: null, role: "COLLABORATOR" })).toBe("equipe");
    expect(effectiveRegisterLevel({ access_level: null, role: "owner" })).toBe("lead");
    // Un niveau explicite l'emporte sur le rôle (le registre est maître).
    expect(effectiveRegisterLevel({ access_level: "suivi", role: "OWNER" })).toBe("suivi");
  });

  it("une date de fin passée n'ouvre plus rien ; un jour de fin est inclus", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(registerExpired(null, now)).toBe(false);
    expect(registerExpired("2026-12-03T23:59:59Z", now)).toBe(true);
    expect(registerExpired("2026-12-05T00:00:00Z", now)).toBe(false);
    expect(endOfDayIso("")).toBeNull();
    expect(new Date(endOfDayIso("2027-01-31")!).getDate()).toBe(31);
  });
});

describe("tâches internes ou ouvertes", () => {
  const ouverte = { visibility: "ouverte", status: "TODO", assignee_user_ids: [] as string[] };

  it("une tâche ouverte se prend, une fois, tant qu'elle n'est ni finie ni dans une quête close", () => {
    expect(taskActions(ouverte, "u1").canTake).toBe(true);
    expect(taskActions(ouverte, null).canTake).toBe(false);
    expect(taskActions({ ...ouverte, assignee_user_ids: ["u1"] }, "u1").canTake).toBe(false);
    expect(taskActions({ ...ouverte, status: "DONE" }, "u1").canTake).toBe(false);
    expect(taskActions(ouverte, "u1", { questClosed: true }).canTake).toBe(false);
    expect(taskActions({ ...ouverte, visibility: "interne" }, "u1").canTake).toBe(false);
    expect(taskActions({ ...ouverte, visibility: null }, "u1").canTake).toBe(false);
  });

  it("on déclare des heures sur une tâche qui nous est assignée", () => {
    expect(taskActions({ ...ouverte, assignee_user_ids: ["u1"] }, "u1").canLogHours).toBe(true);
    expect(taskActions(ouverte, "u1").canLogHours).toBe(false);
  });

  it("heures : plus de 0, 24 au plus, virgule acceptée, au quart d'heure", () => {
    expect(parseHours("2,5")).toBe(2.5);
    expect(parseHours("1.1")).toBe(1);
    expect(parseHours("0")).toBeNull();
    expect(parseHours("25")).toBeNull();
    expect(parseHours("abc")).toBeNull();
  });
});
