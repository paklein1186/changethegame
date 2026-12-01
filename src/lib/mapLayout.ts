/**
 * Placement sans chevauchement des points d'une carte, en pixels écran (au zoom courant).
 *
 * Les points trop proches pour être distingués sont regroupés autour de leur centre et disposés en
 * anneaux concentriques : sur l'anneau k (rayon k × pas), au plus ⌊2πk⌋ points, si bien que deux points
 * sont toujours séparés d'au moins un pas (deux rayons + une marge). Les groupes qui se toucheraient une fois
 * étalés sont fusionnés, jusqu'à ce qu'aucun ne déborde sur un autre. En zoomant, les distances grandissent
 * et les groupes se séparent d'eux-mêmes.
 *
 * Au-delà de `maxSpread` points, un groupe ne s'étale plus : il devient une seule bulle avec un nombre
 * (`collapsed`). Sinon, à petite échelle, une rosace de cinquante points recouvrirait la moitié du monde et
 * la carte ne dirait plus où sont les choses. Exception : des points exactement superposés (fiches placées au
 * centre d'un même pays) sont toujours étalés, car aucun zoom ne pourrait les séparer.
 */

export interface LayoutPoint { key: string; x: number; y: number; r: number }
export interface LayoutGroup { x: number; y: number; keys: string[]; radius: number; collapsed: boolean }
export interface LayoutOptions { gap?: number; maxSpread?: number }
export interface Layout { pos: Map<string, [number, number]>; groups: LayoutGroup[] }

/** Rayon réservé au centre d'un groupe (le petit repère qui marque l'emplacement). */
export const HUB_RADIUS = 4;

/** Rayon d'une bulle de groupe replié : assez grande pour son nombre, sans grossir sans fin. */
export function bubbleRadius(count: number): number { return Math.min(26, 12 + 2.2 * String(count).length + Math.sqrt(count)); }

interface Cluster { members: LayoutPoint[]; x: number; y: number }

function ringCapacity(k: number): number { return Math.max(1, Math.floor(2 * Math.PI * k)); }

function ringsNeeded(n: number): number {
  let k = 0, placed = 0;
  while (placed < n) { k++; placed += ringCapacity(k); }
  return k;
}

/** Tous les membres au même endroit : zoomer ne les séparera jamais. */
function coincident(c: Cluster): boolean {
  const [first] = c.members;
  return c.members.every((m) => Math.hypot(m.x - first.x, m.y - first.y) < 1);
}

const collapses = (c: Cluster, maxSpread: number) => c.members.length > maxSpread && !coincident(c);

function footprint(c: Cluster, gap: number, maxSpread: number): number {
  const maxR = Math.max(...c.members.map((m) => m.r));
  if (c.members.length === 1) return maxR;
  if (collapses(c, maxSpread)) return bubbleRadius(c.members.length);
  const step = 2 * maxR + gap;
  return ringsNeeded(c.members.length) * step + maxR;
}

function centre(members: LayoutPoint[]): [number, number] {
  return [members.reduce((s, m) => s + m.x, 0) / members.length, members.reduce((s, m) => s + m.y, 0) / members.length];
}

export function spreadPoints(points: readonly LayoutPoint[], options: LayoutOptions | number = {}): Layout {
  const { gap = 3, maxSpread = Infinity } = typeof options === "number" ? { gap: options } : options;
  let clusters: Cluster[] = points.map((p) => ({ members: [p], x: p.x, y: p.y }));

  // Fusionne les groupes qui se chevauchent, jusqu'à stabilité (union-find à chaque passe).
  for (let pass = 0; pass < points.length; pass++) {
    const radius = clusters.map((c) => footprint(c, gap, maxSpread));
    const parent = clusters.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    let merged = false;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = Math.hypot(clusters[i].x - clusters[j].x, clusters[i].y - clusters[j].y);
        if (d < radius[i] + radius[j] + gap) {
          const a = find(i), b = find(j);
          if (a !== b) { parent[b] = a; merged = true; }
        }
      }
    }
    if (!merged) break;
    const byRoot = new Map<number, LayoutPoint[]>();
    clusters.forEach((c, i) => byRoot.set(find(i), [...(byRoot.get(find(i)) ?? []), ...c.members]));
    clusters = [...byRoot.values()].map((members) => { const [x, y] = centre(members); return { members, x, y }; });
  }

  const pos = new Map<string, [number, number]>();
  const groups: LayoutGroup[] = [];
  for (const c of clusters) {
    if (c.members.length === 1) { pos.set(c.members[0].key, [c.members[0].x, c.members[0].y]); continue; }
    if (collapses(c, maxSpread)) {
      // Groupe replié : ses membres sont tous au centre de la bulle (les traits y aboutissent).
      c.members.forEach((m) => pos.set(m.key, [c.x, c.y]));
      groups.push({ x: c.x, y: c.y, keys: c.members.map((m) => m.key), radius: footprint(c, gap, maxSpread), collapsed: true });
      continue;
    }
    const maxR = Math.max(...c.members.map((m) => m.r));
    const step = 2 * maxR + gap;
    // Ordre autour du centre selon la direction réelle de chaque point : le groupe garde le sens de la géographie.
    const ordered = [...c.members].sort((a, b) =>
      Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x) || a.key.localeCompare(b.key));
    let index = 0;
    for (let k = 1; index < ordered.length; k++) {
      const count = Math.min(ringCapacity(k), ordered.length - index);
      for (let s = 0; s < count; s++, index++) {
        const angle = (2 * Math.PI * s) / count - Math.PI / 2;
        pos.set(ordered[index].key, [c.x + k * step * Math.cos(angle), c.y + k * step * Math.sin(angle)]);
      }
    }
    groups.push({ x: c.x, y: c.y, keys: ordered.map((m) => m.key), radius: footprint(c, gap, maxSpread), collapsed: false });
  }
  return { pos, groups };
}
