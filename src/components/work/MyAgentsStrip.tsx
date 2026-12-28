import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bot, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { guildAgents, type GuildAgent, type GuildAgentRow, type MyGuild } from "@/lib/guildAgents";

type HiredAgent = { id: string; name: string; avatar_url: string | null };

/**
 * Mes agents, en tête de Mon espace › Assistant (audit UX du 28/12) : leurs visages, d'un clic, et le catalogue.
 * Ils n'étaient joignables que par l'onglet « Agentique » du profil, à quatre clics de l'accueil. S'y ajoutent les
 * agents de mes guildes (PA, 28/12), chacun avec le logo de sa guilde et menant à son Studio IA, où on l'utilise.
 */
export function MyAgentsStrip({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ["my-agents-strip", userId],
    queryFn: async () => {
      const [hires, memberships] = await Promise.all([
        supabase.from("agent_hires").select("agents(id, name, avatar_url)")
          .eq("user_id", userId).eq("status", "active").order("hired_at", { ascending: false }).limit(8),
        supabase.from("guild_members").select("guild_id, role, guilds(id, name, logo_url, is_deleted)").eq("user_id", userId),
      ]);
      const hired = ((hires.data ?? []) as any[]).map((h) => h.agents).filter(Boolean) as HiredAgent[];
      const guilds: MyGuild[] = ((memberships.data ?? []) as any[])
        .filter((m) => m.guilds && !m.guilds.is_deleted)
        .map((m) => ({ id: m.guild_id, name: m.guilds.name, logo: m.guilds.logo_url ?? null, isAdmin: String(m.role).toUpperCase() === "ADMIN" }));
      let viaGuilds: GuildAgent[] = [];
      if (guilds.length) {
        const { data: rows } = await supabase.from("unit_agents" as any)
          .select("agent_id, unit_id, free_for, admitted_by_user_id, agents(id, name, avatar_url, creator_user_id, owner_type, owner_id)")
          .eq("unit_type", "guild").eq("is_active", true).in("unit_id", guilds.map((g) => g.id).slice(0, 200));
        viaGuilds = guildAgents((rows ?? []) as unknown as GuildAgentRow[], guilds, new Set(hired.map((h) => h.id)));
      }
      return { hired, viaGuilds };
    },
    staleTime: 60_000,
  });
  const agents = data?.hired ?? [];
  const viaGuilds = data?.viaGuilds ?? [];

  const tile = (key: string, to: string, name: string, avatar: string | null, extra?: { logo: string | null; guild: string; free: boolean }) => (
    <li key={key} className="shrink-0">
      <Link to={to} className="group flex w-24 flex-col items-center gap-1.5 rounded-xl p-1.5 text-center hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="relative">
          {avatar
            ? <img src={avatar} alt="" className="h-12 w-12 rounded-xl object-cover" loading="lazy" />
            : <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Bot className="h-5 w-5" /></span>}
          {extra && (extra.logo
            ? <img src={extra.logo} alt="" className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-card object-cover" loading="lazy" />
            : <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted text-[9px] font-semibold">{extra.guild.charAt(0).toUpperCase()}</span>)}
        </span>
        <span className="line-clamp-2 text-xs font-medium group-hover:text-primary">{name}</span>
        {extra && <span className="line-clamp-1 text-[11px] text-muted-foreground">{extra.guild}</span>}
        {extra?.free && <span className="rounded-full bg-success/10 px-1.5 text-[10px] font-medium text-success-foreground">{t("assistantTab.agents.free")}</span>}
      </Link>
    </li>
  );

  return (
    <section aria-labelledby="my-agents-title" className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="my-agents-title" className="font-display font-semibold flex items-center gap-2"><Bot className="h-4 w-4 text-primary" />{t("assistantTab.agents.title")}</h2>
        <div className="ml-auto flex items-center gap-3 text-sm">
          {agents.length > 0 && <Link to="/my-agents" className="text-primary hover:underline">{t("assistantTab.agents.all")}</Link>}
          <Link to="/explore?tab=agents" className="inline-flex items-center gap-0.5 text-primary hover:underline">{t("assistantTab.agents.catalogue")}<ChevronRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
      {agents.length === 0 && viaGuilds.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("assistantTab.agents.none")}</p>
      ) : (
        <>
          {agents.length > 0 && (
            <ul className="flex gap-3 overflow-x-auto scrollbar-none pb-1">
              {agents.map((a) => tile(a.id, `/agents/${a.id}`, a.name, a.avatar_url))}
            </ul>
          )}
          {viaGuilds.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("assistantTab.agents.viaGuilds", { count: viaGuilds.length })}</h3>
              <ul className="flex gap-3 overflow-x-auto scrollbar-none pb-1">
                {viaGuilds.map((a) => tile(`g-${a.id}`, `/guilds/${a.guild.id}?tab=ai&mode=agents`, a.name, a.avatar,
                  { logo: a.guild.logo, guild: a.otherGuilds ? t("assistantTab.agents.guildAndMore", { name: a.guild.name, count: a.otherGuilds }) : a.guild.name, free: a.free }))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
