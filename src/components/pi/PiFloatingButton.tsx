import { Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { usePiPanel } from "@/hooks/usePiPanel";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { usePiNews } from "@/hooks/usePiNews";
import { freshCount } from "@/lib/piNews";

/**
 * Poll for pending pi_triggers to show notification badge.
 */
function usePendingTriggerCount(userId: string | undefined) {
  return useQuery({
    queryKey: ["pi-triggers-pending", userId],
    enabled: !!userId,
    refetchInterval: 60_000, // every minute
    staleTime: 30_000,
    queryFn: async () => {
      if (!userId) return 0;
      const { count } = await supabase
        .from("pi_triggers" as any)
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "pending");
      return count || 0;
    },
  });
}

export function PiFloatingButton() {
  const { session } = useAuth();
  const { togglePiPanel, isOpen } = usePiPanel();
  const { t } = useTranslation();

  // Les nouveautés depuis la dernière ouverture de Pi (pi_news), plus les déclencheurs en attente.
  const { data: news } = usePiNews(session?.user?.id);
  const { data: triggerCount } = usePendingTriggerCount(session?.user?.id);

  if (!session) return null;

  const badgeCount = freshCount(news) + (triggerCount ?? 0);

  return (
    <button
      onClick={togglePiPanel}
      className={cn(
 "fixed bottom-20 md:bottom-4 left-4 z-50 flex flex-col items-center justify-center rounded-full shadow-lg transition-all duration-200 motion-safe:hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        isOpen
          ? "w-10 h-10 bg-primary text-primary-foreground"
          : "w-10 h-10 bg-primary/90 text-primary-foreground hover:bg-primary"
      )}
      type="button"
      data-pi-toggle
      aria-label={isOpen ? t("pi.closePi") : t("pi.openPi")}
      aria-expanded={isOpen}
      title={t("pi.piTitle")}
    >
      <Sparkles className="h-4 w-4" />
      {badgeCount > 0 && !isOpen && (
        <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground px-1 text-[11px] font-bold shadow-sm animate-in fade-in zoom-in">
          {badgeCount}
        </span>
      )}
    </button>
  );
}
