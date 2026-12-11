import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminContentReports from "./AdminContentReports";
import AdminExcerptReports from "./AdminExcerptReports";

/** Signalements et extraits signalés, sur une page. */
export default function AdminModeration() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "reports", label: t("uiAdminLayout.tabReports"), element: <AdminContentReports /> },
      { key: "excerpts", label: t("uiAdminLayout.tabExcerpts"), element: <AdminExcerptReports /> },
    ]} />
  );
}
