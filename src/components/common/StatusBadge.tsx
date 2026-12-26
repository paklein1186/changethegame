import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toneClass } from "@/lib/statusTone";

/** Badge d'état partagé : couleur par ton (statusTone) et libellé traduit (`status.<STATUT>`), jamais la valeur brute. */
export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const { t } = useTranslation();
  const text = label ?? t(`status.${status}`, { defaultValue: status.toLowerCase().replace(/_/g, " ") });
  return <Badge variant="outline" className={cn("font-medium", toneClass(status), className)}>{text}</Badge>;
}
