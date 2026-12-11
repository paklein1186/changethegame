import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminEconomyNotifications from "./AdminEconomyNotifications";
import AdminEconomyEmails from "./AdminEconomyEmails";
import AdminEmailTemplates from "./AdminEmailTemplates";

/** Notifications et e-mails : suivi des notifications, e-mails et résumés, modèles d'e-mails (superadmins). */
export default function AdminCommunications() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "notifications", label: t("uiAdminLayout.tabNotifications"), element: <AdminEconomyNotifications /> },
      { key: "emails", label: t("uiAdminLayout.tabEmails"), element: <AdminEconomyEmails /> },
      { key: "templates", label: t("uiAdminLayout.tabTemplates"), element: <AdminEmailTemplates />, superadminOnly: true },
    ]} />
  );
}
