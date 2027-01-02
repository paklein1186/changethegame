import i18n from "i18next";
/**
 * Natural Systems – TypeScript types
 * These mirror the DB schema created via migration.
 */

export type NaturalSystemKingdom =
  | "plants"
  | "animals"
  | "fungi_lichens"
  | "microorganisms"
  | "multi_species_guild"
  | "ecosystem";

export type NaturalSystemTypeV2 =
  | "river_watershed"
  | "wetland_peatland"
  | "forest_woodland"
  | "soil_system_agroecosystem"
  | "grassland_meadow"
  | "urban_ecosystem"
  | "mountain_slope"
  | "coastline_estuary"
  | "aquifer_spring"
  | "climate_cell"
  | "other";

/** Legacy enum kept for backward compat */
export type NaturalSystemType =
  | "river"
  | "wetland"
  | "forest"
  | "soil_system"
  | "pollinator_network"
  | "species_guild"
  | "other";

export type NsLinkType = "user" | "entity" | "territory" | "quest";
export type NsLinkVia = "quest" | "manual" | "detected" | "territory_hierarchy";

export type EcoCategory =
  | "observation"
  | "restoration"
  | "governance"
  | "knowledge"
  | "none";

export interface NaturalSystem {
  id: string;
  name: string;
  type: NaturalSystemType;
  kingdom: NaturalSystemKingdom;
  system_type: NaturalSystemTypeV2;
  territory_id: string | null;
  description: string | null;
  location_text: string | null;
  picture_url: string | null;
  source_url: string | null;
  tags: string[];
  geo_shape: Record<string, unknown> | null;
  /** null : jamais mesuré (système détecté). */
  health_index: number | null;
  resilience_index: number;
  seasonal_cycle: Record<string, unknown> | null;
  stress_signals: Record<string, unknown> | null;
  regenerative_potential: number;
  created_by_user_id: string | null;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

/** Row returned by get_linked_natural_systems RPC */
export interface LinkedNaturalSystem {
  id: string;
  name: string;
  kingdom: NaturalSystemKingdom;
  system_type: NaturalSystemTypeV2;
  territory_id: string | null;
  location_text: string | null;
  description: string | null;
  picture_url: string | null;
  source_url: string | null;
  tags: string[];
  /** null : jamais mesuré (système détecté). */
  health_index: number | null;
  resilience_index: number;
  regenerative_potential: number;
  linked_via: NsLinkVia;
  link_created_at: string;
  created_at: string;
  updated_at: string;
}

export interface NaturalSystemLink {
  id: string;
  natural_system_id: string;
  linked_type: NsLinkType;
  linked_id: string;
  linked_via: NsLinkVia;
  created_at: string;
}

export interface TerritoryNaturalSystemsSummary {
  territory_id: string;
  total_systems: number;
  avg_health_index: number;
  avg_resilience_index: number;
  avg_regenerative_potential: number;
  river_count: number;
  wetland_count: number;
  forest_count: number;
  soil_system_count: number;
  pollinator_network_count: number;
  species_guild_count: number;
  other_count: number;
  linked_quests_count: number;
}

export interface OpenTrustEdge {
  id: string;
  from_type: string;
  from_id: string;
  to_type: string;
  to_id: string;
  edge_type: string;
  weight: number;
  evidence_count: number;
  last_updated_at: string;
  status: string;
  visibility: string;
  tags: string[] | null;
  context_territory_id: string | null;
  context_guild_id: string | null;
  context_quest_id: string | null;
}

/* ── Label helpers ── */

export const KINGDOM_LABELS: Record<NaturalSystemKingdom, string> = {
  get ecosystem() { return i18n.t("commonText.label.ecosystem"); },
  get plants() { return i18n.t("commonText.label.plants"); },
  get animals() { return i18n.t("commonText.label.animals"); },
  get fungi_lichens() { return i18n.t("commonText.label.fungiLichens"); },
  get microorganisms() { return i18n.t("commonText.label.microorganisms"); },
  get multi_species_guild() { return i18n.t("commonText.label.multiSpeciesGuild"); },
};

export const SYSTEM_TYPE_LABELS: Record<NaturalSystemTypeV2, string> = {
  get river_watershed() { return i18n.t("commonText.label.riverWatershed"); },
  get wetland_peatland() { return i18n.t("commonText.label.wetlandPeatland"); },
  get forest_woodland() { return i18n.t("commonText.label.forestWoodland"); },
  get soil_system_agroecosystem() { return i18n.t("commonText.label.soilSystemAgroecosystem"); },
  get grassland_meadow() { return i18n.t("commonText.label.grasslandMeadow"); },
  get urban_ecosystem() { return i18n.t("commonText.label.urbanEcosystem"); },
  get mountain_slope() { return i18n.t("commonText.label.mountainSlope"); },
  get coastline_estuary() { return i18n.t("commonText.label.coastlineEstuary"); },
  get aquifer_spring() { return i18n.t("commonText.label.aquiferSpring"); },
  get climate_cell() { return i18n.t("commonText.label.climateCell"); },
  get other() { return i18n.t("commonText.label.other"); },
};

/** Moyenne des indices de santé mesurés ; null quand aucun ne l'est. */
export function averageHealth(systems: { health_index: number | null }[]): number | null {
  const measured = systems.flatMap((s) => (s.health_index == null ? [] : [s.health_index]));
  return measured.length ? Math.round(measured.reduce((a, b) => a + b, 0) / measured.length) : null;
}
