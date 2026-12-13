import { supabase } from "@/integrations/supabase/client";

/**
 * Signaux transmis par l'assistant de la personne (lot B, migration 20270115110000). L'assistant lit chez la
 * personne, avec ses propres connecteurs, et ne transmet que des signaux typés et courts avec leur source ;
 * seule la personne les lit, les voit dans Réglages › Visibilité et les efface. Ils expirent après 90 jours,
 * sauf ceux qui portent un cas d'usage qu'elle a confirmé.
 */
export const SIGNAL_SOURCES = ["conversation", "lien", "email", "boite_mail", "agenda", "document", "connecteur", "registre"] as const;
export type SignalSource = (typeof SIGNAL_SOURCES)[number];

export type ProfileSignal = {
  id: string;
  signal_type: string;
  source: string;
  value: string;
  evidence: string | null;
  weight: number;
  created_at: string;
  expires_at: string;
  confirmed_at: string | null;
  type: { use_case: string; label_fr: string; label_en: string } | null;
};

/** Les signaux de la personne connectée (la base ne rend que les siens). */
export async function fetchMySignals(): Promise<ProfileSignal[]> {
  const { data, error } = await supabase
    .from("profile_signals" as never)
    .select("id, signal_type, source, value, evidence, weight, created_at, expires_at, confirmed_at, type:profile_signal_types(use_case, label_fr, label_en)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ProfileSignal[];
}

/** Efface des signaux précis, ou tous si `ids` est absent. */
export async function forgetMySignals(userId: string, ids?: string[]): Promise<number> {
  let q = supabase.from("profile_signals" as never).delete().eq("user_id", userId);
  if (ids) {
    if (!ids.length) return 0;
    q = q.in("id", ids);
  }
  const { data, error } = await q.select("id");
  if (error) throw error;
  return (data ?? []).length;
}

/** Libellé du type dans la langue de l'interface. */
export function signalLabel(s: ProfileSignal, lang: string): string {
  if (!s.type) return s.signal_type;
  return lang.startsWith("fr") ? s.type.label_fr : s.type.label_en;
}

/** Jours avant effacement (null si le signal est gardé parce que son cas est confirmé). */
export function daysLeft(s: Pick<ProfileSignal, "expires_at" | "confirmed_at">, now: Date = new Date()): number | null {
  if (s.confirmed_at) return null;
  return Math.max(0, Math.ceil((new Date(s.expires_at).getTime() - now.getTime()) / 86_400_000));
}
