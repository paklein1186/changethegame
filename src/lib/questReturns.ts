/**
 * Retours d'une reprise vers la quête d'origine (lot 2 ; supabase/migrations/20270119510000_quest_returns.sql).
 * Un responsable de la reprise envoie, un responsable de l'originale accepte ou refuse : rien ne s'affiche ni ne change
 * avant. La base relit tout ; l'écran n'envoie que les textes et les identifiants.
 */
import { supabase } from "@/integrations/supabase/client";

export const RETURN_KINDS = ["learning", "task_new", "task_edit"] as const;
export type ReturnKind = (typeof RETURN_KINDS)[number];
export const RETURN_TEXT_MAX = 1000;
export const RETURN_DESCRIPTION_MAX = 2000;

interface ReturnContent {
  id: string;
  kind: ReturnKind;
  worked: string | null;
  failed: string | null;
  title: string | null;
  created_at: string;
}
/** La reprise d'où vient le retour ; vide quand elle n'est plus publique. */
type Origin = { id: string; title: string } | null;

export interface PendingReturn extends ReturnContent {
  description: string | null;
  from: Origin;
  /** Le texte actuel de la tâche à changer ; vide si elle a été supprimée. `seen` est son empreinte. */
  current: { title: string; description: string | null; seen: string } | null;
}
export interface SentReturn extends ReturnContent {
  status: "pending" | "accepted" | "declined";
}
export interface ReturnTask { id: string; title: string; description: string | null }

export interface QuestReturnsView {
  learnings: { id: string; worked: string | null; failed: string | null; created_at: string; from: Origin }[];
  pending: PendingReturn[];
  sent: SentReturn[];
  can_send: boolean;
  source_closed: boolean;
  tasks: ReturnTask[];
}

export interface ReturnDraft {
  kind: ReturnKind;
  worked: string;
  failed: string;
  taskId: string;
  title: string;
  description: string;
}

const db = supabase as any;

/** Prêt à envoyer. Pour une tâche existante, il faut avoir changé quelque chose. */
export function returnReady(d: ReturnDraft, tasks: ReturnTask[] = []): boolean {
  if (d.kind === "learning") return !!(d.worked.trim() || d.failed.trim());
  if (d.title.trim().length < 3) return false;
  if (d.kind === "task_new") return true;
  const task = tasks.find((x) => x.id === d.taskId);
  return !!task && (task.title.trim() !== d.title.trim() || (task.description ?? "").trim() !== d.description.trim());
}

/** Le texte d'un refus connu de la base, sinon null. */
export function returnErrorKey(message: string | null | undefined): string | null {
  const code = /quest_return\.(not_lead|not_public|content|closed|task_gone|changed|decided|daily_limit)/.exec(message ?? "")?.[1];
  return code ? `questReturns.errors.${code}` : null;
}

async function call<T>(fn: string, args: Record<string, unknown>, client: any = db): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const fetchQuestReturns = (questId: string, client?: any) =>
  call<QuestReturnsView | null>("quest_returns_view", { p_quest_id: questId }, client);

export function sendQuestReturn(repriseId: string, d: ReturnDraft): Promise<string> {
  const learning = d.kind === "learning";
  return call("send_quest_return", {
    p_reprise_id: repriseId, p_kind: d.kind,
    p_worked: learning ? d.worked.trim() || null : null, p_failed: learning ? d.failed.trim() || null : null,
    p_subtask_id: d.kind === "task_edit" ? d.taskId : null,
    p_title: learning ? null : d.title.trim(), p_description: learning ? null : d.description.trim() || null,
  });
}
export const decideQuestReturn = (id: string, accept: boolean, seen: string | null = null) =>
  call<void>("decide_quest_return", { p_id: id, p_accept: accept, p_seen: seen });
export const withdrawQuestReturn = (id: string) => call<void>("withdraw_quest_return", { p_id: id });
