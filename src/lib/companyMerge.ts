/**
 * Fusion des organisations en double (Admin › Organisations › Doublons). La base trouve les groupes
 * (`admin_company_duplicates`) et fusionne (`admin_merge_companies`, admins de la plateforme seulement, refusée s'il y a
 * de l'argent ou des sièges) ; ce fichier range les lignes en groupes, choisit la fiche gardée par défaut et résume les
 * comptes rendus par la fusion.
 */

export type DuplicateCompanyRow = {
  group_key: string;
  reason: "name" | "site" | string;
  id: string;
  name: string;
  created_at: string;
  logo_url: string | null;
  website_url: string | null;
  member_count: number;
  topic_count: number;
  has_money_refs: boolean;
  money_ref: string | null;
};

export type DuplicateGroup = { key: string; reason: string; companies: DuplicateCompanyRow[] };

/** Les lignes de la base (déjà triées par groupe puis date) en groupes, dans l'ordre reçu. */
export function groupDuplicates(rows: DuplicateCompanyRow[]): DuplicateGroup[] {
  const groups = new Map<string, DuplicateGroup>();
  for (const row of rows) {
    const g = groups.get(row.group_key) ?? { key: row.group_key, reason: row.reason, companies: [] };
    g.companies.push(row);
    groups.set(row.group_key, g);
  }
  return [...groups.values()].filter((g) => g.companies.length > 1);
}

/** Fiche gardée par défaut : celle qui a le plus de membres, puis la plus ancienne (puis l'id, pour rester stable). */
export function defaultKeepId(companies: Pick<DuplicateCompanyRow, "id" | "created_at" | "member_count">[]): string | null {
  const sorted = [...companies].sort((a, b) =>
    (b.member_count ?? 0) - (a.member_count ?? 0)
    || Date.parse(a.created_at) - Date.parse(b.created_at)
    || a.id.localeCompare(b.id));
  return sorted[0]?.id ?? null;
}

/** Les fiches qui empêchent la fusion : une seule ayant de l'argent ou des sièges suffit, à traiter à la main. */
export function blockingCompanies(companies: DuplicateCompanyRow[], keepId: string | null): DuplicateCompanyRow[] {
  return companies.filter((c) => c.id !== keepId && c.has_money_refs);
}

type MoveCount = { moved?: number; removed?: number; left?: number };
export type MergeResult = { kept: string; dropped: string[]; counts: Record<string, Record<string, MoveCount | number>> };

/** Total des références déplacées, retirées (doublons) et laissées, et les tables qui ont le plus bougé. */
export function summarizeMerge(result: MergeResult, top = 4) {
  const perTable = new Map<string, number>();
  let moved = 0;
  let removed = 0;
  let left = 0;
  for (const counts of Object.values(result.counts ?? {})) {
    for (const [table, value] of Object.entries(counts ?? {})) {
      if (typeof value === "number") {
        removed += value;
        continue;
      }
      moved += value.moved ?? 0;
      removed += value.removed ?? 0;
      left += value.left ?? 0;
      if (value.moved) perTable.set(table, (perTable.get(table) ?? 0) + value.moved);
    }
  }
  const tables = [...perTable.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top);
  return { moved, removed, left, tables };
}
