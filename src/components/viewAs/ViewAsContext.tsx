import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { QueryKey } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getAnonSupabase } from "@/lib/anonSupabase";
import type { PreviewMode } from "@/lib/viewAs";

/** Suffixe des clés de cache lues sans session : elles ne se mêlent jamais aux lectures de la personne. */
export const PUBLIC_PREVIEW_SCOPE = "apercu-public";

interface ViewAsValue {
  /** null : la vue normale de la personne ; « membre » : simulation ; « public » : lecture sans session. */
  mode: PreviewMode | null;
  /** En aperçu, rien ne s'écrit. */
  readOnly: boolean;
  /** Le client qui lit les données de la page : sans session en vue Public, celui de l'application sinon. */
  client: SupabaseClient<Database>;
  scope: typeof PUBLIC_PREVIEW_SCOPE | null;
}

const ViewAsContext = createContext<ViewAsValue>({ mode: null, readOnly: false, client: supabase, scope: null });

/** Pose le mode d'aperçu pour la page qu'il entoure (src/lib/viewAs.ts). */
export function ViewAsProvider({ mode, children }: { mode: PreviewMode | null; children: ReactNode }) {
  const value = useMemo<ViewAsValue>(() => mode === "public"
    ? { mode, readOnly: true, client: getAnonSupabase(), scope: PUBLIC_PREVIEW_SCOPE }
    : { mode, readOnly: mode !== null, client: supabase, scope: null }, [mode]);
  return <ViewAsContext.Provider value={value}>{children}</ViewAsContext.Provider>;
}

export function useViewAs(): ViewAsValue {
  return useContext(ViewAsContext);
}

/** Ajoute le suffixe de l'aperçu public à une clé de cache (inchangée hors aperçu public). */
export function scopedKey<K extends QueryKey>(key: K, scope: string | null): QueryKey {
  return scope ? [...key, scope] : key;
}

/**
 * Le client des lectures d'une page et sa clé de cache. Hors aperçu public : le client de l'application et la clé
 * d'origine, rien ne change. En aperçu public : le client sans session et une clé à part.
 */
export function useDataClient() {
  const { client, scope } = useContext(ViewAsContext);
  return { client, scope, key: <K extends QueryKey>(k: K) => scopedKey(k, scope) };
}
