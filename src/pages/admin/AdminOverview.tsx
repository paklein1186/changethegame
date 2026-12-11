import { useTranslation } from "react-i18next";
import { BarChart3 } from "lucide-react";
import { AnalyticsTab } from "./tabs/AnalyticsTab";
import { PlatformPendingActions } from "@/components/admin/PlatformPendingActions";

/**
 * Accueil de l'administration (lot 2 de l'audit du 11/12) : « À traiter » d'abord, les chiffres ensuite.
 * La démo FEVE est passée dans Système › Mode superadmin.
 */
export default function AdminOverview() {
  const { t } = useTranslation();
  return (
    <div className="space-y-10">
      <PlatformPendingActions />
      <section aria-labelledby="admin-figures-title" className="space-y-3">
        <h2 id="admin-figures-title" className="flex items-center gap-2 font-display text-lg font-semibold">
          <BarChart3 className="h-5 w-5 text-primary" />{t("uiAdminOverview.keyFigures")}
        </h2>
        <AnalyticsTab />
      </section>
    </div>
  );
}
