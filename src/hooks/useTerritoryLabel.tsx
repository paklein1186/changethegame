import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useTerritories } from "@/hooks/useSupabaseData";
import { territoryName, type NamedTerritory } from "@/lib/territoryName";

/**
 * Nom affiché d'un territoire lu ailleurs (quête, guilde, profil, publication) :
 * la traduction vient du catalogue des territoires, déjà chargé par les listes et les filtres.
 */
export function useTerritoryLabel() {
  const { i18n } = useTranslation();
  const { data: catalog } = useTerritories();
  const byId = useMemo(() => new Map((catalog ?? []).map((t: any) => [t.id as string, t.name as string])), [catalog]);
  return useCallback(
    (t: (NamedTerritory & { id?: string | null }) | null | undefined) =>
      (t?.id && byId.get(t.id)) || territoryName(t, i18n.language),
    [byId, i18n.language],
  );
}

/** Nom affiché d'un territoire, à placer directement dans le rendu. */
export function TerritoryLabel({ territory, fallback = "" }: { territory: (NamedTerritory & { id?: string | null }) | null | undefined; fallback?: string }) {
  const label = useTerritoryLabel();
  return label(territory) || fallback;
}
