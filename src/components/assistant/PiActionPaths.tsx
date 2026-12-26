import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { UserEntities } from "@/hooks/useUserEntities";
import { useAuth } from "@/hooks/useAuth";
import { usePiPanel } from "@/hooks/usePiPanel";
import { usePendingActions } from "@/hooks/usePendingActions";
import { useMyJourneys } from "@/hooks/useMyJourneys";
import { fetchOpportunities, opportunitiesQueryKey } from "@/components/opportunities/OpportunitiesPanel";
import { buildPiPaths, type PathAction, type PiPath } from "@/lib/piPaths";

interface PiActionPathsProps {
  onPromptSelect: (prompt: string, displayPrompt?: string) => void;
  onClose?: () => void;
  userEntities?: UserEntities | null;
}

/**
 * Les pistes en bas de Pi, calculées pour la personne (src/lib/piPaths.ts) : « Ici » sur une page de quête ou de
 * guilde, « À traiter », « Mes parcours », « Pistes » et « Explorer ». Les données viennent des requêtes que la home
 * a déjà en cache ; les pistes d'opportunités ne se chargent qu'à l'ouverture de leur puce.
 */
export function PiActionPaths({ onPromptSelect, onClose, userEntities }: PiActionPathsProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session } = useAuth();
  const userId = session?.user?.id;
  const { contextType, contextId } = usePiPanel();
  const [openId, setOpenId] = useState<PiPath["id"] | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const { data: pending = [] } = usePendingActions(userId);
  const { data: journeys = [] } = useMyJourneys(userId);
  const { data: leads } = useQuery({
    queryKey: opportunitiesQueryKey(userId ?? null, null, "me"),
    queryFn: () => fetchOpportunities("me", null),
    enabled: !!userId && openId === "leads",
    staleTime: 60_000,
  });

  const paths = useMemo(() => buildPiPaths({
    t: t as unknown as (key: string, opts?: Record<string, unknown>) => string,
    userId: userId ?? "",
    context: contextType === "quest" || contextType === "guild" ? { type: contextType, id: contextId } : null,
    pending,
    journeys,
    leads: leads ?? null,
  }), [t, userId, contextType, contextId, pending, journeys, leads]);

  useEffect(() => {
    if (!openId) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setOpenId(null);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [openId]);

  const handleAction = (action: PathAction) => {
    setOpenId(null);
    if (action.kind === "navigate") {
      navigate(action.route);
      onClose?.();
      return;
    }
    let enriched = action.prompt;
    if (userEntities) {
      const parts: string[] = [];
      if (userEntities.quests?.length) parts.push(`My active quests: ${userEntities.quests.map((q) => `"${q.title}" (id: ${q.id})`).join(", ")}`);
      if (userEntities.guilds?.length) parts.push(`My guilds: ${userEntities.guilds.map((g) => `"${g.name}" (id: ${g.id})`).join(", ")}`);
      if (parts.length) enriched += "\n\n" + parts.join("\n");
    }
    onPromptSelect(enriched, action.prompt);
  };

  const open = paths.find((p) => p.id === openId);

  return (
    <div className="relative" ref={dropdownRef}>
      <div className="flex flex-wrap gap-1.5 px-1">
        {paths.map((path) => (
          <button
            key={path.id}
            type="button"
            aria-expanded={openId === path.id}
            onClick={() => setOpenId(openId === path.id ? null : path.id)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all",
              "hover:border-primary/40 hover:bg-primary/5",
              openId === path.id ? "border-primary/50 bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground",
              path.id === "pending" && openId !== path.id && "border-primary/40 text-primary",
            )}
          >
            {path.label}
          </button>
        ))}
      </div>

      {open && (
        <div className="absolute bottom-full left-0 right-0 z-50 mb-2">
          <div className="max-h-[300px] overflow-hidden rounded-xl border border-border bg-card shadow-lg">
            <ScrollArea className="max-h-[300px]">
              <ul className="py-1.5">
                {open.actions.map((action, idx) => (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => handleAction(action)}
                      className="flex w-full items-start gap-2 px-4 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block">{action.label}</span>
                        {action.kind === "navigate" && action.hint && (
                          <span className="block truncate text-xs text-muted-foreground">{action.hint}</span>
                        )}
                      </span>
                      {action.kind === "prompt" && (
                        <span className="mt-0.5 shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">Pi</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </ScrollArea>
          </div>
        </div>
      )}
    </div>
  );
}
