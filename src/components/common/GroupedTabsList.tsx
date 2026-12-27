import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { EntityTabGroup } from "@/lib/entityTabGroups";
import { TabGroupsRow } from "@/components/common/TabGroupsRow";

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
    .map((g) => ({ key: g.key, label: t(`entityTabs.${g.key}`), tabs: g.tabs.filter((k) => k in labels) }))
    .filter((g) => g.tabs.length > 0);
  return <TabGroupsRow groups={visible} subLabels={labels} active={active} onSelect={onSelect} ariaLabel={ariaLabel} />;
}
