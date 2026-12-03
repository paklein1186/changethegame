import { supabase } from "@/integrations/supabase/client";

export type FunctionResult<T> = { data: T; error: null } | { data: null; error: { code: string | null; message: string | null } };

/**
 * Appelle une fonction serveur et lit son message d'erreur. Quand une fonction répond autre chose que 200,
 * supabase-js ne met pas la réponse dans `data` mais dans `error.context`.
 */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<FunctionResult<T>> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error && data && !data.error) return { data: data as T, error: null };
  let detail: { code?: string | null; reason?: string | null; error?: string | null } | null = data ?? null;
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) detail = await context.clone().json().catch((): null => null);
  return { data: null, error: { code: detail?.code ?? detail?.reason ?? null, message: detail?.error ?? null } };
}
