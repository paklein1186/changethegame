import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bot, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type HiredAgent = { id: string; name: string; avatar_url: string | null };

/**
 * Mes agents, en tête de Mon espace › Assistant (audit UX du 28/12) : leurs visages, d'un clic, et le catalogue.
 * Ils n'étaient joignables que par l'onglet « Agentique » du profil, à quatre clics de l'accueil.
 */
export function MyAgentsStrip({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { data: agents = [] } = useQuery({
    queryKey: ["my-agents-strip", userId],
    queryFn: async () => {
      const { data } = await supabase.from("agent_hires").select("agents(id, name, avatar_url)")
        .eq("user_id", userId).eq("status", "active").order("hired_at", { ascending: false }).limit(8);
      return ((data ?? []) as any[]).map((h) => h.agents).filter(Boolean) as HiredAgent[];
    },
    staleTime: 60_000,
  });

  return (
    <section aria-labelledby="my-agents-title" className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="my-agents-title" className="font-display font-semibold flex items-center gap-2"><Bot className="h-4 w-4 text-primary" />{t("assistantTab.agents.title")}</h2>
        <div className="ml-auto flex items-center gap-3 text-sm">
          {agents.length > 0 && <Link to="/my-agents" className="text-primary hover:underline">{t("assistantTab.agents.all")}</Link>}
          <Link to="/explore?tab=agents" className="inline-flex items-center gap-0.5 text-primary hover:underline">{t("assistantTab.agents.catalogue")}<ChevronRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
      {agents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("assistantTab.agents.none")}</p>
      ) : (
        <ul className="flex gap-3 overflow-x-auto scrollbar-none pb-1">
          {agents.map((a) => (
            <li key={a.id} className="shrink-0">
              <Link to={`/agents/${a.id}`} className="group flex w-20 flex-col items-center gap-1.5 rounded-xl p-1.5 text-center hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {a.avatar_url
                  ? <img src={a.avatar_url} alt="" className="h-12 w-12 rounded-xl object-cover" loading="lazy" />
                  : <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Bot className="h-5 w-5" /></span>}
                <span className="line-clamp-2 text-xs font-medium group-hover:text-primary">{a.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
