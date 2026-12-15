import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminCommissionSettings from "@/components/admin/AdminCommissionSettings";
import AdminEconomyCommissions from "./AdminEconomyCommissions";

/** Commission de la plateforme : le réglage appliqué aux paiements (et son simulateur), puis le barème des paliers. */
export default function AdminCommissions() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "settings", label: t("uiAdminLayout.tabCommissionSettings"), element: <AdminCommissionSettings /> },
      { key: "rules", label: t("uiAdminLayout.tabCommissionRules"), element: <AdminEconomyCommissions /> },
    ]} />
  );
}
