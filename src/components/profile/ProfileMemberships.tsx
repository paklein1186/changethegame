import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { BadgeCheck, Shield } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface ActiveMembership { guild_id: string; guild_name: string; logo_url: string | null; ends_at: string | null }

export const profileMembershipsKey = (userId: string) => ["profile-active-memberships", userId];

/**
 * Profil → Entités : les guildes où la personne est adhérente à jour. Visible des visiteurs connectés (décision de PA,
 * 2026-12-04) ; la fonction ne renvoie que la guilde et la date de fin, jamais le montant ni la formule.
 */
export function ProfileMemberships({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const { data = [] } = useQuery({
    queryKey: profileMembershipsKey(userId),
    enabled: !!session,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: rows, error } = await (supabase as any).rpc("profile_active_memberships", { p_user_id: userId });
      if (error) throw error;
      return (rows ?? []) as ActiveMembership[];
    },
  });
  if (!data.length) return null;
  return (
    <section>
      <h3 className="mb-3 flex items-center gap-2 font-display font-semibold">
        <BadgeCheck className="h-4 w-4 text-primary" /> {t("profileMemberships.title", { count: data.length })}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((m) => (
          <Link key={m.guild_id} to={`/guilds/${m.guild_id}`} className="block rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/30">
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10 rounded-lg">
                <AvatarImage src={m.logo_url ?? undefined} />
                <AvatarFallback><Shield className="h-4 w-4" /></AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <h4 className="truncate font-display font-semibold">{m.guild_name}</h4>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <Badge className="text-[10px]">{t("profileMemberships.badge")}</Badge>
                  {m.ends_at && <span>{t("profileMemberships.until", { date: new Date(m.ends_at).toLocaleDateString(i18n.language) })}</span>}
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
