import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminCommunityUsers from "./AdminCommunityUsers";
import AdminSystemRoles from "./AdminSystemRoles";

/** Personnes et rôles : la liste des comptes, et pour les superadmins les rôles, XP et indice de contribution. */
export default function AdminPeople() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "people", label: t("uiAdminLayout.tabPeople"), element: <AdminCommunityUsers /> },
      { key: "roles", label: t("uiAdminLayout.tabRoles"), element: <AdminSystemRoles />, superadminOnly: true },
    ]} />
  );
}
