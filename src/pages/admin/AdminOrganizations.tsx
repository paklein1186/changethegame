import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminCommunityCompanies from "./AdminCommunityCompanies";
import AdminCompanyDuplicates from "./AdminCompanyDuplicates";

/** Organisations : la liste, puis les doublons à fusionner (?tab=duplicates). */
export default function AdminOrganizations() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "list", label: t("uiAdminLayout.tabOrganizations"), element: <AdminCommunityCompanies /> },
      { key: "duplicates", label: t("uiAdminLayout.tabDuplicates"), element: <AdminCompanyDuplicates /> },
    ]} />
  );
}
