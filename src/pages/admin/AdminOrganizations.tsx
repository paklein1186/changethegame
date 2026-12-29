import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminCommunityCompanies from "./AdminCommunityCompanies";
import AdminCompanyDuplicates from "./AdminCompanyDuplicates";
import { CompanyStewardshipAdmin } from "@/components/admin/CompanyStewardshipAdmin";

/** Organisations : la liste, les doublons à fusionner (?tab=duplicates), les fiches que je tiens pour Pi (?tab=intendance). */
export default function AdminOrganizations() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "list", label: t("uiAdminLayout.tabOrganizations"), element: <AdminCommunityCompanies /> },
      { key: "duplicates", label: t("uiAdminLayout.tabDuplicates"), element: <AdminCompanyDuplicates /> },
      { key: "intendance", label: t("stewardship.tab"), element: <CompanyStewardshipAdmin /> },
    ]} />
  );
}
