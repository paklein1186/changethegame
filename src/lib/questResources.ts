/**
 * Ressources d'une quête (décision de PA, 2026-12-12) : ce que le projet a et peut partager, et ce que chaque personne
 * dit pouvoir apporter en la rejoignant. Écritures : les responsables ajoutent celles du projet ; une personne propose
 * les siennes par offer_quest_resources ; rejoindre passe par join_quest (cadre, intention), jamais par une écriture
 * directe dans quest_participants.
 */
import { supabase } from "@/integrations/supabase/client";

export const RESOURCE_KINDS = ["lieu", "materiel", "savoir_faire", "competence", "donnees", "financement", "reseau", "temps", "autre"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
export const INTENTION_MAX = 300;

export interface QuestResource {
  id: string;
  quest_id: string;
  kind: ResourceKind;
  title: string;
  description: string | null;
  offered_by: string | null;
  capability_id: string | null;
  source: "projet" | "adhesion" | "dossier";
  created_at: string;
}

export interface ResourceOffer {
  kind?: ResourceKind;
  title?: string;
  description?: string;
  capability_id?: string;
}

export interface JoinForm {
  entry_mode: "ouvert" | "sous_validation" | "ferme";
  member: boolean;
  pending: boolean;
  cadre: { version: number; intention: string; modalites: Record<string, string | null> } | null;
}

export type JoinResult = { etat: "membre" | "demande" | "deja_membre"; cadre_version: number | null };

const db = supabase as any;

export function isResourceKind(v: unknown): v is ResourceKind {
  return typeof v === "string" && (RESOURCE_KINDS as readonly string[]).includes(v);
}

/** Les ressources du projet d'abord, puis ce que chacun apporte, les plus récentes en premier. */
export function sortResources(rows: QuestResource[]): QuestResource[] {
  return [...rows].sort((a, b) => {
    if (!a.offered_by !== !b.offered_by) return a.offered_by ? 1 : -1;
    return b.created_at.localeCompare(a.created_at);
  });
}

/** Ce qui sera envoyé : sans ligne vide, sans doublon (même titre ou même compétence). */
export function cleanOffers(offers: ResourceOffer[]): ResourceOffer[] {
  const seen = new Set<string>();
  const out: ResourceOffer[] = [];
  for (const o of offers) {
    const title = (o.title ?? "").trim();
    if (!o.capability_id && !title) continue;
    const key = o.capability_id ? `cap:${o.capability_id}` : `t:${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(o.capability_id ? { capability_id: o.capability_id } : { kind: o.kind ?? "autre", title, description: o.description?.trim() || undefined });
  }
  return out.slice(0, 10);
}

export async function fetchQuestResources(questId: string): Promise<QuestResource[]> {
  const { data, error } = await db.from("quest_resources")
    .select("id, quest_id, kind, title, description, offered_by, capability_id, source, created_at")
    .eq("quest_id", questId).order("created_at", { ascending: false });
  if (error) throw error;
  return sortResources((data ?? []) as QuestResource[]);
}

export async function addProjectResource(questId: string, r: { kind: ResourceKind; title: string; description?: string }) {
  const { error } = await db.from("quest_resources")
    .insert({ quest_id: questId, kind: r.kind, title: r.title.trim(), description: r.description?.trim() || null, source: "projet" });
  if (error) throw error;
}

export async function removeResource(id: string) {
  const { data, error } = await db.from("quest_resources").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("not removed");
}

export async function offerQuestResources(questId: string, offers: ResourceOffer[]): Promise<{ saved: number; refused: { title: string; reason: string }[] }> {
  const items = cleanOffers(offers);
  if (!items.length) return { saved: 0, refused: [] };
  const { data, error } = await db.rpc("offer_quest_resources", { p_quest_id: questId, p_items: items });
  if (error) throw error;
  return data;
}

export async function fetchJoinForm(questId: string): Promise<JoinForm> {
  const { data, error } = await db.rpc("quest_join_form", { p_quest_id: questId });
  if (error) throw error;
  return data as JoinForm;
}

export async function joinQuest(questId: string, cadreVersion: number | null, intention: string): Promise<JoinResult> {
  const { data, error } = await db.rpc("join_quest", { p_quest_id: questId, p_cadre_version: cadreVersion, p_intention: intention.trim() });
  if (error) throw error;
  return data as JoinResult;
}
