import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminEconomyTreasury from "./AdminEconomyTreasury";
import AdminEconomyCTG from "./AdminEconomyCTG";

/** Trésorerie et $CTG, sur une page. */
export default function AdminTreasuryCtg() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "treasury", label: t("uiAdminLayout.tabTreasury"), element: <AdminEconomyTreasury /> },
      { key: "ctg", label: t("uiAdminLayout.tabCtg"), element: <AdminEconomyCTG /> },
    ]} />
  );
}
