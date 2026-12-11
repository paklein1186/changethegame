import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminContentTerritoryCovers from "./AdminContentTerritoryCovers";
import AdminSystemHouses from "./AdminSystemHouses";

/** Territoires, bannières et sujets : les bannières pour les admins, sujets et territoires pour les superadmins. */
export default function AdminTerritoriesTopics() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "covers", label: t("uiAdminLayout.tabCovers"), element: <AdminContentTerritoryCovers /> },
      { key: "topics", label: t("uiAdminLayout.tabTopics"), element: <AdminSystemHouses />, superadminOnly: true },
    ]} />
  );
}
