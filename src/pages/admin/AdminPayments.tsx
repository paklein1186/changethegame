import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminCoinWithdrawals from "@/components/admin/AdminCoinWithdrawals";
import AdminEconomyPayments from "./AdminEconomyPayments";

/** Paiements et parts, et retraits de Coins (?tab=withdrawals, où mène « À traiter »), sur une page. */
export default function AdminPayments() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "shares", label: t("uiAdminLayout.tabShares"), element: <AdminEconomyPayments /> },
      { key: "withdrawals", label: t("uiAdminLayout.tabWithdrawals"), element: <AdminCoinWithdrawals /> },
    ]} />
  );
}
