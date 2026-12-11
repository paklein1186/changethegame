import { useTranslation } from "react-i18next";
import { Heart, Users, Globe, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";

/**
 * Ajoute à chaque don le nom de qui l'a fait. `from_user_id` n'a pas de clé étrangère vers `profiles`, donc la
 * jointure `profiles:from_user_id(...)` répondait 400 et la liste restait vide : on lit les profils à part.
 */
async function withDonorProfiles<T extends { from_user_id: string }>(rows: T[]): Promise<(T & { profiles: { name: string | null; avatar_url: string | null } | null })[]> {
  const ids = [...new Set(rows.map((r) => r.from_user_id))];
  if (ids.length === 0) return [];
  const { data } = await supabase.from("profiles").select("user_id, name, avatar_url").in("user_id", ids);
  const byId = new Map((data ?? []).map((p) => [p.user_id, { name: p.name, avatar_url: p.avatar_url }]));
  return rows.map((r) => ({ ...r, profiles: byId.get(r.from_user_id) ?? null }));
}

/** User's personal give-back history for wallet/dashboard */
export function GiveBackHistory() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user?.id;

  const { data: donations = [], isLoading } = useQuery({
    queryKey: ["giveback-history", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("gratitude_donations")
        .select("*, guilds:to_guild_id(name)")
        .eq("from_user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(50);
      return data ?? [];
    },
  });

  const totalCredits = donations.reduce((s: number, d: any) => s + (d.amount_credits ?? 0), 0);

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-semibold flex items-center gap-2">
          <Heart className="h-5 w-5 text-primary" /> {t("uiGiveBackHistory.myGiveBackContributions")}
        </h3>
        <Badge variant="secondary" className="text-xs">{totalCredits} {t("uiGiveBackHistory.platformCreditsTotal")} {donations.length} donations</Badge>
      </div>

      {donations.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">{t("uiGiveBackHistory.noGiveBackContributionsYet")}</p>
      ) : (
        <div className="space-y-1">
          {donations.map((d: any) => (
            <div key={d.id} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-muted/50 transition-colors">
              <div className="flex items-center gap-3">
                {d.to_target_type === "GUILD" ? (
                  <Users className="h-4 w-4 text-primary shrink-0" />
                ) : (
                  <Globe className="h-4 w-4 text-primary shrink-0" />
                )}
                <div>
                  <p className="text-sm font-medium">
                    {d.to_target_type === "GUILD" ? d.guilds?.name || t("uiGiveBackHistory.guild") : t("uiGiveBackHistory.platform")}
                  </p>
                  {d.metadata?.service_name && (
                    <p className="text-xs text-muted-foreground">{t("uiGiveBackHistory.from")} {d.metadata.service_name}</p>
                  )}
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-primary">+{d.amount_credits}</p>
                <p className="text-[10px] text-muted-foreground">
                  {new Date(d.created_at).toLocaleDateString()}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Guild received give-backs (for guild admins) */
export function GuildGiveBackReceived({ guildId }: { guildId: string }) {
  const { t } = useTranslation();
  const { data: donations = [], isLoading } = useQuery({
    queryKey: ["guild-giveback-received", guildId],
    enabled: !!guildId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gratitude_donations")
        .select("*")
        .eq("to_target_type", "GUILD")
        .eq("to_guild_id", guildId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return withDonorProfiles(data ?? []);
    },
  });

  const totalCredits = donations.reduce((s: number, d: any) => s + (d.amount_credits ?? 0), 0);

  if (isLoading) {
    return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-display text-base font-semibold flex items-center gap-2">
          <Heart className="h-4 w-4 text-primary" /> {t("uiGiveBackHistory.giveBackReceived")}
        </h4>
        <Badge variant="secondary" className="text-xs">{totalCredits} {t("uiGiveBackHistory.platformCredits")}</Badge>
      </div>
      {donations.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("uiGiveBackHistory.noGiveBackContributionsReceivedYet")}</p>
      ) : (
        <div className="space-y-1">
          {donations.map((d: any) => (
            <div key={d.id} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-muted/50 transition-colors">
              <div>
                <p className="text-sm font-medium">{d.profiles?.name || t("uiGiveBackHistory.member")}</p>
                {d.metadata?.service_name && (
                  <p className="text-xs text-muted-foreground">{d.metadata.service_name}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-primary">+{d.amount_credits}</p>
                <p className="text-[10px] text-muted-foreground">{new Date(d.created_at).toLocaleDateString()}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Admin platform give-back view */
export function PlatformGiveBackAdmin() {
  const { t } = useTranslation();
  const { data: donations = [], isLoading } = useQuery({
    queryKey: ["platform-giveback-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gratitude_donations")
        .select("*")
        .eq("to_target_type", "PLATFORM")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return withDonorProfiles(data ?? []);
    },
  });

  const totalCredits = donations.reduce((s: number, d: any) => s + (d.amount_credits ?? 0), 0);

  if (isLoading) {
    return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-display text-base font-semibold flex items-center gap-2">
          <Heart className="h-4 w-4 text-primary" /> {t("uiGiveBackHistory.platformGiveBack")}
        </h4>
        <Badge variant="secondary" className="text-xs">{totalCredits} {t("uiGiveBackHistory.platformCreditsTotal2")}</Badge>
      </div>
      {donations.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("uiGiveBackHistory.noGiveBackContributionsToThe")}</p>
      ) : (
        <div className="space-y-1">
          {donations.map((d: any) => (
            <div key={d.id} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-muted/50 transition-colors">
              <div>
                <p className="text-sm font-medium">{d.profiles?.name || t("uiGiveBackHistory.user")}</p>
                {d.metadata?.service_name && (
                  <p className="text-xs text-muted-foreground">{d.metadata.service_name}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-primary">+{d.amount_credits}</p>
                <p className="text-[10px] text-muted-foreground">{new Date(d.created_at).toLocaleDateString()}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
