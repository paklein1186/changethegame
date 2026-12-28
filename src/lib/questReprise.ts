/**
 * Reprendre une quête ailleurs (décisions de PA, 2026-12-28 ; supabase/migrations/20270119490000_quest_reprises.sql).
 * Toute quête publique est reprenable, sauf refus d'un responsable. L'écran n'envoie que des choix (identifiants, titre,
 * territoire, porteur) : la base relit le contenu, écarte ce qui ne suit jamais et crée la quête ou la proposition.
 */
import { supabase } from "@/integrations/supabase/client";

export const WHAT_CHANGES_MAX = 1000;
export const REPRISE_GROUPS = ["tasks", "needs", "resources"] as const;
export type RepriseGroup = (typeof REPRISE_GROUPS)[number];

export interface RepriseForm {
  title: string;
  tasks: { id: string; title: string }[];
  needs: { id: string; title: string }[];
  resources: { id: string; title: string }[];
  has_cadre: boolean;
}

export interface QuestLineage {
  can_reprise: boolean;
  is_reprise: boolean;
  what_changes: string | null;
  /** Vide quand l'originale n'existe plus ou n'est pas visible pour la personne. */
  source: { id: string; title: string } | null;
  count: number;
  reprises: { id: string; title: string; what_changes: string; territory: { id: string; name: string; name_i18n: unknown } | null }[];
}

export type RepriseCarrier = { type: "USER" } | { type: "GUILD" | "COMPANY"; id: string };
export type RepriseResult = { quest_id: string; proposal_id?: undefined } | { proposal_id: string; quest_id?: undefined };

export interface RepriseChoice {
  title: string;
  whatChanges: string;
  territoryId: string | null;
  carrier: RepriseCarrier;
  picked: Record<RepriseGroup, string[]>;
  cadre: boolean;
}

const db = supabase as any;

/** « GUILD:uuid », la valeur d'un menu, et retour. */
export const carrierValue = (c: RepriseCarrier): string => (c.type === "USER" ? "USER" : `${c.type}:${c.id}`);
export function parseCarrier(value: string): RepriseCarrier {
  const [type, id] = value.split(":");
  return (type === "GUILD" || type === "COMPANY") && id ? { type, id } : { type: "USER" };
}

export function repriseReady(c: Pick<RepriseChoice, "title" | "whatChanges" | "territoryId">): boolean {
  const title = c.title.trim().length;
  const what = c.whatChanges.trim().length;
  return title >= 3 && title <= 200 && what >= 1 && what <= WHAT_CHANGES_MAX && !!c.territoryId;
}

/** Le texte d'un refus connu de la base, sinon null. */
export function repriseErrorKey(message: string | null | undefined): string | null {
  const code = /quest_reprise\.(not_open|title|what_changes|territory|carrier|daily_limit)/.exec(message ?? "")?.[1];
  return code ? `questReprise.errors.${code}` : null;
}

export async function fetchQuestLineage(questId: string, client: any = db): Promise<QuestLineage | null> {
  const { data, error } = await client.rpc("quest_lineage", { p_quest_id: questId });
  if (error) throw error;
  return (data ?? null) as QuestLineage | null;
}

export async function fetchRepriseForm(questId: string): Promise<RepriseForm> {
  const { data, error } = await db.rpc("quest_reprise_form", { p_quest_id: questId });
  if (error) throw error;
  return data as RepriseForm;
}

export async function repriseQuest(sourceId: string, c: RepriseChoice): Promise<RepriseResult> {
  const { data, error } = await db.rpc("reprise_quest", {
    p_source_id: sourceId, p_title: c.title.trim(), p_territory_id: c.territoryId, p_what_changes: c.whatChanges.trim(),
    p_carrier_type: c.carrier.type, p_carrier_id: c.carrier.type === "USER" ? null : c.carrier.id,
    p_task_ids: c.picked.tasks, p_need_ids: c.picked.needs, p_resource_ids: c.picked.resources, p_cadre: c.cadre,
  });
  if (error) throw error;
  return data as RepriseResult;
}
