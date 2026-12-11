import { useTranslation } from "react-i18next";
import { BellRing } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useNotificationPreferences, type NotificationPreferencesRow } from "@/hooks/useNotificationPreferences";
import { PLATFORM_ALERT_KEYS } from "@/lib/notificationSettingsThemes";

/**
 * Alertes de la plateforme reçues par l'admin connecté (inscriptions, bugs, abus, paiements, erreurs) : rangées dans
 * le super admin plutôt qu'au milieu des réglages personnels (lot 4 de l'audit du 11/12). La base les respecte
 * (`notify_platform_admins`, `alert_admins_new_user`).
 */
export function PlatformAlertPrefs() {
  const { t } = useTranslation();
  const { prefs, updatePrefs } = useNotificationPreferences();
  return (
    <section className="max-w-xl space-y-3">
      <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
        <BellRing className="h-6 w-6 text-primary" />{t("notifSettings.alertsTitle")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("notifSettings.alertsHint")}</p>
      <div className="divide-y divide-border rounded-xl border border-border bg-card px-4">
        {PLATFORM_ALERT_KEYS.map((a) => (
          <label key={a.key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <span>{t(`notifSettings.alert.${a.labelKey}`)}</span>
            <Switch checked={prefs[a.key] !== false} onCheckedChange={(v) => updatePrefs({ [a.key]: v } as Partial<NotificationPreferencesRow>)} />
          </label>
        ))}
      </div>
    </section>
  );
}
