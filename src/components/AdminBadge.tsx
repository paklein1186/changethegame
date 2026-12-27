import { useTranslation } from "react-i18next";
import { Shield, Crown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useUserRoles } from "@/lib/admin";

interface AdminBadgeProps {
  /** Pass the user's auth uid (not email) */
  userId?: string;
  /** @deprecated — use userId instead */
  email?: string;
  className?: string;
}

/**
 * Renders a "Superadmin" or "Admin" badge based on the user's DB roles.
 * Shows nothing for non-admins.
 */
export function AdminBadge({ userId, className }: AdminBadgeProps) {
  const { t } = useTranslation();
  const { isAdmin, isSuperAdmin } = useUserRoles(userId);

  if (!isAdmin) return null;

  if (isSuperAdmin) {
    return (
      <Badge
        variant="outline"
        className={`text-[11px] px-1.5 py-0 font-semibold border-warning/40 text-warning-foreground bg-warning/10 gap-0.5 ${className ?? ""}`}
      >
        <Crown className="h-2.5 w-2.5" />
        {t("uiAdminBadge.superadmin")}
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className={`text-[11px] px-1.5 py-0 font-semibold border-primary/40 text-primary bg-primary/10 gap-0.5 ${className ?? ""}`}
    >
      <Shield className="h-2.5 w-2.5" />
      {t("uiAdminBadge.admin")}
    </Badge>
  );
}
