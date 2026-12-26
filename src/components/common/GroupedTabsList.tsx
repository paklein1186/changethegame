import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { entityTabGroupOf, type EntityTabGroup } from "@/lib/entityTabGroups";

interface Props {
  groups: readonly EntityTabGroup[];
  /** Les onglets visibles pour cette personne, avec leur libellé ; un groupe sans onglet visible disparaît. */
  labels: Record<string, ReactNode>;
  active: string;
  onSelect: (tab: string) => void;
  ariaLabel?: string;
}

/** Une rangée de groupes (À propos · Travail · Réseau · Activité · Plus), puis les sous-onglets du groupe ouvert. */
export function GroupedTabsList({ groups, labels, active, onSelect, ariaLabel }: Props) {
  const { t } = useTranslation();
  const visible = groups
    .map((g) => ({ ...g, tabs: g.tabs.filter((k) => k in labels) }))
    .filter((g) => g.tabs.length > 0);
  const group = entityTabGroupOf(visible, active);
  return (
    <div className="space-y-2">
      <div role="tablist" aria-label={ariaLabel} className="flex gap-1 overflow-x-auto scrollbar-none border-b border-border">
        {visible.map((g) => {
          const selected = g.key === group?.key;
          return (
            <button
              key={g.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSelect(selected ? active : g.tabs[0])}
              className={cn(
                "shrink-0 whitespace-nowrap px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
                selected ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`entityTabs.${g.key}`)}
            </button>
          );
        })}
      </div>
      {group && group.tabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {group.tabs.map((key) => (
            <Button key={key} type="button" size="sm" variant={key === active ? "secondary" : "ghost"} className="h-8 text-xs" onClick={() => onSelect(key)}>
              {labels[key]}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
