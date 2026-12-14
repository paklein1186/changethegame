import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Bell, Mail, Rss, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useNotificationPreferences, type NotificationPreferencesRow } from "@/hooks/useNotificationPreferences";
import { getPushPermissionState, requestPushPermission } from "@/hooks/useNotifications";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { themesFor } from "@/lib/notificationSettingsThemes";

type PrefKey = keyof NotificationPreferencesRow;

/** Prochain envoi de la synthèse (lundi, ou lundi et jeudi), dans la langue de l'écran. */
function nextDigestDate(frequency: string, language: string, now = new Date()): string | null {
  if (frequency === "never") return null;
  const day = now.getUTCDay();
  const toMon = (1 - day + 7) % 7 || 7;
  const toThu = (4 - day + 7) % 7 || 7;
  const next = new Date(now);
  next.setUTCDate(now.getUTCDate() + (frequency === "weekly" ? toMon : Math.min(toMon, toThu)));
  return next.toLocaleDateString(language, { weekday: "long", day: "numeric", month: "long" });
}

function Block({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h3 className="flex items-center gap-2 font-display text-base font-semibold">{icon}{title}</h3>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * Réglages des notifications (lot 4 de l'audit du 11/12) : les deux canaux, puis un tableau par thème avec une
 * colonne « dans l'application » et une colonne « par e-mail » (immédiat quand il existe, sinon la synthèse),
 * la synthèse et les notifications du navigateur. Chaque interrupteur s'enregistre aussitôt.
 */
export function NotificationSettingsPanel() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { session } = useAuth();
  const uid = session?.user?.id;
  const { prefs, updatePrefs } = useNotificationPreferences();
  const [pushPermission, setPushPermission] = useState<NotificationPermission | "unsupported">(getPushPermissionState());

  // Lignes des responsables : seulement pour qui gère une guilde, un pod ou une organisation.
  const { data: isManager = false } = useQuery({
    queryKey: ["is-unit-admin", uid],
    enabled: !!uid,
    queryFn: async () => {
      const [gm, pm, cm] = await Promise.all([
        supabase.from("guild_members").select("id").eq("user_id", uid!).eq("role", "ADMIN").limit(1),
        supabase.from("pod_members").select("id").eq("user_id", uid!).eq("role", "HOST").limit(1),
        supabase.from("company_members").select("id").eq("user_id", uid!).eq("role", "admin").limit(1),
      ]);
      return (gm.data?.length ?? 0) > 0 || (pm.data?.length ?? 0) > 0 || (cm.data?.length ?? 0) > 0;
    },
    staleTime: 60_000,
  });

  const { data: unread = 0 } = useQuery({
    queryKey: ["unread-notif-count", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", uid!).eq("is_read", false);
      return count ?? 0;
    },
    staleTime: 60_000,
  });

  const on = (key: PrefKey) => prefs[key] !== false;
  const set = (key: PrefKey, value: boolean) => updatePrefs({ [key]: value } as Partial<NotificationPreferencesRow>);
  const inApp = on("channel_in_app_enabled");
  const email = on("channel_email_enabled");
  const frequency = (prefs.digest_frequency as string) || "twice_weekly";
  const nextDigest = nextDigestDate(frequency, i18n.language);

  const togglePush = async (enabled: boolean) => {
    if (enabled) {
      const granted = await requestPushPermission();
      if (!granted) {
        toast({ title: t("notifSettings.pushBlocked"), description: t("notifSettings.pushBlockedHint"), variant: "destructive" });
        return;
      }
      setPushPermission("granted");
    }
    set("push_enabled", enabled);
  };

  return (
    <div className="space-y-6">
      <Block icon={<Bell className="h-5 w-5 text-primary" />} title={t("notifSettings.channels")} hint={t("notifSettings.channelsHint")}>
        <div className="divide-y divide-border">
          <label className="flex items-center justify-between gap-4 py-2 text-sm">
            <span>{t("notifSettings.inApp")}</span>
            <Switch checked={inApp} onCheckedChange={(v) => set("channel_in_app_enabled", v)} />
          </label>
          <label className="flex items-center justify-between gap-4 py-2 text-sm">
            <span>{t("notifSettings.byEmail")}</span>
            <Switch checked={email} onCheckedChange={(v) => set("channel_email_enabled", v)} />
          </label>
        </div>
      </Block>

      <div className="space-y-4">
        {themesFor(isManager).map((theme) => (
          <section key={theme.id} className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby={`notif-theme-${theme.id}`}>
            <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1">
              <h3 id={`notif-theme-${theme.id}`} className="font-display text-base font-semibold">{t(`notifSettings.theme.${theme.id}`)}</h3>
              <span className="w-20 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t("notifSettings.colApp")}</span>
              <span className="w-20 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t("notifSettings.colEmail")}</span>
              {theme.rows.map((row, i) => (
                <div key={row.key} className="contents">
                  <span className="py-1.5 text-sm">{t(`notifSettings.row.${row.labelKey}`)}</span>
                  <span className="flex w-20 justify-center">
                    <Switch checked={on(row.key)} disabled={!inApp} onCheckedChange={(v) => set(row.key, v)} aria-label={`${t(`notifSettings.row.${row.labelKey}`)} — ${t("notifSettings.colApp")}`} />
                  </span>
                  {i === 0 && (
                    <span className="flex w-20 flex-col items-center justify-center gap-1 self-stretch border-l border-border pl-3 text-center" style={{ gridRow: `span ${theme.rows.length}` }}>
                      {theme.emailKey ? (
                        <>
                          <Switch checked={on(theme.emailKey)} disabled={!email} onCheckedChange={(v) => set(theme.emailKey!, v)} aria-label={`${t(`notifSettings.theme.${theme.id}`)} — ${t("notifSettings.colEmail")}`} />
                          <span className="text-[11px] text-muted-foreground">{t(`notifSettings.${theme.emailHintKey ?? "instant"}`)}</span>
                        </>
                      ) : (
                        <span className={cn("text-[11px] text-muted-foreground", !email && "opacity-50")}>{t("notifSettings.inDigest")}</span>
                      )}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <Block icon={<Rss className="h-5 w-5 text-primary" />} title={t("notifSettings.digest")} hint={t("notifSettings.digestHint")}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm">{t("notifSettings.digestFrequency")}</span>
            <Select value={frequency} onValueChange={(v) => updatePrefs({ digest_frequency: v } as Partial<NotificationPreferencesRow>)}>
              <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="twice_weekly">{t("notifSettings.twiceWeekly")}</SelectItem>
                <SelectItem value="weekly">{t("notifSettings.weekly")}</SelectItem>
                <SelectItem value="never">{t("notifSettings.never")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {nextDigest && (
            <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
              {t("notifSettings.nextDigest", { date: nextDigest })}
              {unread > 0 && <> · {t("notifSettings.unread", { count: unread })}</>}
            </p>
          )}
          {frequency !== "never" && (
            <label className="flex items-center justify-between gap-4 text-sm">
              <span>{t("notifSettings.digestInApp")}</span>
              <Switch checked={on("notify_daily_digest_in_app")} onCheckedChange={(v) => set("notify_daily_digest_in_app", v)} />
            </label>
          )}
        </div>
      </Block>

      <Block icon={<Smartphone className="h-5 w-5 text-primary" />} title={t("notifSettings.push")}>
        <label className="flex items-center justify-between gap-4">
          <span className="text-sm">
            {t("notifSettings.pushLabel")}
            <span className="block text-xs text-muted-foreground">
              {pushPermission === "unsupported" ? t("notifSettings.pushUnsupported")
                : pushPermission === "denied" ? t("notifSettings.pushDenied") : t("notifSettings.pushHint")}
            </span>
          </span>
          <Switch checked={!!prefs.push_enabled} onCheckedChange={togglePush} disabled={pushPermission === "unsupported" || pushPermission === "denied"} />
        </label>
      </Block>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Mail className="h-3.5 w-3.5" />{t("notifSettings.savedAutomatically")}</p>
    </div>
  );
}
