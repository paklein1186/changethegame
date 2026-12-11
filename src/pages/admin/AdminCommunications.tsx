import { useTranslation } from "react-i18next";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import AdminEconomyNotifications from "./AdminEconomyNotifications";
import AdminEconomyEmails from "./AdminEconomyEmails";
import AdminEmailTemplates from "./AdminEmailTemplates";
import { PlatformAlertPrefs } from "@/components/admin/PlatformAlertPrefs";

/** Notifications et e-mails : suivi, e-mails et résumés, mes alertes de la plateforme, modèles d'e-mails (superadmins). */
export default function AdminCommunications() {
  const { t } = useTranslation();
  return (
    <AdminTabbedPage tabs={[
      { key: "notifications", label: t("uiAdminLayout.tabNotifications"), element: <AdminEconomyNotifications /> },
      { key: "emails", label: t("uiAdminLayout.tabEmails"), element: <AdminEconomyEmails /> },
      { key: "alerts", label: t("uiAdminLayout.tabAlerts"), element: <PlatformAlertPrefs /> },
      { key: "templates", label: t("uiAdminLayout.tabTemplates"), element: <AdminEmailTemplates />, superadminOnly: true },
    ]} />
  );
}
