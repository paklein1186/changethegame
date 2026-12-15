// Séquestres en crédits des quêtes, côté administration (migration 20270119230000, lecture seule).
// admin_quest_credit_escrows() rend, pour chaque quête au séquestre non vide, la part adossée à des débits inscrits et
// la part qui ne l'est pas ; ni financeur ni montant par personne.

export type AdminQuestCreditEscrow = {
  quest_id: string;
  title: string;
  status: string;
  closed_at: string | null;
  is_deleted: boolean;
  escrow_credits: number;
  backed: number;
  unbacked: number;
  /** pending, distributed, returned, auto_returned, ou null si la quête n'a pas été close depuis le 2026-12-15. */
  remainder_status: string | null;
  remainder_deadline: string | null;
};

const int = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

export function normalizeEscrowRow(raw: Record<string, unknown>): AdminQuestCreditEscrow {
  return {
    quest_id: String(raw.quest_id),
    title: str(raw.title) ?? "—",
    status: String(raw.status ?? ""),
    closed_at: str(raw.closed_at),
    is_deleted: raw.is_deleted === true,
    escrow_credits: int(raw.escrow_credits),
    backed: int(raw.backed),
    unbacked: int(raw.unbacked),
    remainder_status: str(raw.remainder_status),
    remainder_deadline: str(raw.remainder_deadline),
  };
}

/** Totaux affichés au-dessus de la liste. */
export function escrowTotals(rows: AdminQuestCreditEscrow[]) {
  return rows.reduce(
    (acc, r) => ({
      quests: acc.quests + 1,
      escrow: acc.escrow + r.escrow_credits,
      backed: acc.backed + r.backed,
      unbacked: acc.unbacked + r.unbacked,
    }),
    { quests: 0, escrow: 0, backed: 0, unbacked: 0 },
  );
}
