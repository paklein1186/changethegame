import { useTranslation } from "react-i18next";
import { Bot } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useUserRoles } from "@/lib/admin";

/**
 * « Au nom de Pi, à reprendre » (PA, 28/12) : seulement pour les admins de la plateforme. La guilde est créée avec
 * leurs droits puis tenue pour Pi : elle reste hors de leur accueil et de leurs parcours jusqu'à sa revendication.
 */
export function HoldForPiSwitch({ checked, onCheckedChange, id = "hold-for-pi" }: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  id?: string;
}) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const { isAdmin } = useUserRoles(me.id || undefined);
  if (!isAdmin) return null;
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
      <div className="space-y-0.5">
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium"><Bot className="h-4 w-4 text-primary" />{t("stewardship.holdTitle")}</label>
        <p className="text-xs text-muted-foreground">{t("stewardship.holdHint")}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}
