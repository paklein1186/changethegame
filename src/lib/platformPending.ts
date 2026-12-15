/**
 * « À traiter » de la plateforme (accueil de l'administration) : une seule lecture, `platform_pending_actions()`,
 * SECURITY DEFINER réservée aux admins de la plateforme ; les répartitions contestées n'arrivent qu'aux superadmins.
 */
export type PlatformPendingItem = {
  kind: string;
  item_id: string;
  entity_id: string | null;
  title: string;
  detail: string | null;
  severity: string | null;
  created_at: string;
  link: string;
  total: number;
};

/** Ordre d'affichage : ce qui attend une décision d'abord, les nouvelles inscriptions pour finir. */
export const PENDING_KINDS = ["claim", "company_claim", "territory_steward", "coin_withdrawal", "report", "excerpt_report", "distribution_concern", "payment_failed", "idea", "new_user"] as const;
export type PendingKind = (typeof PENDING_KINDS)[number];

/**
 * Page qui liste toute la sorte, quand elle existe : les revendications et les demandes de stewardship des territoires
 * sans steward se décident ici ou sur la fiche, et aucun écran de la plateforme ne liste les paiements en échec (ils
 * appartiennent aux guildes, chaque ligne mène à la sienne). Les retraits de Coins se décident sur leur page, qui lance
 * aussi le virement : « À traiter » n'en montre que la personne et le statut, jamais le montant.
 */
export const PENDING_KIND_LINKS: Partial<Record<PendingKind, string>> = {
  coin_withdrawal: "/admin/economy/payments?tab=withdrawals",
  report: "/admin/content/reports",
  excerpt_report: "/admin/content/reports?tab=excerpts",
  distribution_concern: "/admin/economy/distribution-concerns",
  idea: "/admin/content/feature-suggestions",
  new_user: "/admin/community/users",
};

export type PendingGroup = { kind: PendingKind; total: number; items: PlatformPendingItem[] };

/** Regroupe les lignes par sorte, dans l'ordre d'affichage, sans les sortes vides ni inconnues. */
export function groupPending(rows: PlatformPendingItem[]): PendingGroup[] {
  return PENDING_KINDS.flatMap((kind) => {
    const items = rows.filter((r) => r.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return items.length ? [{ kind, total: Math.max(items[0].total ?? items.length, items.length), items }] : [];
  });
}

/** Les inscriptions récentes s'affichent mais n'attendent pas de décision. */
export const needsDecision = (kind: PendingKind) => kind !== "new_user";
