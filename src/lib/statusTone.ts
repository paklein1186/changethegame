/**
 * Une seule correspondance statut → ton → couleur pour tout le site (audit design du 26/12) : huit écrans avaient
 * chacun leur table, en couleurs Tailwind écrites en dur et souvent sans variante sombre.
 */
export type StatusTone = "neutral" | "info" | "warning" | "success" | "danger";

const TONES: Record<string, StatusTone> = {
  // en attente d'une réponse
  PENDING: "warning", REQUESTED: "warning", PENDING_PAYMENT: "warning", PROPOSED: "warning", ACTIVE_NEED: "warning",
  // engagé, en cours
  ACCEPTED: "info", CONFIRMED: "info", IN_PROGRESS: "info", OPEN: "info", ACTIVE: "info",
  // terminé, réussi
  COMPLETED: "success", DONE: "success", MET: "success", APPROVED: "success", PAID: "success",
  // refusé, en échec
  DECLINED: "danger", REJECTED: "danger", FAILED: "danger", DISPUTED: "danger",
  // sorti du jeu
  CANCELLED: "neutral", WITHDRAWN: "neutral", BACKLOG: "neutral", TODO: "neutral", DRAFT: "neutral", EXPIRED: "neutral",
};

export function statusTone(status: string | null | undefined): StatusTone {
  return TONES[(status ?? "").toUpperCase()] ?? "neutral";
}

/** Classes d'un badge d'état, à partir des jetons du thème (lisibles en clair comme en sombre). */
export const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground border-transparent",
  info: "bg-primary/10 text-primary border-primary/20",
  warning: "bg-warning/15 text-warning-foreground border-warning/30",
  success: "bg-success/15 text-success-foreground border-success/30",
  danger: "bg-destructive/10 text-destructive border-destructive/30",
};

export function toneClass(statusOrTone: string | null | undefined): string {
  const s = statusOrTone ?? "";
  return s in TONE_CLASS ? TONE_CLASS[s as StatusTone] : TONE_CLASS[statusTone(s)];
}
