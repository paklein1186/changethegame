import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * Client Supabase sans session, pour l'aperçu « Public » d'une page (src/lib/viewAs.ts) : même adresse, même clé
 * publique que le client de l'application, mais aucun jeton, rien de lu ni d'écrit dans le stockage du navigateur.
 * La base le traite comme un visiteur sans compte : ce sont la RLS et les règles réelles d'un anonyme qui décident.
 */
export const ANON_CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    // Une clé à part : ce client ne lit jamais la session de l'application, même par erreur.
    storageKey: "ctg-apercu-public",
  },
} as const;

let anonClient: SupabaseClient<Database> | null = null;

export function getAnonSupabase(): SupabaseClient<Database> {
  if (!anonClient) {
    anonClient = createClient<Database>(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      ANON_CLIENT_OPTIONS,
    );
  }
  return anonClient;
}
