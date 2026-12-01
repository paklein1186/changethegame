import { describe, expect, it } from "vitest";
import { HUB_RADIUS, spreadPoints, type LayoutPoint } from "../mapLayout";

const overlaps = (points: LayoutPoint[], gap: number) => {
  const { pos, groups } = spreadPoints(points, gap);
  const bad: string[] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const [ax, ay] = pos.get(points[i].key)!;
      const [bx, by] = pos.get(points[j].key)!;
      if (Math.hypot(ax - bx, ay - by) < points[i].r + points[j].r + gap - 1e-6) bad.push(`${points[i].key}/${points[j].key}`);
    }
    // Aucun point ne recouvre le repère central d'un groupe.
    const [px, py] = pos.get(points[i].key)!;
    for (const g of groups) if (Math.hypot(px - g.x, py - g.y) < points[i].r + HUB_RADIUS) bad.push(`${points[i].key}/centre`);
  }
  return bad;
};

// Générateur déterministe : les tests ne dépendent pas du hasard.
function points(n: number, spread: number, seed: number): LayoutPoint[] {
  let s = seed;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: n }, (_, i) => ({ key: `p${i}`, x: rnd() * spread, y: rnd() * spread, r: i % 3 ? 7 : 9 }));
}

describe("spreadPoints", () => {
  it("laisse en place des points déjà séparés", () => {
    const pts = [{ key: "a", x: 0, y: 0, r: 7 }, { key: "b", x: 100, y: 0, r: 7 }];
    const { pos, groups } = spreadPoints(pts);
    expect(pos.get("a")).toEqual([0, 0]);
    expect(pos.get("b")).toEqual([100, 0]);
    expect(groups).toHaveLength(0);
  });

  it("sépare les points au même endroit autour d'un centre", () => {
    const pts = Array.from({ length: 9 }, (_, i) => ({ key: `s${i}`, x: 50, y: 50, r: 9 }));
    expect(overlaps(pts, 3)).toEqual([]);
    const { groups } = spreadPoints(pts, 3);
    expect(groups).toHaveLength(1);
    expect(groups[0].keys).toHaveLength(9);
  });

  it("ne laisse aucun chevauchement, même dense ou très dense", () => {
    for (const [n, spread, seed] of [[20, 60, 1], [80, 200, 2], [150, 400, 3], [40, 10, 4], [200, 1500, 5]] as const) {
      expect(overlaps(points(n, spread, seed), 3)).toEqual([]);
    }
  });

  it("garde chaque point dans son groupe le plus proche de sa direction réelle", () => {
    const { pos } = spreadPoints([{ key: "est", x: 12, y: 0, r: 7 }, { key: "ouest", x: -12, y: 0, r: 7 }]);
    expect(pos.get("est")![0]).toBeGreaterThan(pos.get("ouest")![0]);
  });
});
