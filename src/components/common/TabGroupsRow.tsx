import type { ReactNode } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

export interface TabGroup {
  key: string;
  label: string;
  /** Les onglets du groupe, dans l'ordre ; le premier s'ouvre quand on choisit le groupe. */
  tabs: readonly string[];
  /** Ce qui attend la personne dans ce groupe ; rien n'est affiché à zéro. */
  badge?: number;
  /** Phrase lue par les lecteurs d'écran à la place du nombre seul (« 450 en attente »). */
  badgeLabel?: string;
}

interface Props {
  groups: readonly TabGroup[];
  /** Libellés des sous-onglets ; un sous-onglet sans libellé n'est pas affiché. */
  subLabels: Record<string, ReactNode>;
  active: string;
  onSelect: (tab: string) => void;
  ariaLabel?: string;
}

/**
 * Une rangée de groupes, puis les sous-onglets du groupe ouvert (audit UX du 28/12).
 *
 * Les groupes sont de vrais onglets Radix, à poser dans le `<Tabs>` de la page : les flèches du clavier passent d'un
 * groupe à l'autre, et le panneau ouvert (`TabsContent`) reste relié à l'onglet du groupe choisi, dont la valeur est
 * l'onglet actif. Les sous-onglets sont des boutons à bascule (`aria-pressed`) : avant, le choix n'était dit que par
 * un fond rose à 4,0:1 et les panneaux pointaient vers des onglets disparus.
 */
export function TabGroupsRow({ groups, subLabels, active, onSelect, ariaLabel }: Props) {
  const group = groups.find((g) => g.tabs.includes(active)) ?? groups[0];
  if (!group) return null;
  const subTabs = group.tabs.filter((k) => k in subLabels);
  return (
    <div className="space-y-2">
      <TabsPrimitive.List aria-label={ariaLabel} className="flex gap-1 overflow-x-auto scrollbar-none border-b border-border">
        {groups.map((g) => {
          const selected = g.key === group.key;
          return (
            <TabsPrimitive.Trigger
              key={g.key}
              value={selected ? active : g.tabs[0]}
              className={cn(
                "shrink-0 whitespace-nowrap px-3 py-2 min-h-10 text-sm font-medium border-b-2 -mb-px transition-colors rounded-t-sm",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                selected ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {g.label}
              {!!g.badge && g.badge > 0 && (
                <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-primary-foreground">
                  <span aria-hidden="true">{g.badge > 99 ? "99+" : g.badge}</span>
                  <span className="sr-only">{g.badgeLabel ?? g.badge}</span>
                </span>
              )}
            </TabsPrimitive.Trigger>
          );
        })}
      </TabsPrimitive.List>
      {subTabs.length > 1 && (
        <div role="group" aria-label={group.label} className="flex flex-wrap gap-1.5">
          {subTabs.map((key) => {
            const pressed = key === active;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={pressed}
                onClick={() => onSelect(key)}
                className={cn(
                  "inline-flex items-center gap-1 h-10 sm:h-8 px-3 rounded-md text-xs transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  pressed ? "bg-primary/10 text-primary font-semibold" : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {subLabels[key]}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
