import { describe, expect, it } from "vitest";
import {
  entityFor, entityPath, initiativeWaiting, INITIATIVE_KINDS, KINDS_BY_DOOR, parsePendingInitiative, rankSimilar, searchWords,
} from "@/lib/initiativeStart";

const now = Date.parse("2026-12-11T12:00:00Z");
const raw = (o: Record<string, unknown>) => JSON.stringify({ kind: "project", name: "Ferme du Bout", pitch: "", savedAt: "2026-12-10T12:00:00Z", ...o });

describe("initiativeStart", () => {
  it("range un projet et une mission en quête, un réseau et un lieu en guilde, une structure en organisation", () => {
    expect(entityFor("project")).toBe("quest");
    expect(entityFor("mission")).toBe("quest");
    expect(entityFor("network")).toBe("guild");
    expect(entityFor("place")).toBe("guild");
    expect(entityFor("structure")).toBe("company");
    for (const kinds of Object.values(KINDS_BY_DOOR)) for (const k of kinds) expect(INITIATIVE_KINDS).toContain(k);
  });

  it("ne relit que ce qui a été tapé il y a moins de sept jours, nom compris", () => {
    expect(parsePendingInitiative(raw({}), now)?.name).toBe("Ferme du Bout");
    expect(parsePendingInitiative(raw({ savedAt: "2026-12-01T12:00:00Z" }), now)).toBeNull();
    expect(parsePendingInitiative(raw({ name: "  " }), now)).toBeNull();
    expect(parsePendingInitiative(raw({ kind: "guild" }), now)).toBeNull();
    expect(parsePendingInitiative("{pas du json", now)).toBeNull();
    expect(parsePendingInitiative(null, now)).toBeNull();
  });

  it("coupe le nom et la phrase trop longs, garde la fiche à revendiquer", () => {
    const p = parsePendingInitiative(raw({ name: "x".repeat(300), pitch: "y".repeat(400), claimGuildId: "g1" }), now)!;
    expect(p.name).toHaveLength(120);
    expect(p.pitch).toHaveLength(280);
    expect(p.claimGuildId).toBe("g1");
  });

  it("attend la création tant que la fiche n'existe pas, puis mène à sa page", () => {
    const p = parsePendingInitiative(raw({}), now);
    expect(initiativeWaiting(p)).toBe(true);
    const done = parsePendingInitiative(raw({ created: { entity: "guild", id: "g1" } }), now);
    expect(initiativeWaiting(done)).toBe(false);
    expect(entityPath({ entity: "guild", id: "g1" })).toBe("/guilds/g1");
    expect(entityPath({ entity: "company", id: "c1" })).toBe("/companies/c1");
    expect(entityPath({ entity: "quest", id: "q1" })).toBe("/quests/q1");
  });

  it("cherche par les mots qui comptent, sans accents ni formes juridiques", () => {
    expect(searchWords("La Ferme du Bout du Monde ASBL")).toEqual(["ferme", "bout", "monde"]);
    expect(searchWords("Écolieu")).toEqual(["ecolieu"]);
    expect(searchWords("de la")).toEqual([]);
  });

  it("montre d'abord les fiches qui partagent le plus de mots", () => {
    const rows = [
      { entity: "guild" as const, id: "1", name: "Ma ferme", claimable: true },
      { entity: "guild" as const, id: "2", name: "Ferme du bout du monde asbl", claimable: true },
      { entity: "quest" as const, id: "3", name: "Potager partagé", claimable: false },
      { entity: "quest" as const, id: "4", name: "Debout Citoyennes", claimable: false },
    ];
    expect(rankSimilar(rows, "Ferme du Bout").map((r) => r.id)).toEqual(["2"]);
    expect(rankSimilar(rows, "Ferme").map((r) => r.id)).toEqual(["2", "1"]);
    expect(rankSimilar(rows, "Zzqx projet test")).toEqual([]);
  });
});

describe("initiative reprise sans doublon", () => {
  const base = { kind: "place" as const, name: "Le Lieu", pitch: "", territoryId: null as string | null, territoryName: null as string | null };

  it("demande avant de créer quand « Continuer » date de plus d'une heure", async () => {
    const { initiativeNeedsConfirmation } = await import("@/lib/initiativeStart");
    const now = Date.now();
    expect(initiativeNeedsConfirmation({ ...base, savedAt: new Date(now - 5 * 60_000).toISOString() }, now)).toBe(false);
    expect(initiativeNeedsConfirmation({ ...base, savedAt: new Date(now - 2 * 3600_000).toISOString() }, now)).toBe(true);
    expect(initiativeNeedsConfirmation({ ...base, savedAt: new Date(now - 2 * 3600_000).toISOString(), created: { entity: "guild", id: "g" } }, now)).toBe(false);
  });

  it("relit la fiche déjà écrite", async () => {
    const { parsePendingInitiative } = await import("@/lib/initiativeStart");
    const raw = JSON.stringify({ ...base, savedAt: new Date().toISOString(), inserted: { entity: "guild", id: "g1" } });
    expect(parsePendingInitiative(raw)?.inserted).toEqual({ entity: "guild", id: "g1" });
    expect(parsePendingInitiative(JSON.stringify({ ...base, savedAt: new Date().toISOString(), inserted: { entity: "x", id: 1 } }))?.inserted).toBeNull();
  });

  it("« Réessayer » après l'échec de l'attache ne recrée pas la guilde", async () => {
    const { createInitiative } = await import("@/lib/initiativeStart");
    const inserts: string[] = [];
    let failMember = true;
    const client = {
      from: (table: string) => ({
        insert: () => {
          inserts.push(table);
          if (table === "guilds") return { select: () => ({ single: async () => ({ data: { id: "g1" }, error: null as unknown }) }) };
          if (table === "guild_members" && failMember) { failMember = false; return Promise.resolve({ error: { code: "42501", message: "refusé" } as unknown }); }
          return Promise.resolve({ error: null as unknown });
        },
      }),
    } as never;
    let saved: { entity: "guild" | "quest" | "company"; id: string } | null = null;
    const pending = { ...base, savedAt: new Date().toISOString() };
    await expect(createInitiative(client, "u1", pending, (i) => { saved = i; })).rejects.toBeTruthy();
    expect(saved).toEqual({ entity: "guild", id: "g1" });
    const done = await createInitiative(client, "u1", { ...pending, inserted: saved });
    expect(done).toEqual({ entity: "guild", id: "g1" });
    expect(inserts.filter((t) => t === "guilds")).toHaveLength(1);
  });
});
