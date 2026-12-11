import { describe, expect, it } from "vitest";
import { unconfirmedStatus, withLocalStatus } from "@/lib/subtaskStatus";

const server = [
  { id: "a", status: "BACKLOG" },
  { id: "b", status: "DONE" },
  { id: "c", status: "TODO" },
];

describe("sous-tâches cochées de suite", () => {
  it("une relecture partie avant l'écriture ne fait pas réapparaître la tâche cochée", () => {
    const local = new Map([["a", "DONE"]]);
    expect(withLocalStatus(server, local).map((s) => s.status)).toEqual(["DONE", "DONE", "TODO"]);
  });

  it("le statut local est oublié une fois confirmé par la base, gardé sinon", () => {
    const local = new Map([["a", "DONE"], ["b", "DONE"]]);
    expect([...unconfirmedStatus(server, local).keys()]).toEqual(["a"]);
  });

  it("sans statut local, la liste de la base est rendue telle quelle", () => {
    expect(withLocalStatus(server, new Map())).toBe(server);
  });
});
